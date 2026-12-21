import { createFileRoute } from "@tanstack/react-router";

// Private Moomoo page at /moomoo. Read-only. Tokens stay in HttpOnly cookies in the
// signed-in browser only, so other visitors never see your data. Nothing is stored on the server.
const API = "https://webapi.moomoo.com";

const readCookies = (req: Request) =>
  Object.fromEntries(
    (req.headers.get("cookie") ?? "").split(/;\s*/).filter(Boolean).map((c) => {
      const i = c.indexOf("=");
      return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))];
    }),
  ) as Record<string, string | undefined>;

const cookie = (name: string, value: string, seconds: number) =>
  `${name}=${encodeURIComponent(value)}; Path=/moomoo; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

const esc = (v: unknown) =>
  String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

function page(body: string, cookies: string[] = []) {
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  cookies.forEach((c) => headers.append("Set-Cookie", c));
  return new Response(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Moomoo</title>
<style>body{font:16px system-ui;background:#0b0f17;color:#e8edf5;max-width:560px;margin:auto;padding:20px}a{color:#7ab8ff}
input,button{font:inherit;padding:8px}table{width:100%;border-collapse:collapse}td{padding:6px;border-bottom:1px solid #243}
.up{color:#3ddc84}.down{color:#ff6b6b}pre{white-space:pre-wrap;font-size:12px}</style>${body}<p><a href="/flow">Back to Flow</a></p>`,
    { headers },
  );
}

async function token(form: Record<string, string>) {
  const res = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
  });
  const data = (await res.json()) as { access_token?: string; refresh_token?: string };
  if (!data.access_token) throw new Error(`Moomoo sign-in failed: ${JSON.stringify(data)}`);
  return data;
}

async function get(path: string, access: string) {
  const res = await fetch(`${API}/api/v1.0/quote/${path}`, { headers: { Authorization: `Bearer ${access}` } });
  return (await res.json()) as { data?: Record<string, unknown>; [k: string]: unknown };
}

async function handle(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const redirect = `https://${host}/moomoo`;
  const jar = readCookies(request);

  if (url.searchParams.has("logout")) {
    return page("<p>Disconnected.</p><a href='/moomoo'>Connect again</a>", [cookie("mm_a", "", 0), cookie("mm_r", "", 0), cookie("mm_c", "", 0)]);
  }

  // Step 1: register this app with Moomoo and send you to their sign-in page.
  if (url.searchParams.has("connect")) {
    const reg = await fetch(`${API}/oauth2/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        redirect_uris: [redirect],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        client_name: "Moonwatch",
      }),
    });
    const client = (await reg.json()) as { client_id?: string };
    if (!client.client_id) return page(`<p>Moomoo refused to register the app:</p><pre>${esc(JSON.stringify(client))}</pre>`);
    const verifier = random();
    const state = random();
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const query = new URLSearchParams({
      client_id: client.client_id, redirect_uri: redirect, response_type: "code", scope: "quote:read",
      state, code_challenge: challenge, code_challenge_method: "S256",
    });
    const headers = new Headers({ Location: `${API}/oauth2/authorize/confirm?${query}` });
    headers.append("Set-Cookie", cookie("mm_c", client.client_id, 1209600));
    headers.append("Set-Cookie", cookie("mm_v", `${state}.${verifier}`, 600));
    return new Response(null, { status: 302, headers });
  }
