import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/sales.ts", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
const step07Matrix = readFileSync(new URL("../test/tenancy/cross-tenant.sql", import.meta.url), "utf8");
const matrix = readFileSync(new URL("../test/rls-matrix.sql", import.meta.url), "utf8");
const semantic = readFileSync(new URL("../src/semantic.ts", import.meta.url), "utf8");
const semanticMigration = readFileSync(new URL("../db/migrations/007_semantic_search.sql", import.meta.url), "utf8");

function validate(sourceText, matrixText) {
  const questionsBlock = sourceText.match(/const questionSql:[\s\S]*?= \{([\s\S]*?)\n\};/);
  assert.ok(questionsBlock, "Could not locate the fixed business-question SQL allowlist.");
  const questions = [...questionsBlock[1].matchAll(/^\s{2}([a-z_]+):\s*"([^"]+)"/gm)];
  assert.equal(questions.length, 10, "Expected ten fixed business-question queries.");
  for (const [, name, sql] of questions) {
    assert.match(sql, /org_id=\$1/, name + " is missing its tenant WHERE predicate");
    assert.match(sql, /\$2/, name + " lost its optional date parameter");
    assert.doesNotMatch(sql, /;|--|\/\*/, name + " contains SQL statement/comment injection syntax");
    if (/\bJOIN\b/i.test(sql)) {
      assert.match(sql, /USING\s*\(org_id\s*,/i, name + " must join on tenant-aware composite keys");
    }
  }

  function methodBody(name) {
    const start = sourceText.indexOf("async " + name + "(");
    assert.notEqual(start, -1, "Missing repository method " + name);
    const next = sourceText.indexOf("\n    async ", start + 1);
    return sourceText.slice(start, next === -1 ? sourceText.length : next);
  }

  const methods = ["describe", "answer", "listOrders", "getSummary", "createOrder"];
  for (const name of methods) {
    assert.match(methodBody(name), /forTenant\(async \(tx\)/, name + " runs outside forTenant");
  }

  const listOrders = methodBody("listOrders");
  assert.match(listOrders, /o\.org_id=\$\{identity\.organizationId\}/, "listOrders lost its tenant WHERE predicate");
  assert.match(listOrders, /pi\.org_id=o\.org_id/, "product filter lost its tenant-aware correlation");

  const summary = methodBody("getSummary");
  assert.equal((summary.match(/org_id=\$\{identity\.organizationId\}/g) ?? []).length, 3,
    "Each summary branch must have its own tenant predicate");

  const createOrder = methodBody("createOrder");
  assert.match(createOrder, /customers WHERE org_id=\$\{identity\.organizationId\}/, "customer lookup lost tenant scope");
  assert.match(createOrder, /products WHERE org_id=\$\{identity\.organizationId\}/, "product lookup lost tenant scope");
  assert.match(createOrder, /VALUES \(\$\{identity\.organizationId\},/, "order writes lost verified tenant ownership");

  assert.match(sourceText, /set_config\('app\.tenant_id', \$\{identity\.organizationId\}, true\)/,
    "Tenant context must be transaction-local and sourced from the verified identity");
  assert.match(matrixText, /policy_record\.with_check IS NULL/, "RLS matrix cannot detect a missing WITH CHECK");
  assert.match(matrixText, /test_tenants text\[\] := ARRAY\[/, "RLS matrix must exercise explicit seeded tenant identities");
  assert.match(matrixText, /PERFORM set_config\('app\.tenant_id','',true\)/, "RLS matrix must test fail-closed empty tenant context");
}

validate(source, matrix);

const inputSchemas = [...worker.matchAll(/inputSchema:\s*\{([\s\S]*?)\}\s*,\s*annotations/g)]
  .map((match) => match[1]);
assert.ok(inputSchemas.length > 0, "Could not find MCP tool input schemas.");
for (const schema of inputSchemas) {
  assert.doesNotMatch(schema, /\b(?:orgId|organizationId|userId)\s*:/,
    "A tool input schema must not accept a company or user ID.");
}
assert.doesNotMatch(worker, /server\.registerResource\s*\(/,
  "Any future resource handler needs an explicit tenant-isolation test.");
assert.doesNotMatch(worker, /server\.registerPrompt\s*\(/,
  "Any future prompt handler needs an explicit tenant-isolation test.");
assert.match(step07Matrix, /guessed-ID test|guess its ID/i,
  "Step 07 matrix must include a guessed order ID test.");
assert.match(step07Matrix, /WITH CHECK/i,
  "Step 07 matrix must test cross-tenant writes.");


// Mutation regression: a repository route moved outside the tenant transaction
// must be rejected by the same validator used for the real source tree.
const movedOutsideTenant = source.replace("forTenant(async (tx)", "Promise.resolve().then(async (tx)");
assert.notEqual(movedOutsideTenant, source, "Could not construct the forTenant mutation fixture.");
assert.throws(
  () => validate(movedOutsideTenant, matrix),
  /runs outside forTenant/,
  "Security regression check did not catch a route moved outside forTenant"
);


// Step 08 semantic tools must derive the tenant only from the verified context.
assert.match(semantic, /set_config\('app\.tenant_id', \$1, true\)/,
  "Semantic SQL must set transaction-local tenant context.");
assert.match(semantic, /\[tenant\.orgId\]/,
  "Semantic SQL tenant context must come from the verified TenantContext.");
assert.match(semantic, /WHERE p\.org_id = \$2/,
  "Policy retrieval must have an explicit tenant predicate.");
assert.match(semantic, /WHERE org_id=\$1/,
  "Product lexical retrieval must have an explicit tenant predicate.");
assert.match(semantic, /WHERE org_id=\$2/,
  "Product vector retrieval must have an explicit tenant predicate.");
assert.match(semantic, /if \(tenant\.role !== "admin"\)/,
  "Policy ingestion must reject non-admin members.");
assert.match(semantic, /add_policy_document[\s\S]*?withTenant/,
  "Policy ingestion must write inside the verified tenant transaction.");
assert.doesNotMatch(semantic, /orgId\s*:\s*z\./,
  "Semantic tool inputs must not accept a tenant identifier.");
assert.match(semanticMigration, /FORCE ROW LEVEL SECURITY/,
  "Semantic tables must force row-level security.");
assert.match(semanticMigration, /WITH CHECK \(org_id = current_setting/,
  "Semantic RLS must protect writes with WITH CHECK.");

console.log("PASS: 10 fixed queries, tenant joins, list/summary/write predicates, forTenant boundary, RLS WITH CHECK and fail-closed matrix guards.");
console.log("PASS: mutation regression rejected a route moved outside forTenant.");
