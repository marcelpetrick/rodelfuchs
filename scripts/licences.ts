// SPDX-License-Identifier: GPL-3.0-or-later

/** Licences that can be combined with GPL-3.0-or-later. */
const COMPATIBLE = new Set([
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'CC-BY-4.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'LGPL-3.0-or-later',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'PSF-2.0',
  'Python-2.0',
  'Unlicense',
  'Zlib',
]);

/** Build tools that we run but never ship. Key: package, value: its licence. */
const TOOL_EXCEPTIONS: Record<string, string> = {
  // A list of licence names, used by the SBOM tool.
  'spdx-exceptions': 'CC-BY-3.0',
};

/** Understands "A", "(A OR B)" and "(A AND B)", also nested. */
export function isCompatible(expression: string): boolean {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let position = 0;

  function atom(): boolean {
    const token = tokens[position++];
    if (token !== '(') return token !== undefined && COMPATIBLE.has(token);
    const result = either();
    if (tokens[position++] !== ')') throw new Error(`Bad licence expression: ${expression}`);
    return result;
  }
  function both(): boolean {
    let result = atom();
    while (tokens[position] === 'AND') {
      position++;
      result = atom() && result;
    }
    return result;
  }
  function either(): boolean {
    let result = both();
    while (tokens[position] === 'OR') {
      position++;
      result = both() || result;
    }
    return result;
  }

  const result = either();
  return result && position === tokens.length;
}

export interface LockPackage {
  version?: string;
  license?: string;
  dev?: boolean;
  devOptional?: boolean;
}

/** Returns one line for each package whose licence does not fit. */
export function licenceProblems(packages: Record<string, LockPackage>): string[] {
  const problems: string[] = [];
  for (const [path, entry] of Object.entries(packages)) {
    if (path === '') continue;
    const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const licence = entry.license;
    const isTool = entry.dev === true || entry.devOptional === true;
    if (licence !== undefined && isCompatible(licence)) continue;
    if (isTool && licence !== undefined && TOOL_EXCEPTIONS[name] === licence) continue;
    problems.push(`${name}@${entry.version ?? '?'}: ${licence ?? 'no licence given'}`);
  }
  return problems;
}
