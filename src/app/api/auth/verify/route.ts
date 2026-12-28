import { db } from '@/server/db';
import { env } from '@/server/env';
import { sha, startSession } from '@/server/http';
export const dynamic = 'force-dynamic';
const page = (body: string, status = 200) => new Response(`<!doctype html><meta name=viewport content="width=device-width"><title>Sign in to Bank Scan</title><body style="background:#000;color:#d7e6e4;font:18px/1.5 system-ui;display:grid;place-content:center;min-height:90vh;text-align:center">${body}`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
/** Mail scanners open links, so the token is only spent when the person presses the button. */
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get('token') ?? ''; if (!/^[\w-]{40,50}$/.test(t)) return page('<p>This sign-in link is not valid.</p>', 400);
  return page(`<form method=post><input type=hidden name=token value="${t}"><button style="font:inherit;background:#2ee6e0;color:#001312;border:0;padding:14px 28px;cursor:pointer">Sign in to Bank Scan</button></form>`);
}
export async function POST(req: Request) {
  const t = String((await req.formData()).get('token') ?? '');
  const [r] = await (await db()).q('delete from login_tokens where hash=$1 and expires_at > now() returning email', [sha(t)]);
  if (!r) return page(`<p>This link has expired or was already used.</p><p><a style="color:#2ee6e0" href="${env.appUrl}/#alerts">Ask for a new one</a></p>`, 400);
  await startSession(r.email); return new Response(null, { status: 303, headers: { location: `${env.appUrl}/#alerts` } });
}
