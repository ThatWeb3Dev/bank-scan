import { z } from 'zod';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { currentUser, json, sameOrigin } from '@/server/http';
import { TOPICS } from '@/server/notify';
export const dynamic = 'force-dynamic';
export async function GET() {
  const channels = { email: !!(env.resendKey && env.mailFrom), telegram: !!(env.telegramToken && env.telegramBot) };
  const u = await currentUser(); if (!u) return json({ user: null, channels });
  const d = await db();
  const [subs, watch] = await Promise.all([d.q('select topic, channel from subscriptions where user_id=$1', [u.id]), d.q('select bank_id from watchlists where user_id=$1', [u.id])]);
  return json({ user: { email: u.email, telegram: !!u.telegram_chat, include_unverified: u.include_unverified }, telegram_link: channels.telegram ? `https://t.me/${env.telegramBot}?start=${u.telegram_code}` : null, channels, subscriptions: subs, watchlist: watch.map((w) => w.bank_id) });
}
const Body = z.object({ subscriptions: z.array(z.object({ topic: z.string().max(40), channel: z.enum(['email', 'telegram']) })).max(200), watchlist: z.array(z.string().max(40)).max(100), include_unverified: z.boolean() });
export async function PUT(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'Cross-site request refused' }, 403);
  const u = await currentUser(); if (!u) return json({ error: 'Sign in first.' }, 401);
  const p = Body.safeParse(await req.json().catch(() => null)); if (!p.success) return json({ error: 'Those settings could not be read.' }, 400);
  const d = await db(); const banks = new Set((await d.q('select id from banks')).map((b) => b.id));
  await d.tx(async (t) => {
    await t.q('delete from subscriptions where user_id=$1', [u.id]); await t.q('delete from watchlists where user_id=$1', [u.id]);
    for (const s of p.data.subscriptions) if ((TOPICS as readonly string[]).includes(s.topic) || (s.topic.startsWith('bank:') && banks.has(s.topic.slice(5)))) await t.q('insert into subscriptions values ($1,$2,$3) on conflict do nothing', [u.id, s.topic, s.channel]);
    for (const b of p.data.watchlist) if (banks.has(b)) await t.q('insert into watchlists values ($1,$2) on conflict do nothing', [u.id, b]);
    await t.q('update users set include_unverified=$2 where id=$1', [u.id, p.data.include_unverified]);
  });
  return json({ ok: true });
}
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'Cross-site request refused' }, 403);
  const u = await currentUser(); if (!u) return json({ error: 'Sign in first.' }, 401);
  await (await db()).q('delete from users where id=$1', [u.id]); return json({ ok: true });
}
