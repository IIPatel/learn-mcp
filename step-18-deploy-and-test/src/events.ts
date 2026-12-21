import { tracing } from "cloudflare:workers";
import { withTenantTransaction } from "./tenant";
import postgres from "postgres";

export const EVENT_NAMES = ["order.created", "sales.threshold_reached"] as const;
export type BusinessEventName = typeof EVENT_NAMES[number];

export type BusinessEvent = {
  orgId: string;
  userId: string;
  requestId: string;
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

export async function insertOutboxEvent(
  tx: postgres.TransactionSql,
  tenant: { orgId: string; userId: string; requestId: string },
  name: BusinessEventName,
  data: Record<string, string | number>,
): Promise<string> {
  const eventId = "evt_" + crypto.randomUUID().replace(/-/g, "");
  await tx`INSERT INTO event_outbox (org_id,actor_user_id,request_id,event_id,event_name,occurred_at,payload)
    VALUES (${tenant.orgId},${tenant.userId},${tenant.requestId},${eventId},${name},clock_timestamp(),${tx.json(data)})`;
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
      host.endsWith(".internal") || host.endsWith(".test") || host.endsWith(".invalid") ||
      /^[0-9.]+$/.test(host) || host.includes(":")) {
    throw new Error("Webhook URL must use a publicly routable DNS hostname, not a local or IP-literal address.");
  }
  url.hash = "";
  return url;
}

export async function standardWebhookSignature(secret: string, eventId: string, timestamp: string, body: string): Promise<string> {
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

/** Relay committed outbox rows. A send/update crash can redeliver; consumers deduplicate by eventId. */
export async function publishTenantOutbox(
  connectionString: string,
  orgId: string,
  queue: { send(message: BusinessEvent): Promise<void> },
  maxEvents = 50,
): Promise<number> {
  const db = postgres(connectionString, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    return await withTenantTransaction(db, orgId, async (tx) => {
      const rows = await tx`SELECT org_id,actor_user_id,request_id,event_id,event_name,occurred_at,payload
        FROM event_outbox WHERE published_at IS NULL ORDER BY created_at,event_id
        LIMIT ${Math.min(Math.max(maxEvents,1),100)} FOR UPDATE SKIP LOCKED`;
      for (const row of rows as Array<Record<string, unknown>>) {
        const event: BusinessEvent = {
          orgId: String(row.org_id), userId: String(row.actor_user_id), requestId: String(row.request_id),
          eventId: String(row.event_id), name: row.event_name as BusinessEventName,
          timestamp: new Date(String(row.occurred_at)).toISOString(),
          data: row.payload as Record<string, string | number>,
        };
        await tracing.enterSpan("queue.publish_business_event", async span => { span.setAttribute("messaging.destination.name","learn-mcp-step-17-business-events"); span.setAttribute("tenant.organization_id",orgId); await queue.send(event); });
        await tx`UPDATE event_outbox SET published_at=now() WHERE org_id=${orgId} AND event_id=${event.eventId}`;
      }
      return rows.length;
    }) as number;
  } finally { await db.end({ timeout: 2 }); }
}

export type EventCursor = { timestamp: number; eventId: string };

export function encodeEventCursor(cursor: EventCursor): string {
  return btoa("v1:" + cursor.timestamp + "|" + cursor.eventId);
}

export function decodeEventCursor(value: string): EventCursor {
  const decoded = atob(value);
  if (!decoded.startsWith("v1:")) throw new Error("Invalid event cursor.");
  const parts = decoded.slice(3).split("|");
  const timestamp = Number(parts[0]);
  const eventId = parts[1] ?? "";
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || parts.length !== 2) throw new Error("Invalid event cursor.");
  return { timestamp, eventId };
}

/**
 * Read committed outbox rows and a safe cursor watermark. The advisory lock is
 * shared with create_order; clock_timestamp() is evaluated after the lock is
 * acquired, so later order transactions cannot commit an event behind the
 * returned watermark. Polling backfills the DO before advancing its cursor,
 * so Queue delivery latency cannot cause skipped events.
 */
export async function readTenantEvents(
  connectionString: string,
  orgId: string,
  after: EventCursor | null,
  limit = 1000,
): Promise<{ events: BusinessEvent[]; watermark: number; complete: boolean }> {
  const db = postgres(connectionString, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    return await withTenantTransaction(db, orgId, async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${orgId}), 0)`;
      const rows = after
        ? await tx`SELECT org_id,actor_user_id,request_id,event_id,event_name,occurred_at,payload
            FROM event_outbox
            WHERE (occurred_at,event_id) > (${new Date(after.timestamp)}::timestamptz,${after.eventId})
            ORDER BY occurred_at,event_id
            LIMIT ${Math.min(Math.max(limit,1),1000)}`
        : [];
      const watermarkRows = await tx`SELECT clock_timestamp() AS watermark`;
      const watermark = new Date((watermarkRows[0] as {watermark:Date}).watermark).getTime();
      const events = (rows as Array<Record<string,unknown>>).map(row => ({
        orgId: String(row.org_id),
        userId: String(row.actor_user_id),
        requestId: String(row.request_id),
        eventId: String(row.event_id),
        name: row.event_name as BusinessEventName,
        timestamp: new Date(row.occurred_at as Date).toISOString(),
        data: row.payload as Record<string,string|number>,
      }));
      return { events, watermark, complete: rows.length < Math.min(Math.max(limit,1),1000) };
    }) as { events: BusinessEvent[]; watermark: number; complete: boolean };
  } finally {
    await db.end({ timeout: 2 });
  }
}
