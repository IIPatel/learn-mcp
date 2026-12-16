#!/usr/bin/env bash
# Static checks cannot prove runtime auth, RLS, tracing propagation, or dynamic-import safety; integration tests cover those boundaries.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
fail(){ echo "ARCHITECTURE VIOLATION: $1" >&2; exit 1; }
for dir in src test evals; do [[ -d "$dir" ]] || fail "required directory missing: $dir"; done
for file in src/index.ts src/widgets.ts src/semantic.ts src/skills.ts; do
  [[ -f "$file" ]] || fail "required file missing: $file"
  if grep -Eq "from ['\"](postgres|@neondatabase/serverless)['\"]" "$file"; then
    line="$(grep -En "from ['\"](postgres|@neondatabase/serverless)['\"]" "$file" | head -n1)"
    fail "database driver import is forbidden in $file: $line"
  else
    status=$?
    [[ $status -eq 1 ]] || fail "database-driver search failed for $file (grep exit $status)"
  fi
done
if grep -RInE 'z\.(object|record)\([^)]*(orgId|userId)' src; then
  fail "tool schemas must not accept caller-supplied orgId/userId"
else
  status=$?
  [[ $status -eq 1 ]] || fail "tool-schema search failed (grep exit $status)"
fi
if grep -RInE 'db\.begin|set_config\(' src --exclude=tenant.ts; then
  fail "SQL transactions and set_config must be centralized in src/tenant.ts"
else
  status=$?
  [[ $status -eq 1 ]] || fail "tenant-transaction search failed (grep exit $status)"
fi
grep -q 'tenantObjectName' src/index.ts || fail "MCP composition root no longer uses the tenant object-name helper"
grep -q 'resolveTenantContext' src/index.ts || fail "MCP request path no longer resolves current tenant membership"
echo "Architecture checks passed (static rules only)."
