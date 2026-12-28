import { snapshot } from '@/server/repo';
import { json } from '@/server/http';
import { after } from 'next/server';
import { env } from '@/server/env';
import { ingest } from '@/server/ingest';
import { db } from '@/server/db';
export const maxDuration = 120;
export const dynamic = 'force-dynamic';
let cache: { at: number; body: Awaited<ReturnType<typeof snapshot>> } | null = null;
/** Serverless hosts keep no timer running, so a visit refreshes the feeds when they are due. The lock stops overlap. */
async function refreshIfDue() {
  const [r] = await (await db()).q('select max(started_at) as at from ingest_runs');
  if (r?.at && Date.now() - new Date(r.at).getTime() < env.minutes * 60_000) return;
  await ingest(console.log, env.ephemeral ? 11_000 : undefined); cache = null;
}
export async function GET() {
  if (env.ephemeral) {
    // Each server instance has its own memory, so read the feeds first and let the CDN hand everyone the same copy.
    await refreshIfDue().catch((e) => console.error('[refresh]', e));
    const body = await snapshot();
    return json(body, 200, { 'cache-control': body.last_sync ? `public, max-age=0, s-maxage=${env.minutes * 60}, stale-while-revalidate=86400` : 'no-store' });
  }
  if (env.serverless) after(() => refreshIfDue().catch((e) => console.error('[refresh]', e)));
  if (!cache || Date.now() - cache.at > 5000) cache = { at: Date.now(), body: await snapshot() };
  return json(cache.body, 200, { 'cache-control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=30' });
}
