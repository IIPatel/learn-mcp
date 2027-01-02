import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "./cimd-transport";

type RuntimeEnv = typeof env & { BETTER_AUTH_SECRET: string };
const runtimeEnv = env as RuntimeEnv;
// The process.env fallback is used by the Better Auth CLI when it loads this
// config outside the Workers runtime. Production requests use the binding.
const baseURL = runtimeEnv.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL
  ?? "https://learn-mcp-step-17.yolkova.workers.dev";
const authSecret = runtimeEnv.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET;

if (!authSecret) {
  throw new Error("BETTER_AUTH_SECRET must be configured.");
}

/**
 * Step 04 identity foundation.
 * OAuth access tokens carry the company selected during authorization.
 * Current membership and role are re-read from D1 on every MCP request.
 */
export const auth = betterAuth({
  appName: "Learn MCP Step 17",
  baseURL,
  secret: authSecret,
  database: runtimeEnv.AUTH_DB,
  trustedOrigins: [baseURL, "https://claude.ai", "https://chatgpt.com", "https://www.chatgpt.com", "https://chat.openai.com"],
  onAPIError: {
    onError: (error, context) => {
      // OAuth token issuance failures otherwise surface to MCP clients only as a generic 500.
      // Keep diagnostics useful without logging request bodies, tokens, cookies or credentials.
      console.error(JSON.stringify({
        // Keep the error event identifier stable for production log filtering.
        event: "better_auth_api_error",
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage: error instanceof Error ? error.message.slice(0, 500) : "Unknown authentication error",
      }));
    },
  },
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
            .prepare("SELECT id FROM member WHERE userId = ? LIMIT 1")
            .bind(user.id)
            .first<{ id: string }>();

          if (existing) return;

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
          ]);
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          if (session.activeOrganizationId) return;

          const membership = await runtimeEnv.AUTH_DB
            .prepare(
              "SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC LIMIT 1",
            )
            .bind(session.userId)
            .first<{ organizationId: string }>();

          if (!membership) return;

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
