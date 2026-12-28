#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Runs every check of the project and stops at the first failure.
#
# PIPELINE_PART      all (default), checks, e2e-chrome or e2e-firefox
# PIPELINE_USE_DIST  1 = the browser tests use the dist/ that is there
# CI                 true = a step that has nothing to check is an error
set -euo pipefail
cd "$(dirname "$0")"

part="${PIPELINE_PART:-all}"
skipped=()

step() {
  printf '\n=== %s ===\n' "$1"
}

skip() {
  printf 'SKIPPED: %s\n' "$1"
  if [ "${CI:-}" = "true" ]; then
    echo "A skipped step is an error in CI." >&2
    exit 1
  fi
  skipped+=("$1")
}

install_packages() {
  step "Install the locked packages"
  npm ci --no-fund --no-audit
}

build_site() {
  step "Build the page, the SBOM and version.json"
  if [ ! -f index.html ]; then
    skip "build: index.html is missing"
    return
  fi
  # The page shows the commit that is checked out, also on a manual start.
  GITHUB_SHA="$(git rev-parse HEAD)" npm run build:site
}

run_checks() {
  local shell_files actionlint
  step "Format (Prettier: code, JSON, YAML, Markdown)"
  # Only files of the project, not what an editor or a sandbox leaves here.
  git ls-files -z --cached --others --exclude-standard |
    xargs -0 npx --no-install prettier --check --ignore-unknown
  step "Lint (ESLint)"
  npm run lint
  step "Types (TypeScript)"
  npm run typecheck
  step "Lint Markdown"
  npm run lint:md
  step "Lint shell scripts (ShellCheck)"
  mapfile -t shell_files < <(git ls-files --cached --others --exclude-standard -- '*.sh')
  # The one tool without a fixed version (D-125), so the log names it.
  shellcheck --version | sed -n 2p
  shellcheck "${shell_files[@]}"
  step "Lint workflows (actionlint)"
  actionlint="$(scripts/install-tool.sh actionlint | tail -n 1)"
  "$actionlint" -color
  step "Version, licence headers and dependency licences"
  node scripts/repo-checks.ts
  step "Security audit of the production packages"
  npm audit --omit=dev --audit-level=high
  step "Unit and integration tests with the coverage gate"
  if [ -d tests/unit ]; then
    npm run coverage
  else
    npm test
    skip "coverage gate: tests/unit is missing"
  fi
  build_site
}

run_browser_tests() {
  step "Browser tests in $1"
  # The same wide font as on GitHub, so that a text that is too wide fails here too (D-115).
  FONTCONFIG_FILE="$PWD/config/fonts.conf" E2E_BROWSER="$1" npm run test:e2e
}

prepare_browser_part() {
  install_packages
  if [ "${PIPELINE_USE_DIST:-0}" != "1" ]; then
    build_site
  elif [ ! -f dist/index.html ]; then
    echo "PIPELINE_USE_DIST=1 is set, but dist/index.html is missing." >&2
    exit 1
  fi
}

case "$part" in
  all)
    install_packages
    run_checks
    run_browser_tests chrome
    run_browser_tests firefox
    ;;
  checks)
    install_packages
    run_checks
    ;;
  e2e-chrome | e2e-firefox)
    prepare_browser_part
    run_browser_tests "${part#e2e-}"
    ;;
  *)
    echo "Unknown PIPELINE_PART: $part" >&2
    exit 2
    ;;
esac

if [ "${#skipped[@]}" -gt 0 ]; then
  printf '\nPipeline part "%s" passed, but NOT complete. Skipped:\n' "$part"
  printf -- '- %s\n' "${skipped[@]}"
else
  printf '\nPipeline part "%s" passed.\n' "$part"
fi
