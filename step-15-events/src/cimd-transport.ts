import * as ipaddr from "ipaddr.js";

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

/** Only globally routable unicast addresses are acceptable literal IP targets. */
export function isPublicIp(address: string): boolean {
  try { return ipaddr.parse(address).range() === "unicast"; }
  catch { return false; }
}

export function assertNoRedirect(response: Response, source = "CIMD metadata host"): void {
  if (response.status >= 300 && response.status < 400) {
    throw new Error(source + " attempted a redirect (HTTP " + response.status + ").");
  }
}

/**
 * Fetch a public OAuth client-metadata document.
 *
 * Keep this path to one outbound HTTPS request. The previous implementation
 * performed two additional DNS-over-HTTPS requests (A and AAAA) before every
 * metadata fetch. That made the OAuth authorization request exceed clients'
 * strict five-second CIMD deadline, particularly on a cold Worker isolate.
 *
 * Cloudflare's outbound Fetch proxy is the network security boundary: it
 * validates the resolved destination and rejects private/internal egress.
 * We additionally reject special-use hostnames and non-public literal IPs
 * before making the request. Redirects are never followed, so a response
 * cannot redirect the fetch to a second destination.
 */
export async function fetchClientMetadataResource(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, { ...init, redirect: "manual" });
  const url = new URL(request.url);
  const host = normalizedHostname(url.hostname);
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
    if (isSpecialUseHostname(host)) throw new Error("CIMD metadata host uses a reserved local or special-use domain.");
    if (ipaddr.isValid(host) && !isPublicIp(host)) {
      throw new Error("CIMD metadata host is not a public unicast IP address.");
    }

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
