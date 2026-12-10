import { readFile } from "node:fs/promises";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !apiToken) throw new Error("Cloudflare deployment credentials are missing.");

const workerName = "learn-mcp-step-11";
const bindings = [
  { type: "plain_text", name: "BETTER_AUTH_URL", text: "https://learn-mcp-step-11.ipatel-me.workers.dev" },
  { type: "d1", name: "AUTH_DB", database_id: "39b1d827-05cb-469a-a5f1-2297b8189636" },
  { type: "kv_namespace", name: "COMPANY_SETTINGS", namespace_id: "69d4fc2b092c4bb9b8a652ad54d1233b" },
  { type: "hyperdrive", name: "HYPERDRIVE_SHARED", id: "9c195db1eb1b4c97a27d16cc48c07603" },
  { type: "hyperdrive", name: "HYPERDRIVE_ENTERPRISE", id: "c2c0d9870bbc42ab97cb8b98afd0ef19" },
  { type: "durable_object_namespace", name: "USER_STATE", class_name: "UserState" },
  { type: "ai", name: "AI" },
];

const metadata = {
  main_module: "index.js",
  compatibility_date: "2026-12-04",
  bindings,
  migrations: { new_tag: "v1", new_sqlite_classes: ["UserState"] },
  keep_bindings: ["secret_text"],
  usage_model: "standard",
  annotations: { "workers/message": "Step 11 — per-user Durable Objects, persistent order drafts, rate limiting and TTL cleanup" },
};

const source = await readFile("dist/index.js");
const form = new FormData();
form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
form.append("index.js", new Blob([source], { type: "application/javascript+module" }), "index.js");

const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${workerName}`, {
  method: "PUT",
  headers: { Authorization: `Bearer ${apiToken}` },
  body: form,
});
const body = await response.json();
if (!response.ok || !body.success) {
  throw new Error(`Cloudflare Worker upload failed (${response.status}): ${JSON.stringify(body.errors || body)}`);
}
console.log(JSON.stringify({ deployed: true, worker: body.result?.id, deploymentId: body.result?.deployment_id, version: body.result?.tag, size: body.result?.size }));
