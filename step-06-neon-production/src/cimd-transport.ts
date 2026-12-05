import * as ipaddr from "ipaddr.js";

interface DnsAnswer { type?: number; data?: string }
interface DnsJson { Status?: number; Answer?: DnsAnswer[] }

const DNS_ENDPOINT = "https://cloudflare-dns.com/dns-query";
// Do not forward If-None-Match or If-Modified-Since: CIMD clients require
// a complete metadata document, while a 304 response contains no JSON body.
const ALLOWED_REQUEST_HEADERS = new Set([
  "accept", "cache-control", "user-agent",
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

export function assertNoRedirect(response: Response, source = "CIMD metadata host"): void {
  if (response.status >= 300 && response.status < 400) {
    throw new Error(source + " attempted a redirect (HTTP " + response.status + ").");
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
  assertNoRedirect(response, "DNS-over-HTTPS resolver");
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

/**
 * Cloudflare Workers cannot use raw TLS sockets for ordinary public HTTPS
 * origins (and may reject sockets to Cloudflare anycast IPs). Use the
 * platform HTTPS Fetch proxy, which enforces public-Internet egress, after
 * pre-validating DNS answers. Manual redirect mode prevents a second,
 * unchecked destination from being followed.
 *
 * The DNS check is defense in depth; the platform's outbound HTTP proxy is
 * the network boundary that rejects private/internal destinations. Workers
 * do not expose an API to pin fetch() to the validated IP while preserving
 * the original Host/SNI.
 */
export async function fetchClientMetadataResource(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, { ...init, redirect: "manual" });
  const url = new URL(request.url);
  const host = url.hostname;
  let stage = "request_validation";
  const startedAt = Date.now();
  const log = (outcome: "ok" | "error", details: Record<string, unknown> = {}) => {
    // Deliberately exclude URL paths/query strings, headers, bodies, tokens and auth codes.
    console.log(JSON.stringify({ event: "cimd_transport", outcome, stage, host, elapsedMs: Date.now() - startedAt, ...details }));
  };

  try {
    if (url.protocol !== "https:" || url.username || url.password || url.hash) {
      throw new Error("CIMD metadata requests must use credential-free HTTPS URLs without fragments.");
    }
    if (url.port && url.port !== "443") throw new Error("CIMD metadata transport only permits HTTPS port 443.");
    if (request.method !== "GET" && request.method !== "HEAD") throw new Error("CIMD metadata transport permits only GET and HEAD.");
    if (request.signal.aborted) throw request.signal.reason ?? new Error("CIMD request aborted.");

    stage = "dns_resolution";
    const addresses = await resolvePublicAddresses(url.hostname, request.signal);
    log("ok", { resolvedAddressCount: addresses.length });

    stage = "outbound_https";
    const headers = new Headers();
    for (const [name, value] of request.headers) {
      if (ALLOWED_REQUEST_HEADERS.has(name.toLowerCase())) headers.set(name, value);
    }
    // Force a complete representation; never permit a conditional 304 response.
    headers.set("cache-control", "no-cache");
    const outboundRequest = new Request(url, {
      method: request.method,
      headers,
      redirect: "manual",
      signal: request.signal,
    });
    const response = await fetch(outboundRequest);

    stage = "http_status";
    if (response.status >= 300 && response.status < 400) {
      log("error", { httpStatus: response.status, redirectBlocked: true });
      assertNoRedirect(response);
    }
    if (!response.ok) {
      log("error", { httpStatus: response.status });
      throw new Error("CIMD metadata host returned HTTP " + response.status + ".");
    }
    log("ok", { httpStatus: response.status, contentType: response.headers.get("content-type") });

    stage = "json_validation";
    if (request.method === "GET") {
      let validJson = false;
      let objectDocument = false;
      try {
        const parsed: unknown = await response.clone().json();
        validJson = true;
        objectDocument = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);
      } catch {
        // Do not log the response body; the CIMD library will report its own parse error.
      }
      log(validJson && objectDocument ? "ok" : "error", { validJson, objectDocument });
    }

    return response;
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    log("error", { errorName });
    throw error;
  }
}
