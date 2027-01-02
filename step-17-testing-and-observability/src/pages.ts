import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { auth } from "./auth";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

/**
 * Rebuild Better Auth's signed OAuth query from the parameter-name allowlist
 * carried in repeated `ba_param` values. Keeping only `sig` and `ba_param`
 * drops the actual authorization fields (including `exp`) and guarantees
 * invalid_signature when sign-in or consent resumes the flow.
 */
export function signedOAuthQuery(request: Request): string | null {
  const params = new URL(request.url).searchParams;
  if (!params.has("sig")) return null;
  const signedNames = new Set(params.getAll("ba_param"));
  if (!signedNames.size) return null;
  const signed = new URLSearchParams();
  for (const [key, value] of params.entries()) {
    if (key === "sig" || key === "ba_param" || signedNames.has(key)) {
      signed.append(key, value);
    }
  }
  const query = signed.toString();
  return query || null;
}

async function verifiedOAuthQuery(request: Request): Promise<URLSearchParams | null> {
  const query = signedOAuthQuery(request);
  if (!query) return null;
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(query, secret))) return null;
  return new URLSearchParams(query);
}

function html(body: string): Response {
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stockroom · Learn MCP</title>
<style>
:root{color-scheme:light;font-family:system-ui,sans-serif;background:#f5f7fb;color:#172033}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box}
main{width:min(100%,440px);background:#fff;border:1px solid #dce3ee;border-radius:16px;padding:28px;box-shadow:0 12px 36px #17203312}
h1{font-size:1.35rem;margin:0 0 8px}p{color:#526078;line-height:1.5}
label{display:block;font-size:.9rem;font-weight:600;margin:14px 0 6px}
input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}
button{width:100%;padding:12px;margin-top:16px;border:0;border-radius:8px;background:#1d4ed8;color:white;font:inherit;font-weight:650;cursor:pointer}
button.secondary{background:#e8edf5;color:#172033}
#status{min-height:1.5em;margin-top:12px;color:#b42318}
ul{padding-left:20px;color:#334155}
</style></head><body><main>${body}</main></body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export function clientDisplayHost(clientId: string): string {
  try {
    return new URL(clientId).host || clientId;
  } catch {
    // OAuth DCR client IDs are opaque identifiers; only CIMD IDs are URLs.
    return clientId;
  }
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function renderSignIn(request: Request): Response {
  const oauthQuery = signedOAuthQuery(request);
  if (!oauthQuery) return html("<h1>Sign in</h1><p>Open this page from your MCP connector to continue authorization.</p>");
  return html(`<h1>Sign in to Stockroom</h1><p>Use your account to authorize this MCP connection.</p>
<form id="form"><label for="email">Email</label><input id="email" type="email" autocomplete="username" required>
<label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required>
<button type="submit">Sign in</button></form>
<p>New here? <a href="/sign-up?${oauthQuery}">Create an account</a>.</p><p>Signed in with the wrong account? <a href="/sign-out">Sign out and switch accounts</a>.</p><div id="status" role="status"></div>
<script>
const oauth_query=${safeJson(oauthQuery)};
document.querySelector("#form").addEventListener("submit",async(e)=>{e.preventDefault();const status=document.querySelector("#status");status.textContent="Signing in…";
try{const r=await fetch("/api/auth/sign-in/email",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({email:document.querySelector("#email").value,password:document.querySelector("#password").value,oauth_query})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"Sign-in failed");if(d.url){location.assign(d.url);return;}const next=await fetch("/api/auth/oauth2/continue",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({postLogin:true,oauth_query})});const n=await next.json();if(!next.ok||!n.url)throw new Error(n.message||"Could not resume authorization");location.assign(n.url);}catch(err){status.textContent=err.message||"Sign-in failed";}});
</script>`);
}

export function renderSignUp(request: Request): Response {
  const oauthQuery = signedOAuthQuery(request);
  if (!oauthQuery) return html("<h1>Create account</h1><p>Open this page from your MCP connector to continue authorization.</p>");
  return html(`<h1>Create your Stockroom account</h1><p>Your first sign-in creates a personal company workspace.</p>
<form id="form"><label for="name">Your name</label><input id="name" autocomplete="name" required>
<label for="email">Email</label><input id="email" type="email" autocomplete="username" required>
<label for="password">Password</label><input id="password" type="password" autocomplete="new-password" minlength="8" required>
<button type="submit">Create account</button></form><div id="status" role="status"></div>
<script>
const oauth_query=${safeJson(oauthQuery)};
document.querySelector("#form").addEventListener("submit",async(e)=>{e.preventDefault();const status=document.querySelector("#status");status.textContent="Creating account…";
try{const r=await fetch("/api/auth/sign-up/email",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({name:document.querySelector("#name").value,email:document.querySelector("#email").value,password:document.querySelector("#password").value,oauth_query})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"Sign-up failed");if(d.url){location.assign(d.url);return;}const next=await fetch("/api/auth/oauth2/continue",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({created:true,oauth_query})});const n=await next.json();if(!next.ok||!n.url)throw new Error(n.message||"Could not resume authorization");location.assign(n.url);}catch(err){status.textContent=err.message||"Sign-up failed";}});
</script>`);
}

export async function renderConsent(request: Request): Promise<Response> {
  const query = await verifiedOAuthQuery(request);
  if (!query) return html("<h1>Invalid authorization request</h1><p>The signed request is missing, invalid or expired. Return to your MCP client and try again.</p>");
  const clientId = query.get("client_id");
  if (!clientId) return html("<h1>Invalid authorization request</h1><p>No client identifier was supplied.</p>");
  try {
    const client = await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers: request.headers });
    const clientIdHost = clientDisplayHost(clientId);
    const redirectUri = query.get("redirect_uri") ?? "";
    let redirectHost = redirectUri;
    try { redirectHost = new URL(redirectUri).host || redirectUri; } catch { /* native URI */ }
    const scopes = (query.get("scope") ?? "").split(/\\s+/).filter(Boolean);
    const name = typeof client.client_name === "string" ? client.client_name : "This MCP client";
    const oauthQuery = signedOAuthQuery(request) ?? "";
    return html(`<h1>Authorize connection</h1><p><strong>${escapeHtml(name)}</strong> is requesting access to your Stockroom account.</p>
<p>Client ID host: <strong>${escapeHtml(clientIdHost)}</strong></p><p>Authorization will return to: <strong>${escapeHtml(redirectHost)}</strong></p>
<p>Requested permissions:</p><ul>${scopes.map((scope) => `<li>${escapeHtml(scope)}</li>`).join("")}</ul>
<p>Client-provided details are not independently verified. Approve only if you initiated this connection in Claude or ChatGPT.</p>
<button id="accept">Approve</button><button class="secondary" id="deny">Deny</button><div id="status" role="status"></div>
<script>
const oauth_query=${safeJson(oauthQuery)};
async function decide(accept){const status=document.querySelector("#status");status.textContent="Submitting…";try{const r=await fetch("/api/auth/oauth2/consent",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({accept,oauth_query})});const d=await r.json();if(!r.ok||!d.url)throw new Error(d.message||"Could not submit consent");location.assign(d.url);}catch(err){status.textContent=err.message||"Consent failed";}}
document.querySelector("#accept").addEventListener("click",()=>decide(true));document.querySelector("#deny").addEventListener("click",()=>decide(false));
</script>`);
  } catch {
    return html("<h1>Unable to verify client</h1><p>Sign in again from your MCP client. No authorization was granted.</p>");
  }
}

export async function renderOrganizationPicker(request: Request): Promise<Response> {
  const oauthQuery = signedOAuthQuery(request);
  if (!oauthQuery) return html("<h1>Invalid request</h1><p>Return to your MCP client and try again.</p>");
  try {
    const organizations = await auth.api.listOrganizations({ headers: request.headers });
    if (!organizations.length) return html("<h1>No company workspace</h1><p>Your account does not have a company membership. Contact the server administrator.</p>");
    return html(`<h1>Choose your company</h1><p>Select the company whose notes this MCP connection may access.</p>
<form id="form"><label for="organization">Company</label><select id="organization" style="width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:8px">${organizations.map((org) => `<option value="${escapeHtml(org.id)}">${escapeHtml(org.name)}</option>`).join("")}</select>
<button type="submit">Continue</button></form><p>Need a different login? <a href="/sign-out">Sign out and switch accounts</a>.</p><div id="status" role="status"></div>
<script>
const oauth_query=${safeJson(oauthQuery)};
document.querySelector("#form").addEventListener("submit",async(e)=>{e.preventDefault();const status=document.querySelector("#status");status.textContent="Selecting company…";try{const organizationId=document.querySelector("#organization").value;const set=await fetch("/api/auth/organization/set-active",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({organizationId})});const sd=await set.json();if(!set.ok)throw new Error(sd.message||"Could not select company");const r=await fetch("/api/auth/oauth2/continue",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({postLogin:true,oauth_query})});const d=await r.json();if(!r.ok||!d.url)throw new Error(d.message||"Could not continue authorization");location.assign(d.url);}catch(err){status.textContent=err.message||"Selection failed";}});
</script>`);
  } catch {
    return html("<h1>Sign-in required</h1><p>Please return to your MCP client and sign in again.</p>");
  }
}

/** Explicitly end only the Stockroom browser session; AI-vendor sessions are untouched. */
export function renderSignOut(): Response {
  return html(`<h1>Sign out of Stockroom</h1><p>This signs out only the Learn MCP browser session. It does not sign you out of Claude or ChatGPT, and it does not remove their existing connector tokens.</p>
<button id="signout">Sign out of this browser session</button><div id="status" role="status"></div>
<script>
document.querySelector("#signout").addEventListener("click",async()=>{const status=document.querySelector("#status");status.textContent="Signing out…";try{const r=await fetch("/api/auth/sign-out",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({})});if(!r.ok)throw new Error("Sign-out failed. Try clearing this site's cookies in your browser settings.");status.textContent="Signed out of Stockroom in this browser. Return to Claude or ChatGPT, remove the existing Learn MCP connection there, then add it again to create/sign in with the second account.";}catch(err){status.textContent=err.message||"Sign-out failed";}});
</script>`);
}
