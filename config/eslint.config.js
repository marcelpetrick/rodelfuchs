// SPDX-License-Identifier: GPL-3.0-or-later
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Which part of the code may import which: docs/architecture.md. */
const boundary = (folder, forbidden, allowed) => {
  const message = `src/${folder} may import only ${allowed}.`;
  // A selector ends its pattern at the first "/", so the slash needs its code.
  const pattern = `/${forbidden.replaceAll('/', '\\u002F')}/`;
  return {
    files: [`src/${folder}/**/*.ts`],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: forbidden, message }] }],
      // The rule above does not see import().
      'no-restricted-syntax': [
        'error',
        { selector: `ImportExpression > Literal[value=${pattern}]`, message },
        { selector: `ImportExpression > TemplateLiteral > [value.raw=${pattern}]`, message },
      ],
    },
  };
};

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'artifacts', 'node_modules', '.claude'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  boundary('contract', '^[.][.]/', 'its own files'),
  boundary('data', '/(domain|i18n|map|ui)(/|$)', 'src/contract'),
  boundary('domain', '/(data|i18n|map|ui)(/|$)', 'src/contract'),
  boundary('i18n', '/(data|domain|map|ui)(/|$)', 'src/contract'),
  boundary(
    'map',
    '/data(/|$)|/ui(/(?!(dom|format)$)|$)',
    'src/contract, src/domain, src/i18n, src/ui/dom and src/ui/format',
  ),
  boundary('ui', '/data(/|$)', 'src/contract, src/domain, src/i18n and src/map'),
);
