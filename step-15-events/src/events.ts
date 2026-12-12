import type postgres from "postgres";

export const EVENT_NAMES = ["order.created", "sales.threshold_reached"] as const;
export type BusinessEventName = typeof EVENT_NAMES[number];

export type BusinessEvent = {
  orgId: string;
  eventId: string;
  name: BusinessEventName;
  timestamp: string;
  data: Record<string, string | number>;
};

export type EventSubscription = {
  orgId: string;
  userId: string;
  name: BusinessEventName;
  arguments: Record<string, unknown>;
};

/** Call inside the same PostgreSQL transaction as the domain write. */
export async function insertOutboxEvent(
  tx: postgres.TransactionSql,
  orgId: string,
  name: BusinessEventName,
  data: Record<string, string | number>,
): Promise<string> {
  const eventId = "evt_" + crypto.randomUUID().replace(/-/g, "");
  await tx`INSERT INTO event_outbox (org_id,event_id,event_name,occurred_at,payload)
    VALUES (${orgId},${eventId},${name},now(),${JSON.stringify(data)}::jsonb)`;
  return eventId;
}

export function canDeliverEvent(event: BusinessEvent, subscription: EventSubscription): boolean {
  if (!event.orgId || event.orgId !== subscription.orgId) return false;
  if (event.name !== subscription.name) return false;
  const filters = subscription.arguments;
  if (typeof filters.orderId === "string" && event.data.orderId !== filters.orderId) return false;
  if (typeof filters.month === "string" && event.data.month !== filters.month) return false;
  return true;
}

/** Event IDs are stable across queue retries; consumers must persist this decision. */
export function isDuplicateEvent(eventId: string, processed: ReadonlySet<string>): boolean {
  return processed.has(eventId);
}

export function validateWebhookTarget(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Webhook URL must be a valid HTTPS URL."); }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Webhook URL must use HTTPS on the default port and must not contain credentials.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") || host.endsWith(".invalid")) {
    throw new Error("Webhook URL must use a publicly routable hostname.");
  }
  // Reject IP literals rather than risk private, loopback, link-local or mapped addresses.
  if (/^[0-9.]+$/.test(host) || host.includes(":")) {
    throw new Error("Webhook URL must use a public DNS hostname, not an IP literal.");
  }
  url.hash = "";
  return url;
}

export async function standardWebhookSignature(
  secret: string, eventId: string, timestamp: string, body: string,
): Promise<string> {
  if (!/^whsec_[A-Za-z0-9+/]+=*$/.test(secret)) throw new Error("Invalid Standard Webhooks secret.");
  const raw = atob(secret.slice(6));
  if (raw.length < 24 || raw.length > 64) throw new Error("Webhook secret must decode to 24–64 bytes.");
  const keyBytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new TextEncoder().encode(`${eventId}.${timestamp}.${body}`);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
  let binary = "";
  for (const byte of signature) binary += String.fromCharCode(byte);
  return "v1," + btoa(binary);
}
