import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";

type Expected = { document: string; line: number } | "abstain";
type Question = { org: string; database?: "shared" | "enterprise"; query: string; expected: Expected };
type Passage = { org: string; document: string; line: number; content: string };
const evaluations = JSON.parse(await readFile(new URL("../evals/retrieval.json", import.meta.url), "utf8")) as { threshold: number; questions: Question[] };
const fixtures = JSON.parse(await readFile(new URL("../evals/passages.json", import.meta.url), "utf8")) as Passage[];
const mode = process.env.EMBEDDING_MODE ?? "test";
const threshold = mode === "test" ? 0.12 : Number(process.env.RETRIEVAL_THRESHOLD ?? evaluations.threshold);
const token = process.env.WORKERS_AI_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const urls = { shared: process.env.DATABASE_URL_SHARED, enterprise: process.env.DATABASE_URL_ENTERPRISE };

function deterministic(text: string): number[] {
  const vector = new Array<number>(1024).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    const hash = createHash("sha256").update(word).digest();
    vector[hash.readUInt32BE(0) % 1024] += 1;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => value / norm);
}
async function embed(text: string): Promise<number[]> {
  if (mode === "test") return deterministic(text);
  if (!token || !account) throw new Error("Real evaluation requires WORKERS_AI_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.");
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/baai/bge-m3`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ text: [text] }),
  });
  if (!response.ok) throw new Error("Workers AI HTTP " + response.status);
  const payload = await response.json() as { result?: { data?: number[][] } };
  const vector = payload.result?.data?.[0];
  if (!vector || vector.length !== 1024 || vector.some((n) => !Number.isFinite(n))) throw new Error("Invalid embedding dimensions");
  return vector;
}
function cosine(a: number[], b: number[]): number {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return dot / (Math.sqrt(aa * bb) || 1);
}
const answered = evaluations.questions.filter((q) => q.expected !== "abstain");
const abstainQuestions = evaluations.questions.filter((q) => q.expected === "abstain");
let found = 0, abstained = 0;

if (mode === "test") {
  for (const question of evaluations.questions) {
    const candidates = fixtures.filter((p) => p.org === question.org)
      .map((passage) => ({ passage, score: cosine(deterministic(question.query), deterministic(passage.content)) }))
      .sort((a, b) => b.score - a.score).slice(0, 3);
    const expected = question.expected;
    if (expected === "abstain") {
      if (!candidates.length || candidates[0].score < threshold) abstained++;
    } else if (candidates.some((x) => x.passage.document === expected.document && x.passage.line === expected.line)) found++;
  }
} else {
  for (const question of evaluations.questions) {
    const url = urls[question.database ?? "shared"];
    if (!url) throw new Error("Missing database URL for " + (question.database ?? "shared"));
    const db = postgres(url, { max: 1, prepare: false });
    try {
      const vector = await embed(question.query);
      const literal = "[" + vector.join(",") + "]";
      const rows = await db.begin(async (tx) => {
        await tx.unsafe("SELECT set_config('app.tenant_id',$1,true)", [question.org]);
        return tx.unsafe(
          "SELECT document_id,line,content,(1-(embedding <=> $1::vector))::float8 AS similarity FROM policy_passages WHERE org_id=$2 ORDER BY embedding <=> $1::vector LIMIT 3",
          [literal, question.org],
        );
      }) as Array<{ document_id: string; line: number; similarity: number }>;
      const expected = question.expected;
      if (expected === "abstain") {
        if (!rows.length || Number(rows[0].similarity) < threshold) abstained++;
      } else if (rows.some((row) => row.document_id === expected.document && row.line === expected.line)) found++;
    } finally { await db.end(); }
  }
}
const foundRate = found / answered.length;
const abstainRate = abstained / abstainQuestions.length;
console.log(JSON.stringify({
  mode, threshold,
  foundInTopThree: { correct: found, total: answered.length, rate: foundRate },
  correctAbstentions: { correct: abstained, total: abstainQuestions.length, rate: abstainRate },
}, null, 2));
if (found !== answered.length || abstained !== abstainQuestions.length) process.exitCode = 1;
