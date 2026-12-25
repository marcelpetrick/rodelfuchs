// SPDX-License-Identifier: GPL-3.0-or-later
// Adds version.json and the SBOM (SPDX) to dist/ after the build.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { coverageBadge, type Coverage } from '#scripts/badges';

if (!existsSync('dist/index.html')) throw new Error('Build the page first: npm run build');

const version = readFileSync('VERSION', 'utf8').trim();
const commit =
  process.env['GITHUB_SHA'] ??
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
writeFileSync('dist/version.json', `${JSON.stringify({ version, commit })}\n`);

const sbomFile = 'dist/sbom.spdx.json';
const text = execFileSync('npm', ['sbom', '--sbom-format=spdx', '--package-lock-only'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
writeFileSync(sbomFile, text);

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
interface Sbom {
  spdxVersion: string;
  packages: { name: string; versionInfo: string }[];
}
const sbom = JSON.parse(text) as Sbom;
if (!sbom.spdxVersion.startsWith('SPDX-')) throw new Error('The SBOM is not in SPDX format');
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
  name: string;
  dependencies: Record<string, string>;
};
const wantedPackages = { [manifest.name]: version, ...manifest.dependencies };
for (const [name, wanted] of Object.entries(wantedPackages)) {
  const listed = sbom.packages.some((item) => item.name === name && item.versionInfo === wanted);
  if (!listed) throw new Error(`The SBOM does not list ${name}@${wanted}`);
}
console.log(`dist/: version.json (${version}, ${commit}) and ${sbomFile}`);
console.log(`SBOM: ${sbom.spdxVersion}, ${sbom.packages.length} packages`);
