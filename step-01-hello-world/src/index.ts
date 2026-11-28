import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "1.0.0",
  });

  server.registerTool(
    "greet",
    {
      description:
        "Greet a person by name. Use this when the user asks for a greeting or wants the server to say hello to someone.",
      inputSchema: {
        name: z.string().trim().min(1).max(100).describe("The person's name."),
      },
    },
    async ({ name }) => ({
      content: [{ type: "text", text: `Hello, ${name}! Welcome to the Learn MCP bootcamp.` }],
    }),
  );

  server.registerTool(
    "get_time",
    {
      description:
        "Get the current date and time. Optionally provide an IANA timezone such as Asia/Karachi or Europe/London; defaults to UTC.",
      inputSchema: {
        timezone: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("An IANA timezone identifier, for example Asia/Karachi."),
      },
    },
    async ({ timezone }) => {
      const selectedTimezone = timezone ?? "UTC";

      try {
        const now = new Date();
        const formatted = new Intl.DateTimeFormat("en-GB", {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: selectedTimezone,
        }).format(now);

        return {
          content: [
            {
              type: "text",
              text: `Current time in ${selectedTimezone}: ${formatted} (ISO 8601: ${now.toISOString()})`,
            },
          ],
        };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid IANA timezone "${selectedTimezone}". Try a value such as UTC or Asia/Karachi.`,
            },
          ],
        };
      }
    },
  );

  return server;
}

// The handler is created once, but its factory creates a fresh MCP server
// for every request. Do not move createServer() to module scope.
const handler = createMcpHandler(createServer, { responseMode: "json" });

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler;
