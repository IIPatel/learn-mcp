#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/scripts"
cp -R "$ROOT/src" "$ROOT/test" "$ROOT/evals" "$tmp/"
cp "$ROOT/scripts/check-architecture.sh" "$tmp/scripts/"
printf '\nimport postgres from "postgres";\n' >> "$tmp/src/widgets.ts"
if (cd "$tmp" && bash scripts/check-architecture.sh >architecture-negative.log 2>&1); then
  echo "Negative control failed: forbidden database-driver import was accepted." >&2
  exit 1
fi
if ! grep -q "database driver import is forbidden in src/widgets.ts" "$tmp/architecture-negative.log"; then
  cat "$tmp/architecture-negative.log" >&2
  echo "Negative control failed for an unexpected reason." >&2
  exit 1
fi
cat "$tmp/architecture-negative.log"
echo "Architecture negative control passed: the deliberate import was rejected."
