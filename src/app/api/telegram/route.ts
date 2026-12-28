import { db } from '@/server/db';
import { env } from '@/server/env';
import { json } from '@/server/http';
import { sendTelegram } from '@/server/notify';
/** Telegram webhook. Links a chat to an account through the code in the t.me deep link. */
export async function POST(req: Request) {
  if (!env.telegramSecret || req.headers.get('x-telegram-bot-api-secret-token') !== env.telegramSecret) return json({ error: 'Unauthorised' }, 401);
  const m = ((await req.json().catch(() => null)) as any)?.message; const chat = m?.chat?.id; const text = String(m?.text ?? ''); if (!chat) return json({ ok: true });
  const d = await db(); const code = text.match(/^\/start ([a-f0-9]{24})$/)?.[1];
  if (code) { const r = await d.q('update users set telegram_chat=$2 where telegram_code=$1 returning id', [code, String(chat)]); await sendTelegram(String(chat), r.length ? 'Bank Scan alerts are linked to this chat. Send /stop to unlink.' : 'That link is not valid. Open it again from the Alerts page.').catch(() => {}); }
  else if (text === '/stop') { await d.q('update users set telegram_chat=null where telegram_chat=$1', [String(chat)]); await sendTelegram(String(chat), 'Alerts to this chat are off.').catch(() => {}); }
  return json({ ok: true });
}
