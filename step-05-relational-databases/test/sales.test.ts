import {describe,expect,it} from "vitest";
import {BUSINESS_QUESTIONS,getBusinessQuestionSql} from "../src/sales";
describe("fixed tenant-scoped sales query allowlist",()=>{
 it("exposes exactly ten named business questions",()=>{expect(BUSINESS_QUESTIONS).toHaveLength(10);expect(new Set(BUSINESS_QUESTIONS).size).toBe(10)});
 it.each(BUSINESS_QUESTIONS)("%s uses the tenant parameter and no caller-provided SQL",q=>{const sql=getBusinessQuestionSql(q);expect(sql).toContain("org_id=$1");expect(sql).toContain("$2");expect(sql).not.toMatch(/;|--|\/\*/);});
});
