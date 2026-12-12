import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canAccessTask, clientSupportsTasks, createTaskHandle, readConfirmation, reportConfirmationRequest, taskGetResult, taskStatusFromWorkflow, canResumeTask, terminateTaskWorkflow, type StoredTask } from "../src/tasks";

const identity={userId:"user-a",organizationId:"org-a",role:"member"};
const task:StoredTask={orgId:"org-a",taskId:"task-a",userId:"user-a",status:"input_required",statusMessage:"Confirm report",inputRequests:reportConfirmationRequest("2024-01-01","2026-01-01"),result:null,error:null,createdAt:"2026-12-11T00:00:00.000Z",updatedAt:"2026-12-11T00:01:00.000Z"};

describe("MCP Tasks extension",()=>{
 it("requires the per-request extension capability",()=>{
  expect(clientSupportsTasks({"io.modelcontextprotocol/clientCapabilities":{extensions:{"io.modelcontextprotocol/tasks":{}}}})).toBe(true);
  expect(clientSupportsTasks({})).toBe(false);
 });
 it("returns a durable task handle shape",()=>{
  expect(createTaskHandle("task-a").resultType).toBe("task");
 });
 it("keeps task access bound to both company and starter",()=>{
  expect(canAccessTask(task,identity)).toBe(true);
  expect(canAccessTask(task,{...identity,userId:"user-b"})).toBe(false);
  expect(canAccessTask(task,{...identity,organizationId:"org-b"})).toBe(false);
  expect(canAccessTask(null,identity)).toBe(false);
 });
 it("maps Workflow lifecycle statuses",()=>{
  expect(taskStatusFromWorkflow("waiting")).toBe("working");
  expect(taskStatusFromWorkflow("complete")).toBe("completed");
  expect(taskStatusFromWorkflow("terminated")).toBe("cancelled");
  expect(taskStatusFromWorkflow("errored")).toBe("failed");
 });
 it("surfaces a mid-flight elicitation request",()=>{
  const result=taskGetResult(task);
  expect(result.status).toBe("input_required");
  expect(result.inputRequests).toHaveProperty("confirm_report");
 });
 it("cancels rather than resuming when membership was removed while waiting",()=>{
  expect(canResumeTask(false,true)).toBe(false);
  expect(canResumeTask(true,false)).toBe(false);
  expect(canResumeTask(true,true)).toBe(true);
 });
 it("terminates the underlying Workflow when cancellation is requested",async()=>{
  let terminated=false;
  const workflow={get:async(id:string)=>({terminate:async()=>{expect(id).toBe("task-a");terminated=true;}})};
  await terminateTaskWorkflow(workflow,"task-a");
  expect(terminated).toBe(true);
 });
 it("accepts only an explicit confirmation response",()=>{
  expect(readConfirmation({confirm_report:{action:"accept",content:{confirmed:true}}})).toBe(true);
  expect(readConfirmation({confirm_report:{action:"accept",content:{confirmed:false}}})).toBe(false);
  expect(readConfirmation({confirm_report:{action:"decline"}})).toBe(false);
  expect(readConfirmation({})).toBe(null);
 });
});

describe("Step 14 task security wiring", () => {
  const indexSource = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  const workflowSource = readFileSync(new URL("../src/workflow.ts", import.meta.url), "utf8");

  it("rejects another company's task before either tasks/get or tasks/cancel can act on it", () => {
    const start = indexSource.indexOf("async function handleTaskProtocolRequest(");
    const end = indexSource.indexOf("async function handleRevokedTaskRequest(", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const handler = indexSource.slice(start, end);

    const ownershipGuard = handler.indexOf(
      'if (!task || !workflow || !canAccessTask(task, identity)) return rpcError(id, -32001, "Task not found.");',
    );
    const getBranch = handler.indexOf('if (rpc.method === "tasks/get")');
    const cancelBranch = handler.indexOf('if (rpc.method === "tasks/cancel")');

    expect(ownershipGuard).toBeGreaterThanOrEqual(0);
    expect(getBranch).toBeGreaterThan(ownershipGuard);
    expect(cancelBranch).toBeGreaterThan(ownershipGuard);
    expect(handler.slice(cancelBranch)).toContain("terminateTaskWorkflow(workflow, taskId)");
    expect(handler.slice(cancelBranch)).toContain('tasks.setStatus(taskId, "cancelled"');
  });

  it("cancels a waiting task when its starter loses membership before confirmation resumes it", () => {
    const waitForInput = workflowSource.indexOf('"wait-for-report-confirmation"');
    const membershipRecheck = workflowSource.indexOf('"recheck-task-starter-after-confirmation"', waitForInput);
    const resumeGuard = workflowSource.indexOf("canResumeTask(", membershipRecheck);
    const cancelStep = workflowSource.indexOf('"cancel-task-after-membership-removal"', resumeGuard);
    const cancelledStatus = workflowSource.indexOf("status='cancelled'", cancelStep);
    const refusal = workflowSource.indexOf("Task cancelled because the starter is no longer a member", cancelStep);
    const confirmationHandling = workflowSource.indexOf("if (!confirmation.payload.confirmed)", membershipRecheck);

    expect(waitForInput).toBeGreaterThanOrEqual(0);
    expect(membershipRecheck).toBeGreaterThan(waitForInput);
    expect(resumeGuard).toBeGreaterThan(membershipRecheck);
    expect(cancelStep).toBeGreaterThan(resumeGuard);
    expect(cancelledStatus).toBeGreaterThan(cancelStep);
    expect(refusal).toBeGreaterThan(cancelledStatus);
    expect(confirmationHandling).toBeGreaterThan(refusal);
    expect(workflowSource.slice(membershipRecheck, resumeGuard)).toContain(
      '.bind(tenant.userId, tenant.orgId)',
    );
  });
});
