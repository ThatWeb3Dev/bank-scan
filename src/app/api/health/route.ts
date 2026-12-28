import { db } from '@/server/db';
import { json } from '@/server/http';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { const [r] = await (await db()).q("select (select count(*) from incidents)::int incidents, (select max(finished_at) from ingest_runs where sources_ok>0) last_sync, (select count(*) from sources where enabled and last_error is not null)::int failing_sources"); return json({ ok: true, ...r }); }
  catch { return json({ ok: false }, 503); }
}
