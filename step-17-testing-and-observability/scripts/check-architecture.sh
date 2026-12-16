#!/usr/bin/env bash
# Static checks cannot prove runtime auth, RLS, or dynamic-import safety; those require integration tests.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
fail(){ echo "ARCHITECTURE VIOLATION: $1" >&2; exit 1; }
for dir in src test evals; do
  [[ -d "$dir" ]] || fail "required directory missing: $dir"
done
for file in src/index.ts src/widgets.ts src/semantic.ts src/skills.ts; do
  [[ -f "$file" ]] || fail "required file missing: $file"
  if ! grep -Eq '(^|[[:space:]])(import|export)[^;]*(from[[:space:]]*)?["\x27](postgres|@neondatabase/serverless)["\x27]' "$file"; then
    :
  else
    line="$(grep -En 'postgres|@neondatabase/serverless' "$file" | head -n1)"
    fail "database driver import is forbidden in $file: $line"
  fi
done
if grep -RInE 'z\.(object|record)\([^)]*(orgId|userId)' src; then
  fail "tool schemas must not accept caller-supplied orgId/userId"
fi
if ! grep -q 'tenantObjectName' src/index.ts; then
  fail "MCP composition root no longer uses the tenant object-name helper"
fi
if ! grep -q 'resolveTenantContext' src/index.ts; then
  fail "MCP request path no longer resolves current tenant membership"
fi
echo "Architecture checks passed (static rules only)."
