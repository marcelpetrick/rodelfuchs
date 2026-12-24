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

/** Newest tag vX.Y.Z that is not the current one; null for the first release. */
export function previousTag(tags: string[], current: string): string | null {
  const parts = (tag: string): number[] => tag.slice(1).split('.').map(Number);
  const older = tags
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag) && tag !== current)
    .sort((a, b) => {
      const [x, y] = [parts(a), parts(b)];
      return (y[0] ?? 0) - (x[0] ?? 0) || (y[1] ?? 0) - (x[1] ?? 0) || (y[2] ?? 0) - (x[2] ?? 0);
    });
  return older[0] ?? null;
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
