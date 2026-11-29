import { connect as tlsConnect } from "node:tls";
import * as ipaddr from "ipaddr.js";

interface DnsAnswer { type?: number; data?: string }
interface DnsJson { Status?: number; Answer?: DnsAnswer[] }

const DNS_ENDPOINT = "https://cloudflare-dns.com/dns-query";
const MAX_RESPONSE_BYTES = 100 * 1024;
const ALLOWED_REQUEST_HEADERS = new Set([
  "accept", "if-modified-since", "if-none-match", "cache-control", "user-agent",
]);

function normalizedHostname(hostname: string): string {
  return hostname.replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "").toLowerCase();
}

function isSpecialUseHostname(hostname: string): boolean {
  const host = normalizedHostname(hostname);
  return [".localhost", ".local", ".internal", ".test", ".example", ".invalid", ".onion", ".home.arpa", ".arpa"]
    .some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
}

/** Only globally routable unicast addresses are acceptable egress targets. */
export function isPublicIp(address: string): boolean {
  try { return ipaddr.parse(address).range() === "unicast"; }
  catch { return false; }
}

export function assertNoRedirect(response: Response): void {
  if (response.status >= 300 && response.status < 400) {
    throw new Error("DNS-over-HTTPS resolver attempted a redirect (HTTP " + response.status + ").");
  }
}

async function resolveDns(hostname: string, type: "A" | "AAAA", signal: AbortSignal): Promise<DnsJson> {
  const url = new URL(DNS_ENDPOINT);
  url.searchParams.set("name", hostname);
  url.searchParams.set("type", type);
  const response = await fetch(url, {
    method: "GET",
    headers: { accept: "application/dns-json" },
    redirect: "manual",
    signal,
  });
  assertNoRedirect(response);
  if (!response.ok) throw new Error("DNS-over-HTTPS resolver returned HTTP " + response.status + ".");
  return await response.json() as DnsJson;
}

async function resolvePublicAddresses(hostname: string, signal: AbortSignal): Promise<string[]> {
  const host = normalizedHostname(hostname);
  if (isSpecialUseHostname(host)) throw new Error("CIMD metadata host uses a reserved local or special-use domain.");

  if (ipaddr.isValid(host)) {
    if (!isPublicIp(host)) throw new Error("CIMD metadata host is not a public unicast IP address.");
    return [host];
  }

  const [a, aaaa] = await Promise.all([resolveDns(host, "A", signal), resolveDns(host, "AAAA", signal)]);
  const answers = [...(a.Answer ?? []), ...(aaaa.Answer ?? [])];

  for (const answer of answers) {
    if (answer.type === 5 && answer.data && isSpecialUseHostname(answer.data)) {
      throw new Error("CIMD metadata hostname aliases a reserved special-use domain.");
    }
  }

  const addresses = [...new Set(answers
    .filter((answer) => answer.type === 1 || answer.type === 28)
    .map((answer) => answer.data ?? "")
    .filter(Boolean))];

  if (!addresses.length) throw new Error("CIMD metadata hostname did not resolve to an A or AAAA address.");
  if ([a.Status, aaaa.Status].some((status) => status !== undefined && status !== 0 && status !== 3)) {
    throw new Error("CIMD metadata DNS resolution failed.");
  }
  if (addresses.some((address) => !isPublicIp(address))) {
    throw new Error("CIMD metadata hostname resolved to a non-public or special-use address.");
  }
  return addresses;
}

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, start = 0): number {
  outer: for (let i = start; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return result;
}

function decodeChunked(body: Uint8Array): Uint8Array {
  const crlf = new Uint8Array([13, 10]);
  const decoder = new TextDecoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  while (offset < body.length) {
    const lineEnd = indexOfBytes(body, crlf, offset);
    if (lineEnd < 0) throw new Error("Malformed chunked CIMD response.");
    const sizeText = decoder.decode(body.subarray(offset, lineEnd)).split(";")[0].trim();
    const size = Number.parseInt(sizeText, 16);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error("Malformed chunk size in CIMD response.");
    offset = lineEnd + 2;
    if (size === 0) break;
    if (offset + size + 2 > body.length) throw new Error("Truncated chunked CIMD response.");
    chunks.push(body.slice(offset, offset + size));
    offset += size;
    if (body[offset] !== 13 || body[offset + 1] !== 10) throw new Error("Malformed chunk terminator.");
    offset += 2;
  }
  return concatBytes(chunks);
}

function parseHttpResponse(raw: Uint8Array, method: string): Response {
  const separator = new Uint8Array([13, 10, 13, 10]);
  const headerEnd = indexOfBytes(raw, separator);
  if (headerEnd < 0 || headerEnd > 16 * 1024) throw new Error("Invalid or oversized HTTP headers from CIMD host.");

  const headerText = new TextDecoder().decode(raw.subarray(0, headerEnd));
  const [statusLine, ...headerLines] = headerText.split("\r\n");
  const match = /^HTTP\/1\.[01] (\d{3})(?: (.*))?$/.exec(statusLine ?? "");
  if (!match) throw new Error("Invalid HTTP status line from CIMD host.");

  const status = Number(match[1]);
  const statusText = match[2] ?? "";
  const headers = new Headers();
  for (const line of headerLines) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    try { headers.append(line.slice(0, colon).trim(), line.slice(colon + 1).trim()); }
    catch { /* ignore malformed optional headers */ }
  }

  if (headers.has("content-encoding") && headers.get("content-encoding")?.toLowerCase() !== "identity") {
    throw new Error("CIMD host returned an unsupported content encoding.");
  }

  let body: Uint8Array<ArrayBufferLike> = raw.slice(headerEnd + 4);
  const transferEncoding = headers.get("transfer-encoding")?.toLowerCase() ?? "";
  if (transferEncoding.split(",").map((value) => value.trim()).includes("chunked")) {
    body = decodeChunked(body);
  } else {
    const contentLength = headers.get("content-length");
    if (contentLength !== null) {
      const expected = Number(contentLength);
      if (!Number.isSafeInteger(expected) || expected < 0 || body.length < expected) {
        throw new Error("Invalid or truncated Content-Length in CIMD response.");
      }
      body = body.slice(0, expected);
    }
  }

  headers.delete("transfer-encoding");
  headers.delete("connection");
  headers.delete("keep-alive");
  headers.delete("content-encoding");
  const noBody = method === "HEAD" || status === 204 || status === 205 || status === 304;
  if (noBody) {
    headers.delete("content-length");
    return new Response(null, { status, statusText, headers });
  }
  headers.set("content-length", String(body.byteLength));
  return new Response(new Uint8Array(body), { status, statusText, headers });
}

async function fetchPinnedAddress(url: URL, address: string, request: Request): Promise<Response> {
  const hostname = normalizedHostname(url.hostname);
  const tlsOptions = {
    host: address,
    port: 443,
    servername: ipaddr.isValid(hostname) ? undefined : hostname,
    rejectUnauthorized: true,
    ALPNProtocols: ["http/1.1"],
  };
  const socket = tlsConnect(tlsOptions);
  const abort = () => socket.destroy(new Error("CIMD request aborted."));
  request.signal.addEventListener("abort", abort, { once: true });

  try {
    await new Promise<void>((resolve, reject) => {
      socket.once("error", reject);
      socket.once("secureConnect", () => {
        if (!socket.authorized) {
          reject(new Error("CIMD TLS certificate verification failed: " + String(socket.authorizationError ?? "unknown error")));
          return;
        }
        resolve();
      });
    });

    const headers = new Headers({
      host: url.host,
      connection: "close",
      "accept-encoding": "identity",
      "user-agent": "learn-mcp-step-04-cimd/1.0",
    });
    for (const [name, value] of request.headers) {
      if (ALLOWED_REQUEST_HEADERS.has(name.toLowerCase())) headers.set(name, value);
    }
    const requestLines = [request.method + " " + url.pathname + url.search + " HTTP/1.1"];
    for (const [name, value] of headers) requestLines.push(name + ": " + value);

    const raw = await new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let total = 0;
      socket.on("data", (chunk: Uint8Array) => {
        total += chunk.byteLength;
        if (total > MAX_RESPONSE_BYTES) {
          socket.destroy(new Error("CIMD response exceeded the transport size limit."));
          reject(new Error("CIMD response exceeded the transport size limit."));
          return;
        }
        chunks.push(new Uint8Array(chunk));
      });
      socket.once("end", () => resolve(concatBytes(chunks)));
      socket.once("error", reject);
      socket.end(requestLines.join("\r\n") + "\r\n\r\n");
    });

    return parseHttpResponse(raw, request.method);
  } finally {
    request.signal.removeEventListener("abort", abort);
    socket.destroy();
  }
}

/**
 * Worker CIMD transport: resolve once via a fixed DoH resolver, reject every
 * non-public DNS answer, then connect to the approved IP with original-host
 * TLS verification. Redirects are returned, never followed.
 */
export async function fetchClientMetadataResource(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error("CIMD metadata requests must use credential-free HTTPS URLs without fragments.");
  }
  if (url.port && url.port !== "443") throw new Error("CIMD metadata transport only permits HTTPS port 443.");
  if (request.method !== "GET" && request.method !== "HEAD") throw new Error("CIMD metadata transport permits only GET and HEAD.");
  if (request.signal.aborted) throw request.signal.reason ?? new Error("CIMD request aborted.");

  const addresses = await resolvePublicAddresses(url.hostname, request.signal);
  let lastError: unknown;
  for (const address of addresses) {
    if (request.signal.aborted) throw request.signal.reason ?? new Error("CIMD request aborted.");
    try { return await fetchPinnedAddress(url, address, request); }
    catch (error) { lastError = error; }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to connect to a validated CIMD metadata address.");
}
