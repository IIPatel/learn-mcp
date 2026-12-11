import { describe, expect, it } from "vitest";
import { parseOrderCsv } from "../src/imports";

describe("order import CSV", () => {
  it("parses valid order rows with stable source row numbers", () => {
    expect(parseOrderCsv("customer_id,product_id,quantity,order_date\ncus-1,prd-1,2,2026-12-01\ncus-2,prd-2,1,2026-12-02")).toEqual([
      { rowNumber: 2, customerId: "cus-1", productId: "prd-1", quantity: 2, orderDate: "2026-12-01" },
      { rowNumber: 3, customerId: "cus-2", productId: "prd-2", quantity: 1, orderDate: "2026-12-02" },
    ]);
  });
  it("supports quoted CSV cells and escaped quotes", () => {
    expect(parseOrderCsv('customer_id,product_id,quantity,order_date\n"cus,one",prd-1,1,2026-12-01')).toHaveLength(1);
  });
  it("rejects unexpected headers", () => {
    expect(() => parseOrderCsv("customer,product,quantity,date\ncus-1,prd-1,1,2026-12-01")).toThrow(/header must be exactly/);
  });
  it("rejects invalid quantities and dates", () => {
    expect(() => parseOrderCsv("customer_id,product_id,quantity,order_date\ncus-1,prd-1,0,2026-12-01")).toThrow(/invalid/);
    expect(() => parseOrderCsv("customer_id,product_id,quantity,order_date\ncus-1,prd-1,1,2026-99-99")).toThrow(/invalid/);
  });
  it("rejects imports over 500 rows", () => {
    const rows = Array.from({ length: 501 }, () => "cus-1,prd-1,1,2026-12-01").join("\n");
    expect(() => parseOrderCsv("customer_id,product_id,quantity,order_date\n" + rows)).toThrow(/limited to 500/);
  });
});
