// SPDX-License-Identifier: GPL-3.0-or-later
// Checks a deployed page over HTTP, without a browser.
// Usage: node scripts/smoke.ts [URL]. It waits up to 4 minutes for the new version.
// It wants the version and the commit of the checkout. SMOKE_COMMIT names another commit, for a
// run by hand when the checkout is newer than the release.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
  // The same tag can be released again. Then the version alone also fits the old page.
  if (site.commit !== wantedCommit) {
    throw new Error(`The page is commit ${site.commit}, wanted ${wantedCommit}`);
  }

  const html = await load('./');
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"#?]+)"/g)].map((match) => match[1] ?? '');
  if (!assets.some((path) => path.endsWith('.js'))) throw new Error('index.html loads no script');
  const contents = await Promise.all(assets.map(load));
  const pageShowsVersion = [html, ...contents].some((text) => text.includes(wanted));
  if (!pageShowsVersion) throw new Error(`No file of the page contains the version ${wanted}`);

  compareSboms(
    checkSpdx(JSON.parse(await load(SBOM_FILES.spdx)) as Spdx),
    checkCycloneDx(JSON.parse(await load(SBOM_FILES.cyclonedx)) as CycloneDx),
    [`rodelfuchs@${wanted}`],
  );
  return [
    `version ${site.version}`,
    `commit ${site.commit}`,
    `${assets.length} assets`,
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
