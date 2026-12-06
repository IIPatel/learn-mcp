import { describe, expect, it } from "vitest";
import { createTenantSkillSource } from "../src/skills";

function fakeSales(settings: { salesTarget: string; productTerms: string; signOffSteps: string }) {
  return { getCompanyPlaybook: async () => settings } as never;
}

describe("Skills over MCP tenant scoping", () => {
  const context = {} as never;
  const uri = "skill://company-playbook/SKILL.md";

  it("lists the shared review skill and only the current company's playbook", async () => {
    const sourceA = createTenantSkillSource(fakeSales({
      salesTarget: "12000.00", productTerms: "Company A terms", signOffSteps: "A manager approval",
    }));
    const sourceB = createTenantSkillSource(fakeSales({
      salesTarget: "8500.00", productTerms: "Company B terms", signOffSteps: "B director approval",
    }));

    const [listA, listB] = await Promise.all([
      sourceA.list({}, context),
      sourceB.list({}, context),
    ]);

    expect(listA.skills.map((skill) => skill.frontmatter.name)).toEqual(["monthly-sales-review", "company-playbook"]);
    expect(listB.skills.map((skill) => skill.frontmatter.name)).toEqual(["monthly-sales-review", "company-playbook"]);
    expect(JSON.stringify(listA.skills[1])).not.toEqual(JSON.stringify(listB.skills[1]));
  });

  it("serves only the caller's playbook through skills/get and resources/read", async () => {
    const sourceA = createTenantSkillSource(fakeSales({
      salesTarget: "12000.00", productTerms: "Company A terms", signOffSteps: "A manager approval",
    }));
    const sourceB = createTenantSkillSource(fakeSales({
      salesTarget: "8500.00", productTerms: "Company B terms", signOffSteps: "B director approval",
    }));

    const [entryA, entryB, fileA, fileB] = await Promise.all([
      sourceA.get(uri, context), sourceB.get(uri, context),
      sourceA.read(uri, context), sourceB.read(uri, context),
    ]);

    expect(entryA?.uri).toBe(uri);
    expect(entryB?.uri).toBe(uri);
    expect(JSON.stringify(entryA)).not.toEqual(JSON.stringify(entryB));
    expect(fileA?.text).toContain("Company A terms");
    expect(fileA?.text).not.toContain("Company B terms");
    expect(fileB?.text).toContain("Company B terms");
    expect(fileB?.text).not.toContain("Company A terms");
  });

  it("changes the skill manifest digest when an administrator changes company settings", async () => {
    const before = createTenantSkillSource(fakeSales({
      salesTarget: "12000.00", productTerms: "Original terms", signOffSteps: "A manager approval",
    }));
    const after = createTenantSkillSource(fakeSales({
      salesTarget: "12000.00", productTerms: "Updated terms", signOffSteps: "A manager approval",
    }));
    const [beforeEntry, afterEntry] = await Promise.all([
      before.get(uri, context), after.get(uri, context),
    ]);
    expect(JSON.stringify(beforeEntry)).not.toEqual(JSON.stringify(afterEntry));
  });
});
