export interface TenantNote {
  id: string;
  title: string;
  body: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TenantNoteIdentity {
  userId: string;
  organizationId: string;
}

export function createTenantNotesStore(kv: KVNamespace, identity: TenantNoteIdentity) {
  const prefix = "org:" + identity.organizationId + ":user:" + identity.userId + ":note:";

  return {
    prefix,

    async get(id: string): Promise<TenantNote | null> {
      return await kv.get(prefix + id, "json") as TenantNote | null;
    },

    async list(tag?: string): Promise<TenantNote[]> {
      const names: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await kv.list({ prefix, cursor });
        names.push(...page.keys.map((key) => key.name));
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);

      const notes = await Promise.all(names.map((name) => kv.get(name, "json") as Promise<TenantNote | null>));
      return notes
        .filter((note): note is TenantNote => note !== null)
        .filter((note) => !tag || (note.tags ?? []).some((item) => item.toLowerCase() === tag.toLowerCase()))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    async put(note: TenantNote): Promise<void> {
      await kv.put(prefix + note.id, JSON.stringify(note));
    },

    async delete(id: string): Promise<void> {
      await kv.delete(prefix + id);
    },
  };
}
