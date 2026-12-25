// SPDX-License-Identifier: GPL-3.0-or-later
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, DATA_HOSTS, TILE_HOST } from '../../config/csp';

describe('Content-Security-Policy', () => {
  const policy = contentSecurityPolicy(readFileSync('index.html', 'utf8'));

  it('allows the theme script by its hash and no other inline code', () => {
    expect(policy).toMatch(/script-src 'self' 'sha256-[\w+/]+=*';/);
    expect(policy).not.toContain('unsafe');
    expect(contentSecurityPolicy('<p></p>')).toContain("script-src 'self';");
  });

  it('allows every active source, so that no source is blocked', () => {
    const { active } = JSON.parse(readFileSync('registry/sources.json', 'utf8')) as {
      active: { endpoints: string[] }[];
    };
    const origins = active.flatMap(({ endpoints }) => endpoints.map((url) => new URL(url).origin));
    expect([...new Set(origins)].sort()).toEqual([...DATA_HOSTS].sort());
    for (const origin of origins) expect(policy).toContain(origin);
  });

  it('names only hosts that the code uses', () => {
    const folder = 'src/data/providers';
    const code = readdirSync(folder).map((name) => readFileSync(`${folder}/${name}`, 'utf8'));
    for (const host of DATA_HOSTS) {
      expect(policy).toContain(host);
      expect(code.join('\n'), host).toContain(host);
    }
    expect(readFileSync('src/map/map-view.ts', 'utf8')).toContain(TILE_HOST);
  });
});
