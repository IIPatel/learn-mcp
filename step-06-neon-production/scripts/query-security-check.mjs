import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/sales.ts", import.meta.url), "utf8");
const matrix = readFileSync(new URL("../test/rls-matrix.sql", import.meta.url), "utf8");

const questionsBlock = source.match(/const questionSql:[\\s\\S]*?= \\{([\\s\\S]*?)\\n\\};/);
assert.ok(questionsBlock, "Could not locate the fixed business-question SQL allowlist.");
const questions = [...questionsBlock[1].matchAll(/^\\s{2}([a-z_]+):\\s*"([^"]+)"/gm)];
assert.equal(questions.length, 10, "Expected ten fixed business-question queries.");
for (const [name, sql] of questions) {
  assert.match(sql, /org_id=\\$1/, `${name} is missing its tenant WHERE predicate`);
  assert.match(sql, /\\$2/, `${name} lost its optional date parameter`);
  assert.doesNotMatch(sql, /;|--|\\/\\*/, `${name} contains SQL statement/comment injection syntax`);
  if (/\\bJOIN\\b/i.test(sql)) {
    assert.match(sql, /USING\\s*\\(org_id\\s*,/i, `${name} must join on tenant-aware composite keys`);
  }
}

function methodBody(name) {
  const start = source.indexOf(`async ${name}(`);
  assert.notEqual(start, -1, `Missing repository method ${name}`);
  const next = source.indexOf("\\n    async ", start + 1);
  return source.slice(start, next === -1 ? source.length : next);
}

const methods = ["describe", "answer", "listOrders", "getSummary", "createOrder"];
for (const name of methods) {
  assert.match(methodBody(name), /forTenant\\(async \\(tx\\)/, `${name} runs outside forTenant`);
}

const listOrders = methodBody("listOrders");
assert.match(listOrders, /o\\.org_id=\\$\\{identity\\.organizationId\\}/, "listOrders lost its tenant WHERE predicate");
assert.match(listOrders, /pi\\.org_id=o\\.org_id/, "product filter lost its tenant-aware correlation");

const summary = methodBody("getSummary");
assert.equal((summary.match(/org_id=\\$\\{identity\\.organizationId\\}/g) ?? []).length, 3,
  "Each summary branch must have its own tenant predicate");

const createOrder = methodBody("createOrder");
assert.match(createOrder, /customers WHERE org_id=\\$\\{identity\\.organizationId\\}/, "customer lookup lost tenant scope");
assert.match(createOrder, /products WHERE org_id=\\$\\{identity\\.organizationId\\}/, "product lookup lost tenant scope");
assert.match(createOrder, /VALUES \\(\\$\\{identity\\.organizationId\\},/, "order writes lost verified tenant ownership");

assert.match(source, /set_config\\('app\\.tenant_id', \\?\\$\\{identity\\.organizationId\\}, true\\)/,
  "Tenant context must be transaction-local and sourced from the verified identity");
assert.match(matrix, /policy_record\\.with_check IS NULL/, "RLS matrix cannot detect a missing WITH CHECK");
assert.match(matrix, /test_tenants text\\[\\] := ARRAY\\[/, "RLS matrix must exercise explicit seeded tenant identities");
assert.match(matrix, /PERFORM set_config\\('app\\.tenant_id','',true\\)/, "RLS matrix must test fail-closed empty tenant context");

console.log("PASS: 10 fixed queries, tenant joins, list/summary/write predicates, forTenant boundary, RLS WITH CHECK and fail-closed matrix guards.");
