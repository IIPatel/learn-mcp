import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { applyAuthMigrations } from "../src/migrate";

beforeAll(async () => {
  await applyAuthMigrations();
}, 30_000);
import { canListCompanyMembers, resolveTenantIdentity } from "../src/identity";

describe("verified tenant identity and role checks", () => {
  it("derives user and company only from token claims, then re-reads membership role", async () => {
    const userId = crypto.randomUUID();
    const organizationId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    const claim = "https://learn-mcp-step-04.ipatel-me.workers.dev/claims/organization_id";
    const now = Date.now();

    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare(
        'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(userId, "Step 04 Test User", userId + "@example.test", 1, now, now),
      env.AUTH_DB.prepare(
        "INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)",
      ).bind(organizationId, "Step 04 Test Company", "test-" + organizationId, now),
      env.AUTH_DB.prepare(
        "INSERT INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)",
      ).bind(memberId, organizationId, userId, "admin", now),
    ]);

    try {
      const tokenClaims = {
        sub: userId,
        [claim]: organizationId,
        userId: "attacker-controlled-user",
        organizationId: "attacker-controlled-company",
      };
      const identity = await resolveTenantIdentity(env.AUTH_DB, tokenClaims, claim);
      expect(identity).toEqual({ userId, organizationId, role: "admin" });
      expect(canListCompanyMembers(identity!.role)).toBe(true);

      await env.AUTH_DB.prepare(
        "UPDATE member SET role = ? WHERE id = ?",
      ).bind("member", memberId).run();

      const refreshed = await resolveTenantIdentity(env.AUTH_DB, tokenClaims, claim);
      expect(refreshed?.role).toBe("member");
      expect(canListCompanyMembers(refreshed!.role)).toBe(false);

      const spoofedSubject = await resolveTenantIdentity(
        env.AUTH_DB,
        { sub: "attacker-controlled-user", [claim]: organizationId },
        claim,
      );
      expect(spoofedSubject).toBeNull();
    } finally {
      await env.AUTH_DB.prepare("DELETE FROM member WHERE id = ?").bind(memberId).run();
      await env.AUTH_DB.prepare("DELETE FROM organization WHERE id = ?").bind(organizationId).run();
      await env.AUTH_DB.prepare('DELETE FROM "user" WHERE id = ?').bind(userId).run();
    }
  });

  it("fails closed when the verified token lacks a company claim", async () => {
    const identity = await resolveTenantIdentity(env.AUTH_DB, { sub: crypto.randomUUID() }, "org_id");
    expect(identity).toBeNull();
  });
});
