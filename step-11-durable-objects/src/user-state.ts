import { DurableObject } from "cloudflare:workers";

export type DraftItem = { productId: string; quantity: number };
export type DraftOrder = { draftId: string; customerId: string; items: DraftItem[]; updatedAt: number };
type LimitResult = { allowed: boolean; remaining: number; retryAt: number };

export class UserState extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS draft_order (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          draft_id TEXT NOT NULL,
          customer_id TEXT NOT NULL,
          items_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS write_window (
          window_start INTEGER PRIMARY KEY,
          calls INTEGER NOT NULL
        );
      `);
    });
  }

  /** Exact fixed-window limit. Calls to one object are serialized by Durable Objects. */
  consumeWriteCall(now = Date.now()): LimitResult {
    const windowStart = Math.floor(now / 60_000) * 60_000;
    const retryAt = windowStart + 60_000;
    const current = this.ctx.storage.sql.exec<{ calls: number }>(
      "SELECT calls FROM write_window WHERE window_start = ?", windowStart
    ).toArray()[0];
    const calls = current?.calls ?? 0;
    if (calls >= 20) return { allowed: false, remaining: 0, retryAt };
    this.ctx.storage.sql.exec(
      "INSERT INTO write_window (window_start, calls) VALUES (?, 1) ON CONFLICT(window_start) DO UPDATE SET calls = calls + 1",
      windowStart
    );
    this.ctx.storage.sql.exec("DELETE FROM write_window WHERE window_start < ?", windowStart - 60_000);
    return { allowed: true, remaining: 19 - calls, retryAt };
  }

  private enforceLimit(): void {
    const result = this.consumeWriteCall();
    if (!result.allowed) {
      throw new Error(`RATE_LIMITED: You have used 20 write calls in this minute. Try again at ${new Date(result.retryAt).toISOString()}; retrying before then will not work.`);
    }
  }

  private readDraft(): DraftOrder | null {
    const row = this.ctx.storage.sql.exec<{draft_id:string;customer_id:string;items_json:string;updated_at:number}>(
      "SELECT draft_id, customer_id, items_json, updated_at FROM draft_order WHERE id = 1"
    ).toArray()[0];
    if (!row) return null;
    return { draftId: row.draft_id, customerId: row.customer_id, items: JSON.parse(row.items_json) as DraftItem[], updatedAt: row.updated_at };
  }

  async addToDraft(customerId: string, productId: string, quantity: number): Promise<DraftOrder> {
    this.enforceLimit();
    if (!customerId.trim() || !productId.trim() || !Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) {
      throw new Error("Provide a customer ID, product ID and a whole-number quantity from 1 to 10,000.");
    }
    const existing = this.readDraft();
    if (existing && existing.customerId !== customerId) throw new Error("This draft already belongs to another customer. Submit or clear it before changing customers.");
    const items = existing ? [...existing.items] : [];
    const match = items.find(item => item.productId === productId);
    if (match) match.quantity += quantity;
    else items.push({ productId, quantity });
    const updatedAt = Date.now();
    const draftId = existing?.draftId ?? crypto.randomUUID();
    this.ctx.storage.sql.exec(
      "INSERT INTO draft_order (id, draft_id, customer_id, items_json, updated_at) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET items_json=excluded.items_json, updated_at=excluded.updated_at",
      draftId, customerId, JSON.stringify(items), updatedAt
    );
    await this.ctx.storage.setAlarm(updatedAt + 24 * 60 * 60 * 1000);
    return { draftId, customerId, items, updatedAt };
  }

  viewDraft(): DraftOrder | null { return this.readDraft(); }

  async clearDraft(): Promise<{ cleared: boolean }> {
    this.enforceLimit();
    const existed = this.readDraft() !== null;
    this.ctx.storage.sql.exec("DELETE FROM draft_order WHERE id = 1");
    await this.ctx.storage.deleteAlarm();
    return { cleared: existed };
  }

  async prepareSubmit(): Promise<DraftOrder> {
    this.enforceLimit();
    const draft = this.readDraft();
    if (!draft) throw new Error("There is no draft order to submit. Add an item first.");
    if (!draft.customerId || draft.items.length === 0) throw new Error("The draft is incomplete and cannot be submitted.");
    return draft;
  }

  async finishSubmit(draftId: string): Promise<void> {
    const current = this.readDraft();
    if (current?.draftId !== draftId) return;
    this.ctx.storage.sql.exec("DELETE FROM draft_order WHERE id = 1");
    await this.ctx.storage.deleteAlarm();
  }

  async alarm(): Promise<void> {
    const draft = this.readDraft();
    if (!draft) return;
    const expiresAt = draft.updatedAt + 24 * 60 * 60 * 1000;
    if (Date.now() >= expiresAt) {
      this.ctx.storage.sql.exec("DELETE FROM draft_order WHERE id = 1");
      return;
    }
    await this.ctx.storage.setAlarm(expiresAt);
  }
}
