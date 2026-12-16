import { DurableObject } from "cloudflare:workers";

export type SecurityAuditEntry = {
  orgId: string;
  userId: string;
  toolName: string;
  outcome: "success" | "error" | "confirmation_required" | "confirmation_declined";
  occurredAt: number;
};

export class TenantAudit extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS security_audit (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          org_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          tool_name TEXT NOT NULL,
          outcome TEXT NOT NULL,
          occurred_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS security_audit_recent ON security_audit(org_id, occurred_at DESC);
      `);
    });
  }

  async record(orgId: string, userId: string, toolName: string, outcome: string, now = Date.now()): Promise<void> {
    if (!orgId || !userId || !/^[a-z][a-z0-9_]{0,63}$/.test(toolName)) throw new Error("Invalid security audit event.");
    const safeOutcome = outcome === "success" ? "success" :
      outcome === "confirmation_required" ? "confirmation_required" :
      outcome === "confirmation_declined" ? "confirmation_declined" : "error";
    this.ctx.storage.sql.exec(
      "INSERT INTO security_audit(org_id,user_id,tool_name,outcome,occurred_at) VALUES(?,?,?,?,?)",
      orgId, userId, toolName, safeOutcome, now,
    );
    this.ctx.storage.sql.exec("DELETE FROM security_audit WHERE org_id = ? AND occurred_at < ?", orgId, now - 90 * 24 * 60 * 60 * 1000);
  }

  async list(orgId: string, limit = 50): Promise<SecurityAuditEntry[]> {
    if (!orgId) throw new Error("Organization is required.");
    const safe = Math.min(Math.max(Math.trunc(limit), 1), 100);
    return this.ctx.storage.sql.exec<{
      org_id: string; user_id: string; tool_name: string; outcome: SecurityAuditEntry["outcome"]; occurred_at: number;
    }>(
      "SELECT org_id,user_id,tool_name,outcome,occurred_at FROM security_audit WHERE org_id = ? ORDER BY occurred_at DESC LIMIT ?",
      orgId, safe,
    ).toArray().map((row) => ({
      orgId: row.org_id, userId: row.user_id, toolName: row.tool_name,
      outcome: row.outcome, occurredAt: row.occurred_at,
    }));
  }
}
