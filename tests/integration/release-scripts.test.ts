// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseLog, previousTag, renderChangelog } from '#scripts/changelog';
import { isCompatible, licenceProblems } from '#scripts/licences';
import { hasSpdxHeader, needsSpdxHeader, topReleaseVersion } from '#scripts/source-rules';

describe('changelog', () => {
  it('finds the previous tag by number, not by text', () => {
    expect(previousTag(['v0.9.0', 'v0.10.0', 'v0.11.0', 'x', ''], 'v0.11.0')).toBe('v0.10.0');
  });

  it('knows that the first release has no previous tag', () => {
    expect(previousTag(['v0.1.0', ''], 'v0.1.0')).toBeNull();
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
