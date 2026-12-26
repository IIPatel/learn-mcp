import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import postgres from "postgres";
import { fetchClientMetadataResource } from "./cimd-transport";

type RuntimeEnv = typeof env & { BETTER_AUTH_SECRET: string };
const runtimeEnv = env as RuntimeEnv;
// The process.env fallback is used by the Better Auth CLI when it loads this
// config outside the Workers runtime. Production requests use the binding.
const baseURL = runtimeEnv.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL
  ?? "https://learn-mcp-step-18.yolkova.workers.dev";
const authSecret = runtimeEnv.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET;

if (!authSecret) {
  throw new Error("BETTER_AUTH_SECRET must be configured.");
}

/**
 * Seed both isolation-tier databases for each organization. The database-side
 * SECURITY DEFINER routine copies the demo fixture under the new org_id while
 * preserving the PostgreSQL RLS boundary for normal application queries.
 */
async function seedTenantDatabases(organizationId: string): Promise<void> {
  const connectionStrings = [
    runtimeEnv.HYPERDRIVE_SHARED.connectionString,
    runtimeEnv.HYPERDRIVE_ENTERPRISE.connectionString,
  ];
  for (const connectionString of new Set(connectionStrings)) {
    const db = postgres(connectionString, { max: 1, prepare: false, connect_timeout: 10 });
    try {
      await db`SELECT public.seed_tenant_demo(${organizationId})`;
    } finally {
      await db.end({ timeout: 5 });
    }
  }
}

async function ensureTenantSeeded(organizationId: string): Promise<void> {
  await runtimeEnv.AUTH_DB.prepare(
    "INSERT OR IGNORE INTO tenant_config (organizationId, tier, databaseBinding, updatedAt, seedStatus) VALUES (?, 'shared', 'HYPERDRIVE_SHARED', ?, 'pending')",
  ).bind(organizationId, Date.now()).run();

  const state = await runtimeEnv.AUTH_DB.prepare(
    "SELECT seedStatus FROM tenant_config WHERE organizationId = ? LIMIT 1",
  ).bind(organizationId).first<{ seedStatus: string }>();
  if (state?.seedStatus === "complete") return;

  // A failed first attempt remains pending and is retried on the user's next
  // session creation. The database routine itself is idempotent.
  try {
    await seedTenantDatabases(organizationId);
    await runtimeEnv.AUTH_DB.prepare(
      "UPDATE tenant_config SET seedStatus = 'complete', updatedAt = ? WHERE organizationId = ?",
    ).bind(Date.now(), organizationId).run();
  } catch (error) {
    console.error("tenant_seed_provisioning_failed", {
      organizationId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Step 04 identity foundation.
 * OAuth access tokens carry the company selected during authorization.
 * Current membership and role are re-read from D1 on every MCP request.
 */
export const auth = betterAuth({
  appName: "Learn MCP Step 18",
  baseURL,
  secret: authSecret,
  database: runtimeEnv.AUTH_DB,
  trustedOrigins: [baseURL, "https://claude.ai", "https://chatgpt.com", "https://www.chatgpt.com", "https://chat.openai.com"],
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  session: {
    storeSessionInDatabase: true,
  },
  disabledPaths: ["/token"],
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const existing = await runtimeEnv.AUTH_DB
            .prepare("SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC LIMIT 1")
            .bind(user.id)
            .first<{ organizationId: string }>();

          if (existing) {
            await ensureTenantSeeded(existing.organizationId);
            return;
          }

          const now = Date.now();
          const organizationId = crypto.randomUUID();
          const memberId = crypto.randomUUID();
          const slug = `personal-${user.id}`;
          const displayName = user.name?.trim() || user.email;

          await runtimeEnv.AUTH_DB.batch([
            runtimeEnv.AUTH_DB.prepare(
              "INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)",
            ).bind(organizationId, `${displayName}'s Personal Company`, slug, now),
            runtimeEnv.AUTH_DB.prepare(
              "INSERT INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)",
            ).bind(memberId, organizationId, user.id, "admin", now),
            runtimeEnv.AUTH_DB.prepare(
              "INSERT INTO tenant_config (organizationId, tier, databaseBinding, updatedAt, seedStatus) VALUES (?, 'shared', 'HYPERDRIVE_SHARED', ?, 'pending')",
            ).bind(organizationId, now),
          ]);
          await ensureTenantSeeded(organizationId);
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          if (session.activeOrganizationId) {
            const activeMembership = await runtimeEnv.AUTH_DB
              .prepare("SELECT organizationId FROM member WHERE userId = ? AND organizationId = ? LIMIT 1")
              .bind(session.userId, session.activeOrganizationId)
              .first<{ organizationId: string }>();
            if (activeMembership) await ensureTenantSeeded(activeMembership.organizationId);
            return;
          }

          const membership = await runtimeEnv.AUTH_DB
            .prepare(
              "SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC LIMIT 1",
            )
            .bind(session.userId)
            .first<{ organizationId: string }>();

          if (!membership) return;
          await ensureTenantSeeded(membership.organizationId);

          return {
            data: {
              ...session,
              activeOrganizationId: membership.organizationId,
            },
          };
        },
      },
    },
  },
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    organization(),
    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource: `${baseURL}/mcp`,
      scopes: ["openid", "profile", "email", "offline_access", "mcp:tools", "stockroom:read", "stockroom:write", "stockroom:admin", "stockroom:destructive"],
      postLogin: {
        page: "/select-organization",
        shouldRedirect: async ({ session, isContinuation }) => {
          const memberships = await runtimeEnv.AUTH_DB
            .prepare("SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC")
            .bind(session.userId)
            .all<{ organizationId: string }>();
          const organizationIds = (memberships.results ?? []).map((item: { organizationId: string }) => item.organizationId);
          const activeIsValid = typeof session.activeOrganizationId === "string"
            && organizationIds.includes(session.activeOrganizationId);

          // Ask on first authorization when the user has a choice, and always
          // recover if the session's previously active company is no longer valid.
          return !activeIsValid || (!isContinuation && organizationIds.length > 1);
        },
        consentReferenceId: async ({ session }) => {
          const organizationId = session.activeOrganizationId;
          if (typeof organizationId !== "string" || !organizationId) return undefined;

          // The consent reference is a browser/session choice, not proof of
          // membership. Verify it before Better Auth binds it into the token.
          const membership = await runtimeEnv.AUTH_DB
            .prepare("SELECT id FROM member WHERE userId = ? AND organizationId = ? LIMIT 1")
            .bind(session.userId, organizationId)
            .first<{ id: string }>();
          if (!membership) {
            throw new Error("The selected company is not an active membership for this user.");
          }
          return organizationId;
        },
      },
      allowDynamicClientRegistration: true,
      customAccessTokenClaims: ({ referenceId }) => {
        if (typeof referenceId !== "string" || !referenceId) {
          throw new Error("A company must be selected before issuing an MCP access token.");
        }
        return {
          [`${baseURL}/claims/organization_id`]: referenceId,
        };
      },
    }),
    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
    }),
  ],
});
