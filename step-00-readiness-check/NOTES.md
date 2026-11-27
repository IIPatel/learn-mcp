# Step 00: Readiness Check

## Working environment

- **Coding environment:** ChatGPT with GitHub and Cloudflare integrations.
- **Repository:** https://github.com/IIPatel/learn-mcp
- **Upstream:** https://github.com/panaversity/learn-mcp
- **Default branch:** `main`
- **Working branch:** `bootcamp/steps-00-02`
- **Deployment platform:** Cloudflare Workers.
- **Workflow:** Cloud-first; use local hardware only when a task genuinely requires it.
- **Human review:** Review implementation changes and deployment targets before consequential actions.

## Readiness checks

| Check | Status | Evidence / Notes |
|---|---|---|
| Git and GitHub | Verified | Fork and repository read access verified. GitHub reports admin and push permissions. Working branch created successfully after reconnecting the integration. |
| Terminal and Node.js | To be validated during implementation | Use a remote GitHub Actions runner or another supported cloud runner for Node, npm and Wrangler commands. Exact versions are not yet verified. |
| TypeScript | To be validated during implementation | Validate through Step 01 Worker implementation and type-checking. |
| HTTP and JSON | To be validated during implementation | Validate through MCP requests, tool schemas and Streamable HTTP responses. |
| SQL | To be validated during implementation | Validate when the bootcamp introduces database-backed functionality. |
| Secrets | Implementation checks pending | Keep credentials out of source control. Use provider secrets or approved secret storage; commit examples only. |
| AI-assisted development | Adapted | ChatGPT replaces the Claude-specific project workflow. Use implementation plans, reviewed changes and human-approved consequential actions. |

## Cloudflare

- Account access and the Workers subdomain have been verified.
- Existing Workers identified: `etsy-mcp` and `shineon-mcp`.
- Bootcamp deployments must use isolated Worker names.
- Step 01 Worker name: `learn-mcp-step-01`.
- Step 02 Worker name: `learn-mcp-step-02`.
- Do not modify `etsy-mcp` or `shineon-mcp`.

## Outstanding validation

Technical checks will be completed through implementation:

- Confirm Node.js, npm and Wrangler versions on the remote runner.
- Run TypeScript type-checking and tests.
- Test MCP HTTP requests and JSON responses.
- Validate SQL knowledge during database implementation.
- Verify secret handling before deployment.
- Confirm each deployed endpoint and test it through ChatGPT's custom MCP connection.

## Workflow adaptations

The original bootcamp assumes Claude Code, a local clone and GitHub Desktop. This project uses ChatGPT, GitHub integrations and Cloudflare APIs where practical. Client-specific requirements will be marked as adapted or unavailable rather than falsely reported as completed. ChatGPT custom MCP connectivity has already been demonstrated in a separate project.

## Completion

Readiness assessment documented. Implementation-driven checks remain pending and will be recorded in the relevant step notes.
