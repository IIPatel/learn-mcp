import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const path = ".dev.vars";
const created = !existsSync(path);
if (created) {
  await writeFile(path, [
    "BETTER_AUTH_SECRET=step09-vitest-only-secret-not-for-deployment-4f2c8b",
    "MIGRATION_SECRET=step09-vitest-only-migration-secret-8a1d6e",
    "BETTER_AUTH_URL=https://learn-mcp-step-09.ipatel-me.workers.dev",
    "",
  ].join("\n"));
}
try {
  const result = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["test"], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  if (created) await rm(path, { force: true });
}
