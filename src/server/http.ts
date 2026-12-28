import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';
import { env } from './env';

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(b, { status, headers: { 'cache-control': 'no-store', ...headers } });
/** Shared across instances because the counter lives in Postgres. */
export async function limited(key: string, max: number, seconds: number) {
  const d = await db();
  const [r] = await d.q(`insert into rate_limits values ($1,1,now()+$2*interval '1 second') on conflict (key) do update set
    count=case when rate_limits.resets_at<now() then 1 else rate_limits.count+1 end, resets_at=case when rate_limits.resets_at<now() then excluded.resets_at else rate_limits.resets_at end returning count`, [key, seconds]);
  return r.count > max;
}
export const ip = (r: Request) => sha((r.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim()).slice(0, 16);
export const secretOk = (r: Request, secret: string) => {
  const got = (r.headers.get('authorization') ?? '').replace(/^Bearer /, ''); if (!secret || !got) return false;
  return timingSafeEqual(Buffer.from(sha(got)), Buffer.from(sha(secret)));
};
/** State-changing calls must come from this site. */
export const sameOrigin = (r: Request) => { const o = r.headers.get('origin'); return !!o && (o === env.appUrl || new URL(o).host === r.headers.get('host')); };

const COOKIE = 'bankscan_session';
export async function currentUser() {
  const c = (await cookies()).get(COOKIE)?.value; if (!c) return null;
  const [u] = await (await db()).q('select u.* from sessions s join users u on u.id=s.user_id where s.hash=$1 and s.expires_at > now()', [sha(c)]);
  return (u as { id: string; email: string; telegram_chat: string | null; telegram_code: string | null; include_unverified: boolean }) ?? null;
}
export async function startSession(email: string) {
  const d = await db();
  await d.q('insert into users (id,email,telegram_code) values ($1,$2,$3) on conflict (email) do nothing', [randomBytes(12).toString('hex'), email, randomBytes(12).toString('hex')]);
  const [u] = await d.q('select id from users where email=$1', [email]); const token = randomBytes(32).toString('base64url');
  await d.q("insert into sessions values ($1,$2,now()+interval '30 days')", [sha(token), u.id]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: env.appUrl.startsWith('https'), path: '/', maxAge: 30 * 86400 });
}
export async function endSession() { const j = await cookies(); const c = j.get(COOKIE)?.value; if (c) await (await db()).q('delete from sessions where hash=$1', [sha(c)]); j.delete(COOKIE); }
