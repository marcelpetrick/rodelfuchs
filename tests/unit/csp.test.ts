// SPDX-License-Identifier: GPL-3.0-or-later
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, DATA_HOSTS, HEIGHT_TILES, TILE_HOST } from '../../config/csp';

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

  it('allows the heights of the snow map from one folder only', () => {
    const connect = policy.split('; ').find((rule) => rule.startsWith('connect-src'));
    expect(connect).toContain(` ${HEIGHT_TILES}`);
    expect(HEIGHT_TILES).toMatch(/^https:\/\/s3\.amazonaws\.com\/[\w-]+\/terrarium\/$/);
    expect(readFileSync('src/map/snow-layer.ts', 'utf8')).toContain(HEIGHT_TILES);
    // The worker is outside the policy, so it must not load anything.
    for (const name of ['snow-worker', 'snow-calculator', 'snow-paint', 'png'])
      expect(readFileSync(`src/map/${name}.ts`, 'utf8')).not.toMatch(/fetch\(|XMLHttpRequest/);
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
