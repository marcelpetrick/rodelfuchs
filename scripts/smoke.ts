// SPDX-License-Identifier: GPL-3.0-or-later
// Checks a deployed page over HTTP, without a browser.
// Usage: node scripts/smoke.ts [URL]. It waits up to 4 minutes for the new version.
// It wants the version, the commit and the pictures of the checkout. SMOKE_COMMIT names another
// commit, for a run by hand when the checkout is newer than the release.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { PAGE } from '#scripts/changelog';
import {
  checkCycloneDx,
  checkSpdx,
  compareSboms,
  SBOM_FILES,
  type CycloneDx,
  type Spdx,
} from '#scripts/sbom';

const base = process.argv[2] ?? PAGE;
const wanted = readFileSync('VERSION', 'utf8').trim();
const wantedCommit =
  process.env['SMOKE_COMMIT'] ??
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const waitMs = Number(process.env['SMOKE_WAIT_MS'] ?? 240_000);

const PICTURE_TYPES: Record<string, string> = {
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
/** The build copies the files of public/ to the page as they are. */
const pictures = readdirSync('public').filter((name) => extname(name) in PICTURE_TYPES);

interface Answer {
  type: string;
  size: number;
  text: string;
}

async function load(path: string): Promise<Answer> {
  const url = new URL(path, base);
  url.searchParams.set('smoke', String(Date.now()));
  const answer = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (answer.status !== 200) throw new Error(`${url.pathname}: HTTP ${answer.status}`);
  const body = await answer.arrayBuffer();
  return {
    type: (answer.headers.get('content-type') ?? '').replace(/;.*$/, '').trim(),
    size: body.byteLength,
    text: new TextDecoder().decode(body),
  };
}

function checkPicture(name: string, answer: Answer | undefined): void {
  const wantedType = PICTURE_TYPES[extname(name)];
  if (answer?.type !== wantedType) {
    throw new Error(`${name} is "${answer?.type}", wanted "${wantedType}"`);
  }
  if (answer?.size === 0) throw new Error(`${name} is empty`);
}

async function check(): Promise<string[]> {
  const site = JSON.parse((await load('version.json')).text) as { version: string; commit: string };
  if (site.version !== wanted) throw new Error(`The page is ${site.version}, wanted ${wanted}`);
  // The same tag can be released again. Then the version alone also fits the old page.
  if (site.commit !== wantedCommit) {
    throw new Error(`The page is commit ${site.commit}, wanted ${wantedCommit}`);
  }

  const html = (await load('./')).text;
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"#?]+)"/g)].map((match) => match[1] ?? '');
  if (!assets.some((path) => path.endsWith('.js'))) throw new Error('index.html loads no script');
  // The page itself names some of the pictures. One request for each file is enough.
  const paths = [...new Set([...assets, ...pictures.map((name) => `./${name}`)])];
  const answers = new Map(
    await Promise.all(paths.map(async (path) => [path, await load(path)] as const)),
  );
  const pageShowsVersion =
    html.includes(wanted) || assets.some((path) => answers.get(path)?.text.includes(wanted));
  if (!pageShowsVersion) throw new Error(`No file of the page contains the version ${wanted}`);

  for (const name of pictures) checkPicture(name, answers.get(`./${name}`));
  // Other sites load the preview from its full address, so this one must be exact.
  const preview = /property="og:image"\s+content="([^"]*)"/.exec(html)?.[1];
  if (!pictures.some((name) => preview === PAGE + name)) {
    throw new Error(`The preview picture is not a picture of this page: ${preview}`);
  }

  compareSboms(
    checkSpdx(JSON.parse((await load(SBOM_FILES.spdx)).text) as Spdx),
    checkCycloneDx(JSON.parse((await load(SBOM_FILES.cyclonedx)).text) as CycloneDx),
    [`rodelfuchs@${wanted}`],
  );
  return [
    `version ${site.version}`,
    `commit ${site.commit}`,
    `${assets.length} assets`,
    `${pictures.length} pictures`,
    'both SBOMs',
  ];
}

const end = Date.now() + waitMs;
for (;;) {
  try {
    console.log(`${base}: ${(await check()).join(', ')}: all good.`);
    break;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (Date.now() >= end) {
      console.error(`Smoke check failed: ${text}`);
      process.exit(1);
    }
    console.log(`Not ready: ${text}. Next try in 10 s.`);
    await sleep(10_000);
  }
}
