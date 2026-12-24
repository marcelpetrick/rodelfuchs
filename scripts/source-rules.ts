// SPDX-License-Identifier: GPL-3.0-or-later

const HEADER = 'SPDX-License-Identifier: GPL-3.0-or-later';
const SOURCE = /\.(ts|js|mjs|cjs|css|html|sh|ya?ml)$/;

export function needsSpdxHeader(path: string): boolean {
  return SOURCE.test(path);
}

/** The header must be in the first five lines (after "#!" or the doctype). */
export function hasSpdxHeader(content: string): boolean {
  return content.split('\n', 5).some((line) => line.includes(HEADER));
}

/** The first "version: 'x.y.z'" in the release list of the page. */
export function topReleaseVersion(source: string): string | undefined {
  return /\bversion\s*:\s*['"`]v?(\d+\.\d+\.\d+)['"`]/.exec(source)?.[1];
}
