import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";

const baseURL = env.BETTER_AUTH_URL;

if (!baseURL || !env.BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_URL and BETTER_AUTH_SECRET must be configured.");
}

/**
 * Step 04 identity foundation.
 *
 * The OAuth access token carries the organization selected during the
 * authorization flow. The user's current membership and role are deliberately
 * re-read from D1 by the MCP request handler on every call.
 */
export const auth = betterAuth({
  appName: "Learn MCP Step 04",
  baseURL,
  secret: env.BETTER_AUTH_SECRET,
  database: env.AUTH_DB,
  trustedOrigins: [baseURL],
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
          const existing = await env.AUTH_DB
            .prepare("SELECT id FROM member WHERE userId = ? LIMIT 1")
            .bind(user.id)
            .first<{ id: string }>();

          if (existing) return;

          const now = Date.now();
          const organizationId = crypto.randomUUID();
          const memberId = crypto.randomUUID();
          const slug = `personal-${user.id}`;
          const displayName = user.name?.trim() || user.email;

          await env.AUTH_DB.batch([
            env.AUTH_DB.prepare(
              "INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)",
            ).bind(organizationId, `${displayName}'s Personal Company`, slug, now),
            env.AUTH_DB.prepare(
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

          const membership = await env.AUTH_DB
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
      scopes: ["openid", "profile", "email", "offline_access", "mcp:tools"],
      postLogin: {
        page: "/select-organization",
        shouldRedirect: async ({ session }) => !session.activeOrganizationId,
        consentReferenceId: ({ session }) => session.activeOrganizationId ?? undefined,
      },
      customAccessTokenClaims: ({ referenceId }) => {
        if (!referenceId) {
          throw new Error("A company must be selected before issuing an MCP access token.");
        }
        return {
          [`${baseURL}/claims/organization_id`]: referenceId,
        };
      },
    }),
  ],
});
