// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment node
// docs/architecture.md promises that a forbidden import makes lint fail.
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const eslint = new ESLint({ overrideConfigFile: 'config/eslint.config.js' });

async function messages(folder: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: `src/${folder}/example.ts` });
  return (result?.messages ?? []).map(({ message }) => message);
}

// The first run loads the rules, which takes seconds on a busy computer.
beforeAll(() => messages('ui', ''), 60_000);

const FORMS = [
  ['a static import', (path: string) => `import '${path}';\n`],
  ['import()', (path: string) => `void import('${path}');\n`],
  ['import() with a template', (path: string) => `void import(\`${path}\`);\n`],
] as const;

describe.each(FORMS)('%s', (_name, code) => {
  it.each([
    ['contract', '../data/client'],
    ['data', '../ui/dom'],
    ['domain', '../map/markers'],
    ['i18n', '../domain'],
    ['map', '../ui/app'],
    ['map', '../data/client'],
    ['ui', '../data'],
  ])('src/%s must not load %s', async (folder, path) => {
    const found = await messages(folder, code(path));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`src/${folder} may import only`);
  });

  it.each([
    ['data', '../contract/types'],
    ['i18n', './fr'],
    ['map', '../ui/dom'],
    ['ui', '../map/map-view'],
  ])('src/%s may load %s', async (folder, path) => {
    expect(await messages(folder, code(path))).toEqual([]);
  });
});
