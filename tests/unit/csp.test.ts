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

  it('knows the host of every source, so that no source is blocked', () => {
    const folder = 'src/data/providers';
    const code = readdirSync(folder).map((name) => readFileSync(`${folder}/${name}`, 'utf8'));
    for (const host of DATA_HOSTS) {
      expect(policy).toContain(host);
      expect(code.join('\n'), host).toContain(host);
    }
    expect(readFileSync('src/map/map-view.ts', 'utf8')).toContain(TILE_HOST);
  });
});
