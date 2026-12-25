// SPDX-License-Identifier: GPL-3.0-or-later
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { cspPlugin } from './csp.ts';

const version = readFileSync('VERSION', 'utf8').trim();

function commit(): string {
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig({
  // Relative URLs work under any GitHub Pages project path.
  base: './',
  plugins: [cspPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(process.env['GITHUB_SHA'] ?? commit()),
  },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: true,
    // The places change more often than the code, so the browser caches them apart.
    // Their translations in registry/i18n belong to the files of the languages.
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'places', test: /\/registry\/[^/]+$/ }] } },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    // A busy machine is slow, not wrong. A test that hangs still fails.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.d.ts', 'src/contract/types.ts'],
      reporter: ['text', 'html', 'json-summary', 'lcov'],
      thresholds: { lines: 99, statements: 99, functions: 99, branches: 99 },
    },
  },
});
