// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  parseLog,
  previousTag,
  publishedTags,
  renderChangelog,
  startTags,
} from '#scripts/changelog';
import { isCompatible, licenceProblems } from '#scripts/licences';
import { hasSpdxHeader, needsSpdxHeader, topReleaseVersion } from '#scripts/source-rules';

/** One entry as "gh release list --json tagName,isDraft,isPrerelease" writes it. */
const release = (tagName: string, isDraft = false, isPrerelease = false) => ({
  tagName,
  isDraft,
  isPrerelease,
});

describe('changelog', () => {
  it('finds the previous tag by number, not by text', () => {
    expect(previousTag(['v0.9.0', 'v0.10.0', 'v0.11.0', 'x', ''], 'v0.11.0')).toBe('v0.10.0');
  });

  it('knows that the first release has no previous tag', () => {
    expect(previousTag(['v0.1.0', ''], 'v0.1.0')).toBeNull();
  });

  it('never starts at a higher version, such as a wrong tag', () => {
    expect(previousTag(['v0.16.1', 'v17.0.0'], 'v0.17.0')).toBe('v0.16.1');
  });

  it('finds the version before an old tag that is released again', () => {
    expect(previousTag(['v0.3.0', 'v0.2.0', 'v0.1.0'], 'v0.2.0')).toBe('v0.1.0');
  });

  it('ignores names that are not exactly a version tag', () => {
    const names = ['--output=x', 'v0.1.1;id', 'v0.1.2\n', 'v0.1.３', 'v0.1.4-rc.1', 'v0.1.0'];
    expect(previousTag(names, 'v0.2.0')).toBe('v0.1.0');
  });

  it('refuses a current tag that is not a version', () => {
    expect(() => previousTag(['v0.1.0'], 'v0.2.0-rc.1')).toThrow('v0.2.0-rc.1');
  });

  it('starts at the last published release, not at a tag whose release failed', () => {
    const list = JSON.stringify([
      release('v0.19.0', false, true),
      release('v0.18.0', true),
      release('v0.16.1'),
      release('v0.16.0'),
    ]);
    const { tags, source } = startTags(list, ['v0.17.0', 'v0.16.1'], true);
    expect(previousTag(tags, 'v0.20.0')).toBe('v0.16.1');
    expect(source).toBe('published releases');
  });

  it('accepts a list without any release', () => {
    expect(publishedTags('[]')).toEqual([]);
  });

  it.each([
    '',
    'HTTP 403',
    'null',
    '{"message":"Not Found"}',
    '[null]',
    '["v0.1.0"]',
    '[{"tagName":"v0.1.0","isDraft":false}]',
    '[{"tagName":"v0.1.0","isPrerelease":false}]',
    '[{"tagName":1,"isDraft":false,"isPrerelease":false}]',
  ])('refuses the unreadable list "%s"', (list) => {
    expect(() => publishedTags(list)).toThrow('list of releases');
  });

  it('stops in the release workflow when the list is missing', () => {
    expect(() => startTags(null, ['v0.1.0'], true)).toThrow('RELEASE_LIST');
  });

  it('uses the git tags on a computer without the list and says so', () => {
    const { tags, source } = startTags(null, ['v0.1.0'], false);
    expect(tags).toEqual(['v0.1.0']);
    expect(source).toContain('git tags, because RELEASE_LIST is not set');
  });

  it('groups commits and links them', () => {
    const log =
      'aaaaaaaaaa\x1ffeat(map): Größe zeigen 🦊\x1f\x1e\n' +
      'bbbbbbbbbb\x1ffix!: drop old key\x1f\x1e\n' +
      'cccccccccc\x1fno convention\x1fline 1\nline 2\n\x1e\n';
    const commits = parseLog(log);
    expect(commits).toHaveLength(3);
    const text = renderChangelog(commits);
    expect(text).toContain('### Features\n\n- **map:** Größe zeigen 🦊 ([aaaaaaa](https://');
    expect(text).toContain('### Incompatible changes\n\n- drop old key');
    expect(text).toContain('### Other changes\n\n- no convention');
  });

  it('does not notify people or accept markup from a commit message', () => {
    const text = renderChangelog([{ sha: 'a', subject: 'fix: ask @someone <b>', body: '' }]);
    expect(text).not.toContain('@someone');
    expect(text).toContain('\\<b\\>');
  });
});

describe('licences', () => {
  it.each(['MIT', '(MIT OR Proprietary)', '(MIT AND Zlib)', '(MIT AND (X OR ISC))'])(
    'accepts %s',
    (licence) => expect(isCompatible(licence)).toBe(true),
  );
  it.each(['GPL-2.0-only', '(MIT AND Proprietary)', '', 'MIT ISC', 'SSPL-1.0'])(
    'refuses "%s"',
    (licence) => expect(isCompatible(licence)).toBe(false),
  );
  it('allows a named exception only for a tool, not for a shipped package', () => {
    const entry = { version: '1.0.0', license: 'CC-BY-3.0' };
    const path = 'node_modules/spdx-exceptions';
    expect(licenceProblems({ '': {}, [path]: { ...entry, dev: true } })).toEqual([]);
    expect(licenceProblems({ [path]: entry })).toEqual(['spdx-exceptions@1.0.0: CC-BY-3.0']);
    expect(licenceProblems({ 'node_modules/a': {} })).toEqual(['a@?: no licence given']);
  });
});

describe('source rules', () => {
  it('finds the licence header near the top', () => {
    expect(hasSpdxHeader('#!/bin/sh\n# SPDX-License-Identifier: GPL-3.0-or-later\n')).toBe(true);
    expect(hasSpdxHeader('\n\n\n\n\n// SPDX-License-Identifier: GPL-3.0-or-later')).toBe(false);
    expect(needsSpdxHeader('src/a.ts')).toBe(true);
    expect(needsSpdxHeader('a.json')).toBe(false);
  });
  it('reads the version of the newest release', () => {
    expect(topReleaseVersion("[{ version: '0.2.0' }, { version: '0.1.0' }]")).toBe('0.2.0');
    expect(topReleaseVersion('[]')).toBeUndefined();
  });
});
