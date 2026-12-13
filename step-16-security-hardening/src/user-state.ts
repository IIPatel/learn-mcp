import { DurableObject } from "cloudflare:workers";
import type { BusinessEvent, BusinessEventName, EventSubscription } from "./events";
import { canDeliverEvent } from "./events";

export type DraftItem = { productId: string; quantity: number };
export type DraftOrder = { draftId: string; customerId: string; items: DraftItem[]; updatedAt: number };
type LimitResult = { allowed: boolean; remaining: number; retryAt: number };

export class UserState extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS draft_order (
          id INTEGER PRIMARY KEY CHECK (id = 1), draft_id TEXT NOT NULL,
          customer_id TEXT NOT NULL, items_json TEXT NOT NULL, updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS write_window (window_start INTEGER PRIMARY KEY, calls INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS event_subscription (
          event_name TEXT PRIMARY KEY, org_id TEXT NOT NULL, user_id TEXT NOT NULL,
          arguments_json TEXT NOT NULL, updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS received_event (
          event_id TEXT PRIMARY KEY, event_name TEXT NOT NULL, event_json TEXT NOT NULL,
          received_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS threshold_delivery_state (
          month TEXT PRIMARY KEY, threshold TEXT NOT NULL, total TEXT NOT NULL,
          event_id TEXT NOT NULL, delivered_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS consumed_confirmation (nonce TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, consumed_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS security_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id TEXT NOT NULL, user_id TEXT NOT NULL, tool_name TEXT NOT NULL, outcome TEXT NOT NULL, occurred_at INTEGER NOT NULL);
      `);
    });
  }

  consumeConfirmationNonce(nonce:string,expiresAt:number,now=Date.now()):boolean{
    if(!/^[a-zA-Z0-9_-]{16,128}$/.test(nonce)||!Number.isSafeInteger(expiresAt)||expiresAt<=now||expiresAt>now+5*60_000)return false;
    this.ctx.storage.sql.exec("DELETE FROM consumed_confirmation WHERE expires_at < ?",now);
    this.ctx.storage.sql.exec("INSERT OR IGNORE INTO consumed_confirmation(nonce,expires_at,consumed_at) VALUES(?,?,?)",nonce,expiresAt,now);
    const changed=this.ctx.storage.sql.exec<{changed:number}>("SELECT changes() AS changed").toArray()[0]?.changed??0;
    return changed===1;
  }
  recordAudit(orgId:string,userId:string,toolName:string,outcome:string,now=Date.now()):void{
    if(!orgId||!userId||!/^[a-z][a-z0-9_]{0,63}$/.test(toolName))throw new Error("Invalid audit event.");
    const safeOutcome=outcome==="success"?"success":outcome==="confirmation_required"?"confirmation_required":outcome==="confirmation_declined"?"confirmation_declined":"error";
    this.ctx.storage.sql.exec("INSERT INTO security_audit(org_id,user_id,tool_name,outcome,occurred_at) VALUES(?,?,?,?,?)",orgId,userId,toolName,safeOutcome,now);
    this.ctx.storage.sql.exec("DELETE FROM security_audit WHERE occurred_at < ?",now-90*24*60*60*1000);
  }
  listAudit(limit=50):Array<{toolName:string;outcome:string;occurredAt:number}>{
    const safe=Math.min(Math.max(Math.trunc(limit),1),100);
    return this.ctx.storage.sql.exec<{tool_name:string;outcome:string;occurred_at:number}>("SELECT tool_name,outcome,occurred_at FROM security_audit ORDER BY occurred_at DESC LIMIT ?",safe).toArray().map(row=>({toolName:row.tool_name,outcome:row.outcome,occurredAt:row.occurred_at}));
  }

  consumeWriteCall(now = Date.now()): LimitResult {
    const windowStart = Math.floor(now / 60_000) * 60_000;
    const retryAt = windowStart + 60_000;
    const current = this.ctx.storage.sql.exec<{ calls: number }>("SELECT calls FROM write_window WHERE window_start = ?", windowStart).toArray()[0];
    const calls = current?.calls ?? 0;
    if (calls >= 20) return { allowed: false, remaining: 0, retryAt };
    this.ctx.storage.sql.exec("INSERT INTO write_window (window_start, calls) VALUES (?, 1) ON CONFLICT(window_start) DO UPDATE SET calls = calls + 1", windowStart);
    this.ctx.storage.sql.exec("DELETE FROM write_window WHERE window_start < ?", windowStart - 60_000);
    return { allowed: true, remaining: 19 - calls, retryAt };
  }
  private enforceLimit(): void {
    const result = this.consumeWriteCall();
    if (!result.allowed) throw new Error(`RATE_LIMITED: You have used 20 write calls in this minute. Try again at ${new Date(result.retryAt).toISOString()}; retrying before then will not work.`);
  }
  private readDraft(): DraftOrder | null {
    const row = this.ctx.storage.sql.exec<{draft_id:string;customer_id:string;items_json:string;updated_at:number}>("SELECT draft_id, customer_id, items_json, updated_at FROM draft_order WHERE id = 1").toArray()[0];
    if (!row) return null;
    return { draftId: row.draft_id, customerId: row.customer_id, items: JSON.parse(row.items_json) as DraftItem[], updatedAt: row.updated_at };
  }
  async addToDraft(customerId: string, productId: string, quantity: number): Promise<DraftOrder> {
    this.enforceLimit();
    if (!customerId.trim() || !productId.trim() || !Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) throw new Error("Provide a customer ID, product ID and a whole-number quantity from 1 to 10,000.");
    const existing = this.readDraft();
    if (existing && existing.customerId !== customerId) throw new Error("This draft already belongs to another customer. Submit or clear it before changing customers.");
    const items = existing ? [...existing.items] : [];
    const match = items.find(item => item.productId === productId);
    if (match) match.quantity += quantity; else items.push({ productId, quantity });
    const updatedAt = Date.now(); const draftId = existing?.draftId ?? crypto.randomUUID();
    this.ctx.storage.sql.exec("INSERT INTO draft_order (id, draft_id, customer_id, items_json, updated_at) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET items_json=excluded.items_json, updated_at=excluded.updated_at", draftId, customerId, JSON.stringify(items), updatedAt);
    await this.ctx.storage.setAlarm(updatedAt + 24 * 60 * 60 * 1000);
    return { draftId, customerId, items, updatedAt };
  }
  viewDraft(): DraftOrder | null { return this.readDraft(); }
  async clearDraft(): Promise<{ cleared: boolean }> { this.enforceLimit(); const existed=this.readDraft()!==null; this.ctx.storage.sql.exec("DELETE FROM draft_order WHERE id=1"); await this.ctx.storage.deleteAlarm(); return {cleared:existed}; }
  async prepareSubmit(): Promise<DraftOrder> { this.enforceLimit(); const draft=this.readDraft(); if(!draft)throw new Error("There is no draft order to submit. Add an item first."); if(!draft.customerId||draft.items.length===0)throw new Error("The draft is incomplete and cannot be submitted."); return draft; }
  async finishSubmit(draftId: string): Promise<void> { const current=this.readDraft(); if(current?.draftId!==draftId)return; this.ctx.storage.sql.exec("DELETE FROM draft_order WHERE id=1"); await this.ctx.storage.deleteAlarm(); }
  async alarm(): Promise<void> { const draft=this.readDraft(); if(!draft)return; const expiresAt=draft.updatedAt+24*60*60*1000; if(Date.now()>=expiresAt){this.ctx.storage.sql.exec("DELETE FROM draft_order WHERE id=1");return;} await this.ctx.storage.setAlarm(expiresAt); }

  async subscribeEvent(orgId: string, userId: string, name: BusinessEventName, args: Record<string, unknown>): Promise<void> {
    if (!orgId || !userId || !["order.created","sales.threshold_reached"].includes(name)) throw new Error("Invalid event subscription.");
    const serialized = JSON.stringify(args);
    const existing = this.ctx.storage.sql.exec<{arguments_json:string}>(
      "SELECT arguments_json FROM event_subscription WHERE event_name=?", name
    ).toArray()[0];
    if (existing?.arguments_json === serialized) return;
    this.enforceLimit();
    this.ctx.storage.sql.exec("INSERT INTO event_subscription(event_name,org_id,user_id,arguments_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(event_name) DO UPDATE SET org_id=excluded.org_id,user_id=excluded.user_id,arguments_json=excluded.arguments_json,updated_at=excluded.updated_at", name, orgId, userId, serialized, Date.now());
  }
  listEventSubscriptions(): Array<{orgId:string;userId:string;name:BusinessEventName;arguments:Record<string,unknown>}> {
    return this.ctx.storage.sql.exec<{org_id:string;user_id:string;event_name:BusinessEventName;arguments_json:string}>("SELECT org_id,user_id,event_name,arguments_json FROM event_subscription ORDER BY event_name").toArray().map(row=>({orgId:row.org_id,userId:row.user_id,name:row.event_name,arguments:JSON.parse(row.arguments_json)}));
  }
  async deliverEvent(event: BusinessEvent): Promise<{delivered:boolean;duplicate:boolean}> {
    if (!event.orgId || !event.userId || !event.requestId || !event.eventId) throw new Error("Invalid event envelope.");
    const subscriptions=this.listEventSubscriptions();
    const subscription=subscriptions.find(s=>s.name===event.name);
    if (!subscription) return {delivered:false,duplicate:false};
    const context: EventSubscription={orgId:subscription.orgId,userId:subscription.userId,name:subscription.name,arguments:subscription.arguments};
    if (!canDeliverEvent(event,context)) return {delivered:false,duplicate:false};
    const exists=this.ctx.storage.sql.exec("SELECT 1 AS found FROM received_event WHERE event_id=?",event.eventId).toArray().length>0;
    if(exists)return {delivered:false,duplicate:true};
    const deliveredAt = Date.now();
    this.ctx.storage.sql.exec("INSERT INTO received_event(event_id,event_name,event_json,received_at) VALUES(?,?,?,?)",event.eventId,event.name,JSON.stringify(event),deliveredAt);
    if (event.name === "sales.threshold_reached" && typeof event.data.month === "string" &&
        typeof event.data.threshold === "string" && typeof event.data.total === "string") {
      this.ctx.storage.sql.exec(
        "INSERT INTO threshold_delivery_state(month,threshold,total,event_id,delivered_at) VALUES(?,?,?,?,?) ON CONFLICT(month) DO UPDATE SET threshold=excluded.threshold,total=excluded.total,event_id=excluded.event_id,delivered_at=excluded.delivered_at",
        event.data.month,event.data.threshold,event.data.total,event.eventId,deliveredAt
      );
    }
    this.ctx.storage.sql.exec("DELETE FROM received_event WHERE received_at < ?",deliveredAt-7*24*60*60*1000);
    return {delivered:true,duplicate:false};
  }
  listRecentEvents(limit=20): BusinessEvent[] {
    const safe=Math.min(Math.max(Math.trunc(limit),1),1000);
    return this.ctx.storage.sql.exec<{event_json:string}>("SELECT event_json FROM received_event ORDER BY received_at DESC LIMIT ?",safe).toArray().map(row=>JSON.parse(row.event_json) as BusinessEvent);
  }
  lastThresholdSent(month?: string): {month:string;threshold:string;total:string;eventId:string;deliveredAt:number} | null {
    const row = month
      ? this.ctx.storage.sql.exec<{month:string;threshold:string;total:string;event_id:string;delivered_at:number}>(
          "SELECT month,threshold,total,event_id,delivered_at FROM threshold_delivery_state WHERE month=?",month
        ).toArray()[0]
      : this.ctx.storage.sql.exec<{month:string;threshold:string;total:string;event_id:string;delivered_at:number}>(
          "SELECT month,threshold,total,event_id,delivered_at FROM threshold_delivery_state ORDER BY delivered_at DESC LIMIT 1"
        ).toArray()[0];
    return row ? {month:row.month,threshold:row.threshold,total:row.total,eventId:row.event_id,deliveredAt:row.delivered_at} : null;
  }
}
