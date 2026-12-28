import { env } from '@/server/env';
import { json, secretOk } from '@/server/http';
import { ingest } from '@/server/ingest';
import { flush, queueDigest } from '@/server/notify';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
/** GET /api/cron?job=ingest|daily|weekly with "Authorization: Bearer CRON_SECRET". */
export async function GET(req: Request) {
  if (!secretOk(req, env.cronSecret)) return json({ error: 'Unauthorised' }, 401);
  const job = new URL(req.url).searchParams.get('job') ?? 'ingest';
  if (job === 'ingest') return json((await ingest()) ?? { skipped: 'A run is already in progress' });
  if (job === 'daily' || job === 'weekly') { const queued = await queueDigest(job); await flush(); return json({ queued }); }
  return json({ error: 'Unknown job' }, 400);
}
