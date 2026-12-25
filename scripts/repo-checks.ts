// SPDX-License-Identifier: GPL-3.0-or-later
// Checks: one version everywhere, licence headers, licences of the packages.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { licenceProblems, type LockPackage } from '#scripts/licences';
import { hasSpdxHeader, needsSpdxHeader, topReleaseVersion } from '#scripts/source-rules';

interface Lock {
  version: string;
  packages: Record<string, LockPackage>;
}

const problems: string[] = [];
const version = readFileSync('VERSION', 'utf8').trim();
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as Lock;

if (!/^\d+\.\d+\.\d+$/.test(version)) problems.push(`VERSION is not a version: "${version}"`);
const found: Record<string, string | undefined> = {
  'package.json': manifest.version,
  'package-lock.json': lock.version,
  'package-lock.json, root package': lock.packages['']?.version,
};
const releases = 'src/ui/releases.ts';
if (existsSync(releases)) {
  found[`${releases}, top entry`] = topReleaseVersion(readFileSync(releases, 'utf8'));
} else {
  console.log(`${releases} does not exist yet; its version is not checked.`);
}
for (const [place, value] of Object.entries(found)) {
  if (value !== version) {
    problems.push(`Version in ${place} is ${value ?? 'missing'}, VERSION is ${version}`);
  }
}

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter((file) => file !== '' && needsSpdxHeader(file) && existsSync(file));
for (const file of files) {
  if (!hasSpdxHeader(readFileSync(file, 'utf8'))) problems.push(`No SPDX header: ${file}`);
}

// The licences of the shipped libraries ask for their full text in each copy.
const texts = existsSync('public/third-party.txt')
  ? readFileSync('public/third-party.txt', 'utf8')
  : '';
for (const [name, item] of Object.entries(lock.packages)) {
  if (name === '' || item.dev) continue;
  const title = `${name.replace('node_modules/', '')} ${item.version ?? ''}`.toLowerCase();
  if (!texts.toLowerCase().includes(title)) problems.push(`No licence text of ${title}`);
}

problems.push(...licenceProblems(lock.packages).map((line) => `Licence does not fit: ${line}`));

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
const count = Object.keys(lock.packages).length - 1;
console.log(
  `Version ${version}, ${files.length} source files, ${count} package licences: all good.`,
);
