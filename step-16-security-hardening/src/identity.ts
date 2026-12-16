export interface VerifiedTenantIdentity {
  userId: string;
  organizationId: string;
  role: string;
}

/**
 * Resolve tenant context exclusively from verified OAuth token claims and a
 * fresh D1 membership lookup. Never accept user/company identifiers from tool
 * arguments or stale role claims.
 */
export async function resolveTenantIdentity(
  db: D1Database,
  claims: Record<string, unknown>,
  organizationClaim: string,
): Promise<VerifiedTenantIdentity | null> {
  const userId = typeof claims.sub === "string" ? claims.sub : "";
  const organizationId = typeof claims[organizationClaim] === "string"
    ? claims[organizationClaim] as string
    : "";
  if (!userId || !organizationId) return null;

  const membership = await db.prepare(
    "SELECT role FROM member WHERE userId = ? AND organizationId = ? LIMIT 1",
  ).bind(userId, organizationId).first<{ role: string }>();

  if (!membership) return null;
  return { userId, organizationId, role: membership.role };
}

export function canListCompanyMembers(role: string): boolean {
  return role === "admin";
}
