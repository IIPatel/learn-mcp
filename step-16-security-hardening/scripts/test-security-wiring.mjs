import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const indexSource = readFileSync("src/index.ts", "utf8");
const workflowSource = readFileSync("src/workflow.ts", "utf8");

// The handler must enforce ownership before either task retrieval or cancellation.
const handlerStart = indexSource.indexOf("async function handleTaskProtocolRequest(");
const handlerEnd = indexSource.indexOf("async function handleRevokedTaskRequest(", handlerStart);
assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, "task protocol handler boundaries must exist");
const handler = indexSource.slice(handlerStart, handlerEnd);
const ownershipGuard = handler.indexOf('if (!task || !workflow || !canAccessTask(task, identity)) return rpcError(id, -32001, "Task not found.");');
const getBranch = handler.indexOf('if (rpc.method === "tasks/get")');
const cancelBranch = handler.indexOf('if (rpc.method === "tasks/cancel")');
assert.ok(ownershipGuard >= 0, "task ownership guard must exist");
assert.ok(getBranch > ownershipGuard, "tasks/get must be behind the ownership guard");
assert.ok(cancelBranch > ownershipGuard, "tasks/cancel must be behind the ownership guard");
assert.ok(handler.slice(cancelBranch).includes("terminateTaskWorkflow(workflow, taskId)"), "cancellation must terminate the Workflow");
assert.ok(handler.slice(cancelBranch).includes('tasks.setStatus(taskId, "cancelled"'), "cancellation must persist the cancelled status");

// The Workflow must revalidate starter membership after the wait and cancel before
// processing the confirmation if membership or confirmation identity is invalid.
const waitForInput = workflowSource.indexOf('"wait-for-report-confirmation"');
const membershipRecheck = workflowSource.indexOf('"recheck-task-starter-after-confirmation"', waitForInput);
const resumeGuard = workflowSource.indexOf("canResumeTask(", membershipRecheck);
const cancelStep = workflowSource.indexOf('"cancel-task-after-membership-removal"', resumeGuard);
const cancelledStatus = workflowSource.indexOf("status='cancelled'", cancelStep);
const refusal = workflowSource.indexOf("Task cancelled because the starter is no longer a member", cancelStep);
const confirmationHandling = workflowSource.indexOf("if (!confirmation.payload.confirmed)", membershipRecheck);
assert.ok(waitForInput >= 0, "confirmation wait must exist");
assert.ok(membershipRecheck > waitForInput, "membership must be rechecked after the wait");
assert.ok(resumeGuard > membershipRecheck, "resume guard must follow membership recheck");
assert.ok(cancelStep > resumeGuard, "membership failure must enter cancellation step");
assert.ok(cancelledStatus > cancelStep, "task must be marked cancelled");
assert.ok(refusal > cancelledStatus, "Workflow must refuse to resume");
assert.ok(confirmationHandling > refusal, "confirmation processing must happen only after authorization recheck");
assert.ok(workflowSource.slice(membershipRecheck, resumeGuard).includes(".bind(tenant.userId, tenant.orgId)"), "membership query must bind the original starter and company");

console.log("Step 14 security wiring: 2 regression tests passed.");

const securitySource = readFileSync("src/security.ts", "utf8");
const userStateSource = readFileSync("src/user-state.ts", "utf8");
const auditSource = readFileSync("src/audit.ts", "utf8");
assert.ok(indexSource.includes("requestState: { verify: confirmationCodec.verify }"), "requestState must be verified before tool handlers");
assert.ok(indexSource.includes("scopeChallenge: scopeChallengeForTool(name)"), "all tools must receive per-tool scope challenges");
assert.ok(indexSource.includes("confirmationCodec.mint"), "destructive actions must mint sealed confirmations");
assert.ok(indexSource.includes("confirmationCodec.verify"), "fallback confirmations must be verified");
assert.ok(indexSource.includes("confirmationMatches(state"), "confirmation must validate the signed state against exact arguments");
assert.ok(securitySource.includes("state.argsHash"), "the signed confirmation payload must include the canonical argument digest");
assert.ok(userStateSource.includes("consumeConfirmationNonce"), "confirmation nonce must be consumed once");
assert.ok(auditSource.includes("security_audit"), "company security audit storage must exist");
assert.ok(indexSource.includes("exports.TenantAudit"), "all users in a company must share the same audit namespace");
assert.ok(securitySource.includes("createRequestStateCodec"), "use the MCP SDK HMAC request-state codec");

assert.ok(indexSource.includes('cacheScope: "private"'), "server discovery must never be shared-cacheable");
assert.ok(indexSource.includes('"cache-control": "no-store"'), "sensitive operational endpoints must be non-cacheable");
assert.ok(indexSource.includes("ALLOWED_ORIGINS"), "browser Origin allowlist must be enforced");
