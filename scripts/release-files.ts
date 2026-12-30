// SPDX-License-Identifier: GPL-3.0-or-later
// Writes the files of a GitHub release from a finished dist/:
// the zip, the SBOM (SPDX and CycloneDX), CHANGELOG.md, SHA256SUMS and the release text.
// Usage: node scripts/release-files.ts [output directory]
// RELEASE_LIST  file with the output of gh release list --json tagName,isDraft,isPrerelease.
//               The changelog starts at the last published release in it. The release workflow
//               needs it. Without it, a local run uses the git tags.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import {
  PAGE,
  parseLog,
  previousTag,
  renderChangelog,
  REPOSITORY,
  startTags,
} from '#scripts/changelog';
import { SBOM_FILES } from '#scripts/sbom';

const output = process.argv[2] ?? 'artifacts/release';
const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' });

const version = readFileSync('VERSION', 'utf8').trim();
const tag = `v${version}`;
const commit = git('rev-parse', 'HEAD').trim();
const site = JSON.parse(readFileSync('dist/version.json', 'utf8')) as {
  version: string;
  commit: string;
};
if (site.version !== version || site.commit !== commit) {
  throw new Error(`dist/ is ${site.version} from ${site.commit}, wanted ${version} from ${commit}`);
}

rmSync(output, { recursive: true, force: true });
const folder = `rodelfuchs-${version}`;
mkdirSync(`${output}/stage`, { recursive: true });
cpSync('dist', `${output}/stage/${folder}`, { recursive: true });
copyFileSync('LICENSE', `${output}/stage/${folder}/LICENSE`);
const zip = `${folder}.zip`;
execFileSync('python3', ['-m', 'zipfile', '-c', `../${zip}`, folder], { cwd: `${output}/stage` });
rmSync(`${output}/stage`, { recursive: true });

const sboms = Object.values(SBOM_FILES);
for (const name of sboms) copyFileSync(`dist/${name}`, `${output}/${name}`);

const listFile = process.env['RELEASE_LIST'] ?? '';
const { tags, source } = startTags(
  listFile === '' ? null : readFileSync(listFile, 'utf8'),
  git('tag', '--merged', 'HEAD').split('\n'),
  process.env['GITHUB_ACTIONS'] === 'true',
);
const before = previousTag(tags, tag);
console.log(`Changelog of ${tag} starts at ${before ?? 'the first commit'} (from: ${source}).`);
const range = before === null ? 'HEAD' : `${before}..HEAD`;
const commits = parseLog(git('log', '--no-merges', '--format=%H%x1f%s%x1f%b%x1e', range));
const changes = renderChangelog(commits);
writeFileSync(`${output}/CHANGELOG.md`, `# Changelog\n\n## ${version}\n\n${changes}`);

const sums = [zip, ...sboms, 'CHANGELOG.md'].map((name) => {
  const hash = createHash('sha256').update(readFileSync(`${output}/${name}`));
  return `${hash.digest('hex')}  ${name}\n`;
});
writeFileSync(`${output}/SHA256SUMS`, sums.join(''));

const since =
  before === null
    ? 'This is the first release.'
    : `Changes since [${before}](${REPOSITORY}/compare/${before}...${tag}).`;
writeFileSync(
  `${output}/release-notes.md`,
  `**Open the map / Karte öffnen: <${PAGE}>**

| What | Where |
| --- | --- |
| Public page | <${PAGE}> |
| Components (SBOM, SPDX 2.3) | [${SBOM_FILES.spdx}](${REPOSITORY}/releases/download/${tag}/${SBOM_FILES.spdx}) |
| Components (SBOM, CycloneDX) | [${SBOM_FILES.cyclonedx}](${REPOSITORY}/releases/download/${tag}/${SBOM_FILES.cyclonedx}) |
| Commit | [${commit}](${REPOSITORY}/commit/${commit}) |
| Pages deployments | [list](${REPOSITORY}/deployments/github-pages) |

${since}

${changes}`,
);
console.log(`${output}: ${zip}, ${sboms.join(', ')}, CHANGELOG.md, SHA256SUMS, release-notes.md`);
