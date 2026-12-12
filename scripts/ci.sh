#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

step() {
  printf '\n==> %s\n' "$1"
}

step "typecheck"
npm run --silent typecheck

step "lint"
npm run --silent lint

step "test"
npm test --silent

step "build"
npm run --silent build

printf '\nAll checks passed.\n'
