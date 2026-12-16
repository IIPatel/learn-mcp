import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
const files = [];
async function walk(dir) {
  for (const entry of await readdir(dir)) {
    const path = join(dir, entry);
    const info = await stat(path);
    if (info.isDirectory()) await walk(path);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(path)) files.push(path);
  }
}
for (const root of ["src", "ui"]) await walk(root);
const privateKey = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
const literalSecret = /(?:api[_-]?key|client[_-]?secret|password|private[_-]?key)\s*[:=]\s*["'][^"']{20,}["']/i;
for (const file of files) {
  const content = await readFile(file, "utf8");
  if (privateKey.test(content) || literalSecret.test(content)) throw new Error("Potential hard-coded secret in " + file);
  if (file.startsWith("ui/") && content.includes("dangerouslySetInnerHTML")) throw new Error("Raw HTML insertion in widget UI: " + file);
}
const index = await readFile("src/index.ts", "utf8");
for (const required of ['requireMcpAuth', 'issuer: AUTH_ISSUER', 'resource,', 'requiredScopes: ["mcp:tools"]', "scopeChallenge: scopeChallengeForTool(name)", "markUntrustedToolResult", "ALLOWED_ORIGINS"]) {
  if (!index.includes(required)) throw new Error("Missing security boundary: " + required);
}
const bearerParser = 'replace(/^Bearer\\s+/i';
const doubleEscapedBearerParser = 'replace(/^Bearer\\\\s+/i';
if (!index.includes(bearerParser) || index.includes(doubleEscapedBearerParser)) {
  throw new Error("MCP bearer token parser must strip the Bearer scheme using a whitespace matcher.");
}
const auth = await readFile("src/auth.ts", "utf8");
for (const scope of ["stockroom:read", "stockroom:write", "stockroom:admin", "stockroom:destructive"]) {
  if (!auth.includes(scope)) throw new Error("OAuth issuer does not publish " + scope);
}
const userState = await readFile("src/user-state.ts", "utf8");
const auditSource = await readFile("src/audit.ts", "utf8");
for (const control of ["consumed_confirmation", "consumeConfirmationNonce"]) {
  if (!userState.includes(control)) throw new Error("Missing durable security control: " + control);
}
if (!auditSource.includes("security_audit") || !auditSource.includes("90 * 24 * 60 * 60 * 1000")) throw new Error("Missing company-scoped 90-day security audit log.");
console.log("Security hygiene checks passed across " + files.length + " source files.");
