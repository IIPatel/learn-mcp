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
