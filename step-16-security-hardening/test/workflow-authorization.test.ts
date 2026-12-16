import { describe, expect, it } from "vitest";
import { canPublishReport, recheckPublicationAuthorization } from "../src/workflow";

function membershipDb(roles: Map<string, string>): D1Database {
  return {
    prepare(sql: string) {
      if (!sql.includes("FROM member")) throw new Error("Unexpected query: " + sql);
      return {
        bind(userId: string, organizationId: string) {
          if (organizationId !== "org-test") throw new Error("Unexpected tenant scope");
          return {
            async first() {
              const role = roles.get(userId);
              return role ? { role } : null;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

describe("report publication authorization recheck", () => {
  it("refuses publication when the approver is demoted after the approval event", async () => {
    const roles = new Map([
      ["report-starter", "member"],
      ["manager", "admin"],
    ]);
    const db = membershipDb(roles);

    // The manager is an administrator when the approval event is accepted.
    const approvalEvent = { approverUserId: "manager", approvedAt: "2026-12-11T15:00:00.000Z" };
    expect(roles.get(approvalEvent.approverUserId)).toBe("admin");

    // Simulate the company demoting that manager while the Workflow is waiting
    // to proceed from its approval event to the publish step.
    roles.set(approvalEvent.approverUserId, "member");

    // This is the same fresh D1 lookup the Workflow runs immediately before publish.
    const authorization = await recheckPublicationAuthorization(
      db,
      "org-test",
      "report-starter",
      approvalEvent.approverUserId,
    );

    expect(authorization).toEqual({
      starterStillMember: true,
      approverStillAdmin: false,
    });
    expect(canPublishReport(authorization)).toBe(false);
  });

  it("refuses publication when the report starter has also lost membership", async () => {
    const roles = new Map([
      ["report-starter", "member"],
      ["manager", "owner"],
    ]);
    const db = membershipDb(roles);
    roles.delete("report-starter");

    const authorization = await recheckPublicationAuthorization(
      db,
      "org-test",
      "report-starter",
      "manager",
    );

    expect(authorization.starterStillMember).toBe(false);
    expect(authorization.approverStillAdmin).toBe(true);
    expect(canPublishReport(authorization)).toBe(false);
  });
});
