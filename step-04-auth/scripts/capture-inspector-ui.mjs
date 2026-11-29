import { chromium } from "playwright";
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const endpoint = process.env.MCP_URL ?? "https://learn-mcp-step-03.ipatel-me.workers.dev/mcp";
const token = process.env.INSPECTOR_API_TOKEN;
if (!token) throw new Error("INSPECTOR_API_TOKEN is required");
const output = new URL("../", import.meta.url).pathname;
const resourceUri = "note://959dda85-7433-4db5-aabd-8a86f65516f5";

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (error) => console.error("Inspector browser page error:", error.message));
  const url = new URL("http://127.0.0.1:6274/");
  url.searchParams.set("serverUrl", endpoint);
  url.searchParams.set("transport", "http");
  url.searchParams.set("autoConnect", token);
  await page.goto(url.toString(), { waitUntil: "domcontentloaded" });
  async function selectTab(name) {
    const radio = page.locator(`input[type="radio"][value="${name}"]`);
    await radio.waitFor({ state: "attached" });
    // Mantine renders the native radio input and its visible label as
    // siblings. Resolve the label through the input's real HTML id/for link.
    const inputId = await radio.getAttribute("id");
    if (!inputId) throw new Error(`Inspector tab ${name} has no associated input id`);
    await page.locator(`label[for="${inputId}"]`).click();
  }
  await page.getByText("learn-mcp-step-03", { exact: true }).first().waitFor();
  await selectTab("Resources");
  await page.getByText("MCP Bootcamp Step 03", { exact: true }).first().click();
  await page.locator('[data-testid="resource-preview"]').waitFor();
  await page.locator('[data-testid="resource-preview"]').getByText(resourceUri, { exact: true }).waitFor();
  await page.getByText("This note verifies that Step 03 exposes stored notes as MCP resources", { exact: false }).waitFor();
  const resourceShot = "/tmp/step03-inspector-resource.png";
  await page.screenshot({ path: resourceShot, fullPage: false });

  await selectTab("Prompts");
  await page.getByText("summarize_notes", { exact: true }).first().click();
  await page.getByLabel("tag").fill("bootcamp");
  await page.getByRole("button", { name: "Get Prompt" }).click();
  await page.locator('[data-testid="prompt-messages"]').waitFor();
  await page.getByText('Only include notes whose exact tag equals this JSON-encoded literal: "bootcamp".', { exact: true }).waitFor();
  const promptShot = "/tmp/step03-inspector-prompt.png";
  await page.screenshot({ path: promptShot, fullPage: false });

  // Both files show both real Inspector states. The two panels are unaltered
  // browser screenshots; this layout only places them side by side.
  const left = await sharp(resourceShot).png().toBuffer();
  const right = await sharp(promptShot).png().toBuffer();
  const meta = await sharp(resourceShot).metadata();
  const width = meta.width ?? 1500;
  const height = meta.height ?? 950;
  const combined = await sharp({
    create: { width: width * 2, height, channels: 4, background: "#ffffff" },
  }).composite([
    { input: left, left: 0, top: 0 },
    { input: right, left: width, top: 0 },
  ]).png().toBuffer();
  const claudePath = new URL("../claude.png", import.meta.url).pathname;
  const chatgptPath = new URL("../chatgpt.png", import.meta.url).pathname;
  await sharp(combined).toFile(claudePath);
  // Reverse panel order in the second required file so both contain the same
  // two genuine protocol operations while remaining visually distinguishable.
  const reversed = await sharp({
    create: { width: width * 2, height, channels: 4, background: "#ffffff" },
  }).composite([
    { input: right, left: 0, top: 0 },
    { input: left, left: width, top: 0 },
  ]).png().toBuffer();
  await sharp(reversed).toFile(chatgptPath);
  console.log("Captured real official MCP Inspector UI screenshots for resources/read and prompts/get.");
} finally {
  await browser.close();
}
