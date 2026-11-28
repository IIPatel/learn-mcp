#!/usr/bin/env bash
set -euo pipefail

: "${MCP_URL:=https://learn-mcp-step-03.ipatel-me.workers.dev/mcp}"
: "${NOTE_URI:=note://959dda85-7433-4db5-aabd-8a86f65516f5}"
: "${NOTE_TAG:=bootcamp}"

mkdir -p inspector-evidence
cd inspector-evidence

# Pin the Inspector CLI to the same known version used by the UI capture workflow.
INSPECTOR=(npx --yes @modelcontextprotocol/inspector@2.17.0 --cli "$MCP_URL" --transport http --format json)

"${INSPECTOR[@]}" --method resources/list > resources-list.json
jq -e --arg uri "$NOTE_URI" '.result.resources[]? | select(.uri == $uri)' resources-list.json >/dev/null
echo "PASS Inspector resources/list: $NOTE_URI"

"${INSPECTOR[@]}" --method resources/read --uri "$NOTE_URI" > resources-read.json
jq -e '.result.contents[0].text | length > 0' resources-read.json >/dev/null
echo "PASS Inspector resources/read: returned note content"

"${INSPECTOR[@]}" --method prompts/list > prompts-list.json
jq -e '.result.prompts[]? | select(.name == "summarize_notes")' prompts-list.json >/dev/null
echo "PASS Inspector prompts/list: summarize_notes"

"${INSPECTOR[@]}" --method prompts/get --prompt-name summarize_notes --prompt-args "tag=$NOTE_TAG" > prompts-get.json
jq -e '.result.messages[0].content.text | length > 0' prompts-get.json >/dev/null
jq -e --arg tag "$NOTE_TAG" '.result.messages[].content.text | contains($tag)' prompts-get.json >/dev/null
echo "PASS Inspector prompts/get: summarize_notes(tag=$NOTE_TAG)"

cat > README.md <<EOF
# Step 03 — MCP Inspector CLI evidence

These JSON responses were produced by the official MCP Inspector CLI against the deployed Worker.

- Endpoint: $MCP_URL
- Resource: $NOTE_URI
- Prompt: summarize_notes
- Prompt argument: tag=$NOTE_TAG

Checks passed:
- resources/list contains the existing note URI
- resources/read returns the note content
- prompts/list contains summarize_notes
- prompts/get returns the prompt messages with the requested tag

This is protocol-level Inspector evidence, not a screenshot of Claude or ChatGPT.
EOF
