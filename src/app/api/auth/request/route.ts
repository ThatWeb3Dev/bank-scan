import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { ip, json, limited, sameOrigin, sha } from '@/server/http';
import { sendMail } from '@/server/notify';
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'Cross-site request refused' }, 403);
  if (env.ephemeral) return json({ error: 'Accounts need a database, which this deployment does not have yet.' }, 503);
  const p = z.object({ email: z.email().max(200) }).safeParse(await req.json().catch(() => null)); if (!p.success) return json({ error: 'Enter a valid email address.' }, 400);
  const email = p.data.email.toLowerCase();
  if ((await limited(`login:${ip(req)}`, 5, 900)) || (await limited(`login:${sha(email).slice(0, 16)}`, 3, 900))) return json({ error: 'Too many sign-in links requested. Try again in 15 minutes.' }, 429);
  const token = randomBytes(32).toString('base64url'); const d = await db();
  await d.q('delete from login_tokens where expires_at < now()'); await d.q("insert into login_tokens values ($1,$2,now()+interval '15 minutes')", [sha(token), email]);
  const link = `${env.appUrl}/api/auth/verify?token=${token}`;
  if (!env.resendKey) {
    if (env.prod && !env.appUrl.includes('localhost')) return json({ error: 'Email sign-in is not set up on this server.' }, 503);
    console.log(`\n[auth] No RESEND_API_KEY, so here is the sign-in link for ${email}:\n${link}\n`); return json({ ok: true, note: 'Email is not configured. The sign-in link was printed in the server console.' });
  }
  try { await sendMail(email, 'Your Bank Scan sign-in link', `Open this link within 15 minutes to sign in:\n${link}\n\nIf you did not ask for it, ignore this email.`); return json({ ok: true }); }
  catch (e) { console.error('[auth]', (e as Error).message); return json({ error: 'The sign-in email could not be sent. Try again shortly.' }, 502); }
}
