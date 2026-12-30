// SPDX-License-Identifier: GPL-3.0-or-later

export const REPOSITORY = 'https://github.com/marcelpetrick/rodelfuchs';
export const PAGE = 'https://marcelpetrick.github.io/rodelfuchs/';

export interface Commit {
  sha: string;
  subject: string;
  body: string;
}

const SECTIONS: [string, string][] = [
  ['feat', 'Features'],
  ['fix', 'Fixes'],
  ['perf', 'Speed'],
  ['docs', 'Documents'],
];
const OTHER = 'Other changes';
const BREAKING = 'Incompatible changes';

const VERSION_TAG = /^v\d+\.\d+\.\d+$/;

/** Above 0 when tag a is the higher version. */
function compareTags(a: string, b: string): number {
  const parts = (tag: string): number[] => tag.slice(1).split('.').map(Number);
  const [x, y] = [parts(a), parts(b)];
  return (x[0] ?? 0) - (y[0] ?? 0) || (x[1] ?? 0) - (y[1] ?? 0) || (x[2] ?? 0) - (y[2] ?? 0);
}

/** Newest tag vX.Y.Z below the current one; null for the first release. */
export function previousTag(tags: string[], current: string): string | null {
  if (!VERSION_TAG.test(current)) throw new Error(`Not a version tag: "${current}"`);
  const lower = tags
    .filter((tag) => VERSION_TAG.test(tag) && compareTags(tag, current) < 0)
    .sort(compareTags);
  return lower.at(-1) ?? null;
}

interface Release {
  tagName: string;
  isDraft: boolean;
  isPrerelease: boolean;
}

function isRelease(value: unknown): value is Release {
  if (typeof value !== 'object' || value === null) return false;
  const { tagName, isDraft, isPrerelease } = value as Record<string, unknown>;
  return (
    typeof tagName === 'string' && typeof isDraft === 'boolean' && typeof isPrerelease === 'boolean'
  );
}

/**
 * The tags with a public release, without drafts and prereleases.
 * Reads the output of gh release list --json tagName,isDraft,isPrerelease
 */
export function publishedTags(list: string): string[] {
  let releases: unknown;
  try {
    releases = JSON.parse(list);
  } catch (cause) {
    throw new Error('The list of releases is not JSON', { cause });
  }
  if (!Array.isArray(releases) || !releases.every(isRelease)) {
    throw new Error('The list of releases has an unknown form');
  }
  return releases
    .filter((release) => !release.isDraft && !release.isPrerelease)
    .map((release) => release.tagName);
}

/**
 * The tags that a changelog can start at, and in words where they come from.
 * Only a computer outside the release workflow may do without the list of releases.
 */
export function startTags(
  list: string | null,
  gitTags: string[],
  inWorkflow: boolean,
): { tags: string[]; source: string } {
  if (list !== null) return { tags: publishedTags(list), source: 'published releases' };
  if (inWorkflow) throw new Error('RELEASE_LIST must name the file with the list of releases');
  return {
    tags: gitTags,
    source: 'git tags, because RELEASE_LIST is not set; a tag can be without a published release',
  };
}

/** Reads the output of git log --format=%H%x1f%s%x1f%b%x1e */
export function parseLog(log: string): Commit[] {
  return log
    .split('\x1e')
    .map((record) => record.trim())
    .filter((record) => record !== '')
    .map((record) => {
      const [sha = '', subject = '', body = ''] = record.split('\x1f');
      return { sha, subject, body: body.trim() };
    });
}

/** Keeps text from a commit message from becoming a mention or markup. */
function escapeText(text: string): string {
  return text.replace(/([\\`*_[\]<>])/g, '\\$1').replace(/@(?=\w)/g, '@\u200B');
}

export function renderChangelog(commits: Commit[]): string {
  const groups = new Map<string, string[]>();
  for (const commit of commits) {
    const match = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/.exec(commit.subject);
    const [, type = '', scope, bang, text = commit.subject] = match ?? [];
    const breaking = bang === '!' || /^BREAKING[ -]CHANGE:/m.test(commit.body);
    const title = breaking ? BREAKING : (SECTIONS.find(([name]) => name === type)?.[1] ?? OTHER);
    const prefix = scope === undefined ? '' : `**${escapeText(scope)}:** `;
    const link = `([${commit.sha.slice(0, 7)}](${REPOSITORY}/commit/${commit.sha}))`;
    const lines = groups.get(title) ?? [];
    lines.push(`- ${prefix}${escapeText(text)} ${link}`);
    groups.set(title, lines);
  }
  return [BREAKING, ...SECTIONS.map(([, title]) => title), OTHER]
    .filter((title) => groups.has(title))
    .map((title) => `### ${title}\n\n${(groups.get(title) ?? []).join('\n')}\n`)
    .join('\n');
}
