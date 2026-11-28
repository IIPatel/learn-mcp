import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { z } from "zod";

interface Note {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

interface Bindings {
  NOTES: KVNamespace;
}

const bindings = env as Bindings;
const NOTE_PREFIX = "note:";

async function readNote(id: string): Promise<Note | null> {
  return bindings.NOTES.get(`${NOTE_PREFIX}${id}`, "json") as Promise<Note | null>;
}

function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-02",
    version: "1.0.0",
  });

  server.registerTool(
    "list_notes",
    {
      description: "List saved Stockroom notes, newest first. Use this to find notes before retrieving one.",
      inputSchema: {
        limit: z.number().int().min(1).max(100).default(20).describe("Maximum number of notes to return (1–100)."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ limit }) => {
      const listed = await bindings.NOTES.list({ prefix: NOTE_PREFIX });
      const notes = await Promise.all(
        listed.keys.map(async ({ name }) => {
          const id = name.slice(NOTE_PREFIX.length);
          return readNote(id);
        }),
      );
      const existing = notes
        .filter((note): note is Note => note !== null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit);

      return {
        structuredContent: { notes: existing },
        content: [{
          type: "text",
          text: existing.length
            ? existing.map((note) => `[${note.id}] ${note.title} — updated ${note.updatedAt}`).join("\n")
            : "No notes have been saved yet.",
        }],
      };
    },
  );

  server.registerTool(
    "get_note",
    {
      description: "Retrieve the complete title, body and timestamps for one note by its exact ID.",
      inputSchema: {
        id: z.string().uuid().describe("The UUID returned by list_notes or create_note."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const note = await readNote(id);
      if (!note) {
        return {
          isError: true,
          content: [{ type: "text", text: `No note exists with ID ${id}.` }],
        };
      }
      return {
        structuredContent: { note },
        content: [{
          type: "text",
          text: `# ${note.title}\n\n${note.body}\n\nID: ${note.id}\nCreated: ${note.createdAt}\nUpdated: ${note.updatedAt}`,
        }],
      };
    },
  );

  server.registerTool(
    "create_note",
    {
      description: "Create and persist a Stockroom note. Returns its unique ID so it can be retrieved or deleted later.",
      inputSchema: {
        title: z.string().trim().min(1).max(120).describe("Short note title (1–120 characters)."),
        body: z.string().trim().min(1).max(10_000).describe("Note content (1–10,000 characters)."),
      },
    },
    async ({ title, body }) => {
      const now = new Date().toISOString();
      const note: Note = {
        id: crypto.randomUUID(),
        title,
        body,
        createdAt: now,
        updatedAt: now,
      };
      await bindings.NOTES.put(`${NOTE_PREFIX}${note.id}`, JSON.stringify(note));
      return {
        structuredContent: { note },
        content: [{ type: "text", text: `Created note "${note.title}" with ID ${note.id}.` }],
      };
    },
  );

  server.registerTool(
    "delete_note",
    {
      description: "Permanently delete one saved note by its exact ID. This action cannot be undone.",
      inputSchema: {
        id: z.string().uuid().describe("The UUID of the note to permanently delete."),
      },
      annotations: { destructiveHint: true },
    },
    async ({ id }) => {
      const note = await readNote(id);
      if (!note) {
        return {
          isError: true,
          content: [{ type: "text", text: `No note exists with ID ${id}; nothing was deleted.` }],
        };
      }
      await bindings.NOTES.delete(`${NOTE_PREFIX}${id}`);
      return {
        structuredContent: { deleted: true, id },
        content: [{ type: "text", text: `Deleted note "${note.title}" (${id}).` }],
      };
    },
  );

  return server;
}

const handler = createMcpHandler(createServer, { responseMode: "json" });

export default {
  fetch(request: Request, workerEnv: unknown, ctx: ExecutionContext): Promise<Response> {
    return handler(request, workerEnv, ctx);
  },
} satisfies ExportedHandler;
