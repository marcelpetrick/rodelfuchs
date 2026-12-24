// SPDX-License-Identifier: GPL-3.0-or-later
// Checks a deployed page over HTTP, without a browser.
// Usage: node scripts/smoke.ts [URL]. It waits up to 4 minutes for the new version.
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { PAGE } from '#scripts/changelog';

const base = process.argv[2] ?? PAGE;
const wanted = readFileSync('VERSION', 'utf8').trim();
const waitMs = Number(process.env['SMOKE_WAIT_MS'] ?? 240_000);

async function load(path: string): Promise<string> {
  const url = new URL(path, base);
  url.searchParams.set('smoke', String(Date.now()));
  const answer = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (answer.status !== 200) throw new Error(`${url.pathname}: HTTP ${answer.status}`);
  return answer.text();
}

async function check(): Promise<string[]> {
  const site = JSON.parse(await load('version.json')) as { version: string; commit: string };
  if (site.version !== wanted) throw new Error(`The page is ${site.version}, wanted ${wanted}`);

  const html = await load('./');
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"#?]+)"/g)].map((match) => match[1] ?? '');
  if (!assets.some((path) => path.endsWith('.js'))) throw new Error('index.html loads no script');
  const contents = await Promise.all(assets.map(load));
  const pageShowsVersion = [html, ...contents].some((text) => text.includes(wanted));
  if (!pageShowsVersion) throw new Error(`No file of the page contains the version ${wanted}`);

  const sbom = JSON.parse(await load('sbom.spdx.json')) as { spdxVersion: string };
  if (!sbom.spdxVersion.startsWith('SPDX-')) throw new Error('sbom.spdx.json is not SPDX');
  return [`version ${site.version}`, `commit ${site.commit}`, `${assets.length} assets`, 'SBOM'];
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
