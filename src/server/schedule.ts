import { env } from './env';
import { ingest } from './ingest';
import { flush, queueDigest } from './notify';
/** In-process schedule for a long-running host. Digests go out from 08:00 IST; the dedupe key stops repeats. */
export function schedule() {
  const run = async () => {
    try {
      await ingest();
      const ist = new Date(Date.now() + 5.5 * 36e5);
      if (ist.getUTCHours() >= 8) { await queueDigest('daily'); if (ist.getUTCDay() === 1) await queueDigest('weekly'); await flush(); }
    } catch (e) { console.error('[schedule]', e); }
  };
  setTimeout(run, 3000); setInterval(run, env.minutes * 60_000);
  console.log(`[schedule] refreshing sources every ${env.minutes} minutes`);
}
