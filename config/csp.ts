// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/** The only servers that the page may read from. Add the host of a new source here. */
export const DATA_HOSTS = [
  'https://api.open-meteo.com',
  'https://api-weather.services.siag.it',
  'https://dataset.api.hub.geosphere.at',
  'https://tourism.opendatahub.com',
  'https://wiski.tirol.gv.at',
];
/**
 * Heights of the ground for the snow map. Only this folder: the host also serves the files of
 * other people. The page loads them, not a worker, so the policy really covers them.
 */
export const HEIGHT_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
export const TILE_HOST = 'https://tile.openstreetmap.org';

/** Allows our own files and the inline scripts of this page, and nothing else. */
export function contentSecurityPolicy(html: string): string {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code = '']) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
  );
  return [
    "default-src 'none'",
    ["script-src 'self'", ...inline].join(' '),
    "style-src 'self'",
    `img-src 'self' data: ${TILE_HOST}`,
    "font-src 'self'",
    ["connect-src 'self'", ...DATA_HOSTS, HEIGHT_TILES].join(' '),
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

const CHARSET = '<meta charset="utf-8" />';

/** Writes the policy into the built page. GitHub Pages cannot send it as a header. */
export function cspPlugin(): Plugin {
  return {
    name: 'rodelfuchs-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        // Without this check, a page without the policy would go online and nobody would see it.
        if (!html.includes(CHARSET)) throw new Error(`index.html needs ${CHARSET} for the policy`);
        return html.replace(
          CHARSET,
          (charset) =>
            `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(html)}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`,
        );
      },
    },
  };
}
