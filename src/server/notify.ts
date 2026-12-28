import { db } from './db';
import { env } from './env';
import { snapshot } from './repo';
import { briefing } from '../lib/briefing';
import { CATEGORY, SEVERITY, STATUS, VERIFICATION, fmtDate } from '../lib/labels';
import type { Article, Incident } from '../lib/types';
import { isDisruption } from '../lib/analytics';

export const TOPICS = ['critical', 'breach', 'rbi', 'ransomware', 'infra', 'resolved', 'daily', 'weekly'] as const;

/** Topics an event satisfies. A breach alert needs official confirmation, as the topic name promises. */
export function topicsFor(type: string, i: Incident | undefined, a: Article | undefined): string[] {
  if (!i) return a?.topic === 'regulator' ? ['rbi'] : [];
  const t = i.banks.map((b) => `bank:${b}`);
  if (i.severity === 'critical') t.push('critical');
  if ((i.category === 'data_breach' || i.category === 'vendor_breach') && i.verification === 'confirmed') t.push('breach');
  if (i.category === 'ransomware') t.push('ransomware');
  if (isDisruption(i)) t.push('infra');
  if (type === 'resolved') t.push('resolved');
  return t;
}

export async function queueAlerts() {
  const d = await db();
  const [cur] = await d.q("insert into rate_limits values ('cursor:alerts',(select coalesce(max(id),0) from events)::int,'2999-01-01') on conflict (key) do update set key=excluded.key returning count");
  const events = await d.q('select * from events where id > $1 order by id limit 500', [cur.count]);
  if (!events.length) return 0;
  const [s, subs] = await Promise.all([snapshot(), d.q('select s.*, u.include_unverified, u.telegram_chat from subscriptions s join users u on u.id=s.user_id')]);
  let n = 0;
  for (const e of events) {
    const i = s.incidents.find((x) => x.id === e.incident_id); const a = s.articles.find((x) => x.id === e.article_id);
    if (e.type === 'article' && a?.incident_id) continue;
    const topics = topicsFor(e.type, i, a); if (!topics.length) continue;
    const label = i ? `[${VERIFICATION[i.verification]}]` : '[Regulator news]';
    const who = i?.banks.map((b) => s.banks.find((x) => x.id === b)?.name ?? b).join(', ');
    const subject = i ? `${label} ${who}: ${i.title}` : `${label} ${a!.title}`;
    const body = i ? `${VERIFICATION[i.verification]}. ${SEVERITY[i.severity]} severity. ${CATEGORY[i.category]}. Status: ${STATUS[i.status].toLowerCase()}.\n\n${i.summary}\n\nReported ${fmtDate(i.reported)}. ${i.origin === 'curated' ? '' : 'This record was extracted automatically and has not been reviewed.'}\nSource: ${i.sources.at(-1)?.url}\nFull record: ${env.appUrl}/#incident-${i.id}`
      : `${a!.title}\n${a!.publisher}, ${fmtDate(a!.published)}\n${a!.url}`;
    for (const u of subs) {
      if (!topics.includes(u.topic)) continue;
      if (i && (i.verification === 'unverified' || i.verification === 'disputed') && !u.include_unverified) continue;
      if (u.channel === 'telegram' && !u.telegram_chat) continue;
      await d.q('insert into notifications (user_id,channel,dedupe,subject,body) values ($1,$2,$3,$4,$5) on conflict do nothing', [u.user_id, u.channel, `event:${e.id}`, subject, body]); n++;
    }
  }
  await d.q("update rate_limits set count=$1 where key='cursor:alerts'", [Number(events.at(-1)!.id)]);
  return n;
}

export async function queueDigest(kind: 'daily' | 'weekly') {
  const d = await db(); const now = Date.now(); const day = new Date(now + 5.5 * 36e5).toISOString().slice(0, 10);
  const s = await snapshot(); const text = briefing(s, now, kind === 'daily' ? 1 : 7);
  const plain = text.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1: $2').replace(/^#+ /gm, '');
  const subs = await d.q('select s.user_id, s.channel, u.telegram_chat from subscriptions s join users u on u.id=s.user_id where s.topic=$1', [kind]);
  for (const u of subs) if (u.channel !== 'telegram' || u.telegram_chat)
    await d.q('insert into notifications (user_id,channel,dedupe,subject,body) values ($1,$2,$3,$4,$5) on conflict do nothing', [u.user_id, u.channel, `${kind}:${day}`, `${kind === 'daily' ? 'Daily' : 'Weekly'} banking cyber briefing, ${fmtDate(day)}`, plain]);
  return subs.length;
}

export async function sendMail(to: string, subject: string, text: string) {
  if (!env.resendKey || !env.mailFrom) throw new Error('Email is not configured');
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.resendKey}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.mailFrom, to, subject, text }), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Resend HTTP ${r.status}`);
}
export async function sendTelegram(chat: string, text: string) {
  if (!env.telegramToken) throw new Error('Telegram is not configured');
  const r = await fetch(`https://api.telegram.org/bot${env.telegramToken}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true }), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Telegram HTTP ${r.status}`);
}

export async function flush() {
  const d = await db();
  const rows = await d.q("select n.*, u.email, u.telegram_chat from notifications n join users u on u.id=n.user_id where n.sent_at is null and n.attempts < 4 and n.created_at > now() - interval '2 days' order by n.id limit 100");
  for (const n of rows) {
    try {
      if (n.channel === 'email') await sendMail(n.email, n.subject, `${n.body}\n\nChange or stop these alerts: ${env.appUrl}/#alerts`); else await sendTelegram(n.telegram_chat, `${n.subject}\n\n${n.body}`);
      await d.q('update notifications set sent_at=now(), error=null where id=$1', [n.id]);
    } catch (e) { await d.q('update notifications set attempts=attempts+1, error=$2 where id=$1', [n.id, (e as Error).message.slice(0, 200)]); }
  }
}
