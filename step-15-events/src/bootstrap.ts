import { UserState } from "./user-state";

declare global {
  interface Env {
    BETTER_AUTH_SECRET: string;
    MIGRATION_SECRET: string;
  }
}

export { UserState };

export default {
  async fetch(): Promise<Response> {
    return new Response("Step 11 bootstrap is active. The authenticated MCP handler will replace this after Worker secrets are installed.", { status: 503 });
  },
};
