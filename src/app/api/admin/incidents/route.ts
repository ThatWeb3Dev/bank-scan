import { z } from 'zod';
import { db } from '@/server/db';
import { env } from '@/server/env';
import { json, secretOk } from '@/server/http';
const Body = z.object({
  id: z.string(), source_url: z.url(), note: z.string().min(3).max(300),
  set: z.object({ title: z.string().max(160), summary: z.string().max(1000), impact: z.string().max(1000), latest: z.string().max(500), severity: z.enum(['critical', 'high', 'medium', 'low']), verification: z.enum(['confirmed', 'reported', 'investigating', 'unverified', 'disputed']), status: z.enum(['new', 'ongoing', 'contained', 'resolved', 'unknown']), published: z.boolean(), origin: z.literal('curated') }).partial(),
});
/** Human review: correct, approve or withdraw a record. Every change is written to incident_updates. */
export async function PATCH(req: Request) {
  if (!secretOk(req, env.adminToken)) return json({ error: 'Unauthorised' }, 401);
  const p = Body.safeParse(await req.json().catch(() => null)); if (!p.success) return json({ error: p.error.issues }, 400);
  const { id, set, note, source_url } = p.data; const d = await db(); const [cur] = await d.q('select * from incidents where id=$1', [id]); if (!cur) return json({ error: 'No such incident' }, 404);
  const day = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  await d.tx(async (t) => {
    for (const [k, v] of Object.entries(set)) { await t.q(`update incidents set ${k}=$2, updated_at=now() where id=$1`, [id, v]); await t.q('insert into incident_updates (incident_id,date,text,source_url,field,old_value,new_value) values ($1,$2,$3,$4,$5,$6,$7)', [id, day, `Reviewer: ${note}`, source_url, k, String(cur[k]), String(v)]); }
    if (set.status === 'resolved') await t.q('update incidents set resolved=$2 where id=$1', [id, day]);
    await t.q('insert into events (type,incident_id) values ($1,$2)', [set.status === 'resolved' ? 'resolved' : 'update', id]);
  });
  return json({ ok: true });
}
