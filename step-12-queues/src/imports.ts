import postgres from "postgres";
import type { Identity } from "./types";

export type ImportRow = {
  rowNumber: number;
  customerId: string;
  productId: string;
  quantity: number | null;
  orderDate: string;
};
export type ImportMessage = {
  importId: string;
  tenant: { orgId: string; userId: string; requestId: string };
  rows: ImportRow[];
};

export function parseOrderCsv(csv: string): ImportRow[] {
  if (typeof csv !== "string" || csv.length > 180_000) throw new Error("CSV must be text no larger than 180 KB.");
  const records: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"' && csv[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') {
      if (field.length) throw new Error("Invalid CSV quoting.");
      quoted = true;
    } else if (ch === ",") { row.push(field.trim()); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && csv[i + 1] === "\n") i++;
      row.push(field.trim()); field = "";
      if (row.some((v) => v.length)) records.push(row);
      row = [];
    } else field += ch;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(field.trim());
  if (row.some((v) => v.length)) records.push(row);
  if (records.length < 2) throw new Error("CSV must contain a header and at least one order row.");
  const expected = ["customer_id", "product_id", "quantity", "order_date"];
  const header = records[0].map((v) => v.toLowerCase());
  if (header.length !== expected.length || expected.some((v, i) => header[i] !== v)) {
    throw new Error("CSV header must be exactly: customer_id,product_id,quantity,order_date.");
  }
  if (records.length - 1 > 500) throw new Error("An import is limited to 500 data rows per call.");
  return records.slice(1).map((cells, index) => {
    if (cells.length !== 4) throw new Error("CSV row " + (index + 2) + " must contain exactly four columns.");
    const quantity = /^\d+$/.test(cells[2]) ? Number(cells[2]) : null;
    // Preserve row-level data errors so the consumer can report them individually.
    return { rowNumber: index + 2, customerId: cells[0], productId: cells[1], quantity, orderDate: cells[3] };
  });
}

export function createImportRepository(connectionString: string, identity: Identity) {
  const db = postgres(connectionString, { max: 4, prepare: false, idle_timeout: 20, connect_timeout: 10 });
  async function scoped<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return db.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${identity.organizationId}, true)`;
      return fn(tx);
    }) as unknown as Promise<T>;
  }
  async function refreshCounts(tx: postgres.TransactionSql, importId: string) {
    await tx`UPDATE imports SET
      processed_rows=(SELECT count(*) FROM import_rows WHERE org_id=${identity.organizationId} AND import_id=${importId} AND status='done'),
      failed_rows=(SELECT count(*) FROM import_rows WHERE org_id=${identity.organizationId} AND import_id=${importId} AND status='failed'),
      status=CASE
        WHEN status IN ('refused','failed') THEN status
        WHEN (SELECT count(*) FROM import_rows WHERE org_id=${identity.organizationId} AND import_id=${importId}) >= total_rows
          THEN CASE WHEN (SELECT count(*) FROM import_rows WHERE org_id=${identity.organizationId} AND import_id=${importId} AND status='failed') > 0 THEN 'completed_with_errors' ELSE 'completed' END
        ELSE 'processing' END,
      updated_at=now()
      WHERE org_id=${identity.organizationId} AND import_id=${importId}`;
  }
  return {
    async createOrGet(importId: string, totalRows: number, idempotencyKey: string, requestHash: string) {
      return scoped(async (tx) => {
        const inserted = await tx`INSERT INTO imports(org_id,import_id,user_id,idempotency_key,request_hash,status,total_rows,processed_rows,failed_rows,created_at,updated_at)
          VALUES(${identity.organizationId},${importId},${identity.userId},${idempotencyKey},${requestHash},'queued',${totalRows},0,0,now(),now())
          ON CONFLICT (org_id,user_id,idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
          RETURNING import_id`;
        if (inserted.length) return { importId, created: true };
        const existing = await tx`SELECT import_id AS "importId", total_rows AS "totalRows", request_hash AS "requestHash"
          FROM imports WHERE org_id=${identity.organizationId} AND user_id=${identity.userId}
          AND idempotency_key=${idempotencyKey} LIMIT 1`;
        if (!existing.length) throw new Error("The idempotent import reservation could not be resolved.");
        if (String(existing[0].requestHash) !== requestHash) {
          throw new Error("This idempotency key was already used with different CSV content. Use a new key for a different import.");
        }
        return { importId: String(existing[0].importId), created: false };
      });
    },
    async status(importId: string) {
      return scoped(async (tx) => {
        const rows = await tx`SELECT import_id AS "importId",status,total_rows AS "totalRows",processed_rows AS "processedRows",failed_rows AS "failedRows",created_at AS "createdAt",updated_at AS "updatedAt"
          FROM imports WHERE org_id=${identity.organizationId} AND user_id=${identity.userId} AND import_id=${importId} LIMIT 1`;
        if (!rows.length) throw new Error("Import not found for the signed-in user.");
        const failures = await tx`SELECT row_number AS "rowNumber",reason FROM import_rows
          WHERE org_id=${identity.organizationId} AND import_id=${importId} AND status='failed'
          ORDER BY row_number LIMIT 25`;
        return { ...rows[0], finished: ["completed","completed_with_errors","refused","failed"].includes(String(rows[0].status)), failures };
      });
    },
    async belongsToUser(importId: string) {
      return scoped(async (tx) => {
        const rows = await tx`SELECT user_id FROM imports WHERE org_id=${identity.organizationId} AND import_id=${importId} LIMIT 1`;
        return rows.length > 0 && String(rows[0].user_id) === identity.userId;
      });
    },
    async process(rows: ImportRow[], importId: string) {
      await scoped(async (tx) => {
        await tx`UPDATE imports SET status='processing',updated_at=now()
          WHERE org_id=${identity.organizationId} AND import_id=${importId} AND status='queued'`;
        for (const row of rows) {
          const existing = await tx`SELECT status FROM import_rows
            WHERE org_id=${identity.organizationId} AND import_id=${importId} AND row_number=${row.rowNumber} LIMIT 1`;
          if (existing.length) continue;
          const date = new Date(row.orderDate + "T00:00:00Z");
          const validDate = /^\d{4}-\d{2}-\d{2}$/.test(row.orderDate) &&
            Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === row.orderDate;
          const validIds = row.customerId.length > 0 && row.customerId.length <= 128 &&
            row.productId.length > 0 && row.productId.length <= 128;
          const validQuantity = Number.isInteger(row.quantity) && row.quantity !== null && row.quantity >= 1 && row.quantity <= 10000;
          const customer = validIds && validQuantity && validDate ? await tx`SELECT customer_id FROM customers
            WHERE org_id=${identity.organizationId} AND customer_id=${row.customerId} LIMIT 1` : [];
          const product = customer.length ? await tx`SELECT catalog_price FROM products
            WHERE org_id=${identity.organizationId} AND product_id=${row.productId} LIMIT 1` : [];
          const reason = !validIds ? "Customer and product IDs must each contain 1–128 characters."
            : !validQuantity ? "Quantity must be a whole number between 1 and 10000."
            : !validDate ? "Order date must be a real date in YYYY-MM-DD format."
            : !customer.length ? "Customer ID was not found in this company."
            : !product.length ? "Product ID was not found in this company." : null;
          if (reason) {
            await tx`INSERT INTO import_rows(org_id,import_id,row_number,status,order_id,reason,created_at)
              VALUES(${identity.organizationId},${importId},${row.rowNumber},'failed',NULL,${reason},now()) ON CONFLICT DO NOTHING`;
            continue;
          }
          const orderId = "imp-" + importId + "-" + row.rowNumber;
          await tx`INSERT INTO orders(org_id,order_id,customer_id,order_date)
            VALUES(${identity.organizationId},${orderId},${row.customerId},${row.orderDate}) ON CONFLICT(org_id,order_id) DO NOTHING`;
          await tx`INSERT INTO order_items(org_id,order_id,line_no,product_id,quantity,unit_price)
            VALUES(${identity.organizationId},${orderId},1,${row.productId},${row.quantity},${product[0].catalog_price})
            ON CONFLICT(org_id,order_id,line_no) DO NOTHING`;
          await tx`INSERT INTO import_rows(org_id,import_id,row_number,status,order_id,reason,created_at)
            VALUES(${identity.organizationId},${importId},${row.rowNumber},'done',${orderId},NULL,now()) ON CONFLICT DO NOTHING`;
        }
        await refreshCounts(tx, importId);
      });
    },
    async failRows(importId: string, rows: ImportRow[], reason: string, status: "refused" | "failed" = "failed") {
      await scoped(async (tx) => {
        for (const row of rows) {
          await tx`INSERT INTO import_rows(org_id,import_id,row_number,status,order_id,reason,created_at)
            VALUES(${identity.organizationId},${importId},${row.rowNumber},'failed',NULL,${reason.slice(0,300)},now()) ON CONFLICT DO NOTHING`;
        }
        await tx`UPDATE imports SET status=${status},updated_at=now() WHERE org_id=${identity.organizationId} AND import_id=${importId}`;
        await refreshCounts(tx, importId);
        if (status === "refused") await tx`UPDATE imports SET status='refused' WHERE org_id=${identity.organizationId} AND import_id=${importId}`;
      });
    },
  };
}
