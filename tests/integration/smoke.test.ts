// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment node
// Runs the smoke check as its own process against a small page on this computer.
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PAGE } from '#scripts/changelog';
import { SBOM_FILES } from '#scripts/sbom';

const version = readFileSync('VERSION', 'utf8').trim();
const commit = 'c'.repeat(40);
const pictures = readdirSync('public').filter((name) => !name.endsWith('.txt'));
const html = readFileSync('index.html', 'utf8').replace('./src/main.ts', './assets/index.js');

const app = { name: 'rodelfuchs', version, 'bom-ref': 'app', licenses: [{}] };
const spdx = {
  spdxVersion: 'SPDX-2.3',
  SPDXID: 'SPDXRef-DOCUMENT',
  documentDescribes: [],
  packages: [
    { name: 'rodelfuchs', SPDXID: 'SPDXRef-app', versionInfo: version, licenseDeclared: 'MIT' },
  ],
  relationships: [],
};
const cyclonedx = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: 'urn:uuid:8524ca16-08e3-4699-a14e-9c06e8aaf5ce',
  metadata: { component: app },
  components: [],
  dependencies: [],
};

interface File {
  type: string;
  body: string | Buffer;
}
let files: Map<string, File>;
let asked: string[];

const server = createServer((request, response) => {
  const name = new URL(request.url ?? '/', 'http://localhost').pathname.slice(1);
  asked.push(name);
  const file = files.get(name);
  response.writeHead(file ? 200 : 404, { 'content-type': file?.type ?? 'text/html' });
  response.end(file?.body ?? 'Not found');
});

/** One try, without a wait for a new version. */
function smoke(): Promise<{ failed: boolean; text: string }> {
  const { port } = server.address() as AddressInfo;
  const env = { ...process.env, SMOKE_WAIT_MS: '0', SMOKE_COMMIT: commit };
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      ['scripts/smoke.ts', `http://127.0.0.1:${port}/`],
      { env },
      (error, stdout, stderr) => resolve({ failed: error !== null, text: stdout + stderr }),
    );
  });
}

beforeEach(async () => {
  asked = [];
  const json = (value: unknown): File => ({
    type: 'application/json',
    body: JSON.stringify(value),
  });
  files = new Map<string, File>([
    ['', { type: 'text/html', body: html }],
    ['version.json', json({ version, commit })],
    ['assets/index.js', { type: 'text/javascript', body: `"${version}"` }],
    [SBOM_FILES.spdx, json(spdx)],
    [SBOM_FILES.cyclonedx, json(cyclonedx)],
  ]);
  for (const name of pictures) {
    const type = name.endsWith('.svg') ? 'image/svg+xml; charset=utf-8' : 'image/png';
    files.set(name, { type, body: readFileSync(`public/${name}`) });
  }
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});

afterEach(async () => {
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
});

describe('smoke check of the pictures (REQ-054)', () => {
  it('asks once for every picture of the page', async () => {
    const { failed, text } = await smoke();
    expect(text).toContain(`${pictures.length} pictures`);
    expect(failed).toBe(false);
    expect(pictures).toContain('favicon.svg');
    expect(asked.filter((name) => pictures.includes(name)).sort()).toEqual([...pictures].sort());
  });

  it.each<[string, string, File | null, string]>([
    ['is missing', 'scene.svg', null, '/scene.svg: HTTP 404'],
    ['is empty', 'hero.svg', { type: 'image/svg+xml', body: '' }, 'hero.svg is empty'],
    [
      'is a web page',
      'favicon.svg',
      { type: 'text/html; charset=utf-8', body: '<p>Hi</p>' },
      'favicon.svg is "text/html", wanted "image/svg+xml"',
    ],
    [
      'has the type of another picture',
      'social-preview.png',
      { type: 'image/svg+xml', body: '<svg/>' },
      'social-preview.png is "image/svg+xml", wanted "image/png"',
    ],
  ])('fails when a picture %s', async (_problem, name, file, message) => {
    if (file) files.set(name, file);
    else files.delete(name);
    const { failed, text } = await smoke();
    expect(text).toContain(message);
    expect(failed).toBe(true);
  });

  it.each([
    ['names a file that is not there', html.replace('social-preview.png', 'old.png')],
    ['belongs to another page', html.replace(`${PAGE}social`, 'https://example.org/social')],
    ['is missing', html.replace('property="og:image"', '')],
  ])('fails when the preview address %s', async (_problem, body) => {
    expect(body).not.toBe(html);
    files.set('', { type: 'text/html', body });
    const { failed, text } = await smoke();
    expect(text).toContain('The preview picture is not a picture of this page');
    expect(failed).toBe(true);
  });
});
