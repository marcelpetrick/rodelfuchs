// SPDX-License-Identifier: GPL-3.0-or-later
// Adds version.json and the SBOM (SPDX and CycloneDX) to dist/ after the build.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { coverageBadge, type Coverage } from '#scripts/badges';
import {
  checkCycloneDx,
  checkSpdx,
  compareSboms,
  repairCycloneDx,
  repairSpdx,
  SBOM_FILES,
  type CycloneDx,
  type SbomFormat,
  type Spdx,
} from '#scripts/sbom';

if (!existsSync('dist/index.html')) throw new Error('Build the page first: npm run build');

const version = readFileSync('VERSION', 'utf8').trim();
const commit =
  process.env['GITHUB_SHA'] ??
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
writeFileSync('dist/version.json', `${JSON.stringify({ version, commit })}\n`);

function npmSbom(format: SbomFormat): unknown {
  const options = [`--sbom-format=${format}`, '--sbom-type=application', '--package-lock-only'];
  const text = execFileSync('npm', ['sbom', ...options], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(text);
}

const spdx = repairSpdx(npmSbom('spdx') as Spdx);
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
  name: string;
  dependencies: Record<string, string>;
};
const cyclonedx = repairCycloneDx(npmSbom('cyclonedx') as CycloneDx, manifest.name);
const wanted = Object.entries({ [manifest.name]: version, ...manifest.dependencies });
const listed = checkSpdx(spdx);
compareSboms(
  listed,
  checkCycloneDx(cyclonedx),
  wanted.map(([name, number]) => `${name}@${number}`),
);
for (const [format, content] of Object.entries({ spdx, cyclonedx })) {
  const name = SBOM_FILES[format as SbomFormat];
  writeFileSync(`dist/${name}`, `${JSON.stringify(content, null, 2)}\n`);
}

// The badges in the README read these files from the public page.
const summary = 'coverage/coverage-summary.json';
if (existsSync(summary)) {
  const { total } = JSON.parse(readFileSync(summary, 'utf8')) as {
    total: Record<'lines' | 'branches', Coverage>;
  };
  mkdirSync('dist/badges', { recursive: true });
  for (const kind of ['lines', 'branches'] as const) {
    const badge = coverageBadge(kind, total[kind]);
    writeFileSync(`dist/badges/${kind}.json`, `${JSON.stringify(badge)}\n`);
  }
}
console.log(`dist/: version.json (${version}, ${commit})`);
console.log(
  `SBOM: ${spdx.spdxVersion} and CycloneDX ${cyclonedx.specVersion}, ${listed.length} packages each`,
);
