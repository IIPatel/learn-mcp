import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const path = ".dev.vars";
const created = !existsSync(path);
if (created) {
  await writeFile(path, [
    "BETTER_AUTH_SECRET=step16-vitest-only-secret-not-for-deployment-4f2c8b",
    "MIGRATION_SECRET=step16-vitest-only-migration-secret-8a1d6e",
    "CONFIRMATION_HMAC_KEY=step16-test-confirmation-hmac-key-with-32-bytes-minimum",
    "BETTER_AUTH_URL=https://learn-mcp-step-16.yolkova.workers.dev",
    "",
  ].join("\n"));
}
try {
  const result = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["test"], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status === 0) {
    const security = spawnSync(process.execPath, ["scripts/test-security-wiring.mjs"], { stdio: "inherit" });
    if (security.error) throw security.error;
    process.exitCode = security.status ?? 1;
  } else {
    process.exitCode = result.status ?? 1;
  }
} finally {
  if (created) await rm(path, { force: true });
}
