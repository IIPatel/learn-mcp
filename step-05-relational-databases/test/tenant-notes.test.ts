import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createTenantNotesStore, type TenantNote } from "../src/tenant-notes";

describe("tenant-scoped note storage", () => {
  it("isolates notes by both organization and user", async () => {
    const organizationA = crypto.randomUUID();
    const organizationB = crypto.randomUUID();
    const userA = crypto.randomUUID();
    const userB = crypto.randomUUID();
    const note: TenantNote = {
      id: crypto.randomUUID(),
      title: "Private note",
      body: "Only the owner in this company should see this.",
      tags: ["private"],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const owner = createTenantNotesStore(env.NOTES, { organizationId: organizationA, userId: userA });
    const otherUserSameCompany = createTenantNotesStore(env.NOTES, { organizationId: organizationA, userId: userB });
    const sameUserOtherCompany = createTenantNotesStore(env.NOTES, { organizationId: organizationB, userId: userA });

    await owner.put(note);
    try {
      expect(owner.prefix).toBe("org:" + organizationA + ":user:" + userA + ":note:");
      expect(await owner.get(note.id)).toEqual(note);
      expect(await otherUserSameCompany.get(note.id)).toBeNull();
      expect(await sameUserOtherCompany.get(note.id)).toBeNull();
      expect(await owner.list("PRIVATE")).toHaveLength(1);
      expect(await otherUserSameCompany.list()).toHaveLength(0);
      expect(await sameUserOtherCompany.list()).toHaveLength(0);
    } finally {
      await owner.delete(note.id);
    }
  });

  it("does not expose legacy unscoped note keys", async () => {
    const identity = { organizationId: crypto.randomUUID(), userId: crypto.randomUUID() };
    const store = createTenantNotesStore(env.NOTES, identity);
    const note: TenantNote = {
      id: crypto.randomUUID(),
      title: "Legacy",
      body: "Unscoped",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await env.NOTES.put("note:" + note.id, JSON.stringify(note));
    try {
      expect(await store.get(note.id)).toBeNull();
      expect(await store.list()).toHaveLength(0);
    } finally {
      await env.NOTES.delete("note:" + note.id);
    }
  });
});
