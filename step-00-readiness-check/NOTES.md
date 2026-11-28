# Step 00: Readiness Check

**Done when:** the fork, isolated Cloudflare deployment workflow and AI-assisted development environment are established, with technical capabilities that cannot be verified in advance explicitly deferred to the step where they are exercised.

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
| Git and GitHub | Verified | Fork and repository read/write access verified. Working branch created and used successfully. |
| Fork synchronization | Verified | Fork `main` merged from the canonical upstream; the updated fork `main` was then merged into the Steps 00–02 working branch. See sync record below. |
| Terminal and Node.js | To be validated during implementation | Use a remote GitHub Actions runner or another supported cloud runner for Node, npm and Wrangler commands. Exact versions are verified by the relevant workflow, not assumed here. |
| TypeScript | To be validated during implementation | Validate through Worker type-checking in the relevant step. |
| HTTP and JSON | To be validated during implementation | Validate through MCP requests, tool schemas and Streamable HTTP responses. |
| SQL | To be validated during implementation | Validate when the bootcamp introduces database-backed functionality. |
| Secrets | Ongoing control | Keep credentials out of source control. Use GitHub Actions secrets and provider secret storage; commit examples only. |
| AI-assisted development | Adapted | ChatGPT replaces Claude Code for planning, implementation and review. GitHub and Cloudflare integrations provide repository and deployment operations. |

## Cloudflare

- Account access and the Workers subdomain have been verified.
- Existing Workers identified: `etsy-mcp` and `shineon-mcp`.
- Bootcamp deployments use isolated Worker names.
- Step 01 Worker: `learn-mcp-step-01`.
- Step 02 Worker: `learn-mcp-step-02`.
- Do not modify `etsy-mcp` or `shineon-mcp`.

## Repository synchronization record

- Canonical upstream: `panaversity/learn-mcp`.
- Fork: `IIPatel/learn-mcp`.
- Updated fork `main`: `771e8b6c35d13a20cc054120c86b13640b381626`.
- Working branch before sync: `e4a6bcf2af9a2589577ee22bb31030909f0ca657`.
- Internal fork PR [#2](https://github.com/IIPatel/learn-mcp/pull/2) merged updated `main` into `bootcamp/steps-00-02`; this was not a PR to the canonical bootcamp repository.
- The original Steps 00–02 implementation and isolated Worker deployments were preserved.
- Existing draft implementation PR #1 was not merged or retargeted.

## Panaversity AI Method adaptation

The canonical method is human-directed, AI-executed, evidence-verified, human-approved and continuously improved. This project adapts its roles to the available ChatGPT + GitHub + Cloudflare workflow:

1. **Define:** read Stockroom's ask, the step's build scope and submission checklist; write a measurable `Done when` sentence in that step's `NOTES.md`.
2. **Set up:** work on the dedicated feature branch and use isolated Workers/resources. Keep secrets in provider secret storage. Never modify the unrelated Etsy/ShineOn services.
3. **Brief:** state outcome, context, format and constraints before material implementation changes.
4. **Improve:** run automated checks, grade correctness/security/clarity with evidence, improve in bounded rounds and obtain a second review for designated milestone steps when available.
5. **Check and commit:** inspect the final diff, verify live behaviour separately from CI/deployment, record anything not verified, then have the human approve the commit/tag/push.

The bootcamp describes Claude Code and GitHub Desktop. Those tool-specific steps are adapted, not falsely reported as performed. ChatGPT does not claim to be Claude, and a deployment success is not treated as proof of client-level MCP behaviour.

## Outstanding validation

- Verify Node.js, npm, TypeScript and Wrangler versions from CI logs.
- Test deployed MCP endpoints in a real MCP client; deployment status alone is insufficient.
- Validate SQL and database capabilities in the later database steps.
- Keep a clear distinction between automated tests, deployed Worker status, MCP Inspector checks and actual Claude/ChatGPT client screenshots.

## Completion

Readiness assessment is documented. Implementation-driven checks remain attached to the steps where they can be meaningfully verified.
