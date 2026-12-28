import type { Incident, Snapshot, SourceStatus } from '../lib/types';
import { BASELINE_REVIEWED } from '../lib/seed/incidents';
import { db } from './db';
import { env } from './env';

const group = (rows: any[], k = 'incident_id') => { const m = new Map<string, any[]>(); for (const r of rows) m.set(r[k], [...(m.get(r[k]) ?? []), r]); return m; };

export async function snapshot(): Promise<Snapshot> {
  const d = await db();
  const [banks, inc, ib, src, upd, off, svc, ent, arts, feeds, hist, run] = await Promise.all([
    d.q('select * from banks order by name'), d.q('select * from incidents where published order by reported desc, id desc'), d.q('select * from incident_banks order by position'),
    d.q('select * from incident_sources order by position'), d.q('select * from incident_updates order by date, id'), d.q('select * from official_statements order by id'),
    d.q('select * from affected_services'), d.q('select * from incident_entities'), d.q('select * from articles order by published_at desc limit 500'), d.q('select * from sources order by reliability desc, name'),
    d.q("select at, score from threat_index_history where at > now() - interval '180 days' order by at"), d.q('select finished_at from ingest_runs where sources_ok > 0 and finished_at is not null order by id desc limit 1'),
  ]);
  const B = group(ib), S = group(src), U = group(upd), O = group(off), V = group(svc), E = group(ent);
  const incidents: Incident[] = inc.map((r) => {
    const sources = (S.get(r.id) ?? []).map((s) => ({ publisher: s.publisher, title: s.title, url: s.url, kind: s.kind, published: s.published }));
    const at = (u: string | null) => { const n = sources.findIndex((s) => s.url === u); return n < 0 ? undefined : n; };
    return {
      id: r.id, title: r.title, category: r.category, severity: r.severity, verification: r.verification, status: r.status, malicious: r.malicious, occurred: r.occurred, occurred_end: r.occurred_end, reported: r.reported, resolved: r.resolved,
      added: r.added_at, updated: r.updated_at, summary: r.summary, impact: r.impact, latest: r.latest ?? undefined, loss_crore: r.loss_crore, loss_note: r.loss_note, location: r.location, origin: r.origin,
      banks: (B.get(r.id) ?? []).map((x) => x.bank_id), sources, services: (V.get(r.id) ?? []).map((x) => x.service), entities: (E.get(r.id) ?? []).map((x) => ({ name: x.name, type: x.type, relation: x.relation })),
      timeline: (U.get(r.id) ?? []).map((x) => ({ date: x.date, text: x.text, src: at(x.source_url) })), official: (O.get(r.id) ?? []).map((x) => ({ by: x.by_whom, text: x.text, date: x.date, src: at(x.source_url) ?? 0 })),
    };
  });
  return {
    mode: 'live', generated: new Date().toISOString(), last_sync: run[0]?.finished_at ?? null, baseline_reviewed: BASELINE_REVIEWED, ai_enabled: !!env.anthropicKey,
    banks: banks as any, incidents,
    articles: arts.map((a) => ({ id: a.id, title: a.title, publisher: a.publisher, url: a.url, published: a.published_at, added: a.added_at, kind: a.kind, topic: a.topic, incident_id: a.incident_id, banks: a.banks, summary: a.summary })),
    sources: feeds.map((s): SourceStatus => ({ id: s.id, name: s.name, kind: s.kind, method: s.method, url: s.url, enabled: s.enabled, last_success: s.last_success, last_attempt: s.last_attempt, last_error: s.last_error, items_seen: s.items_seen, items_kept: s.items_kept, reliability: s.reliability })),
    index_history: hist.map((h) => ({ at: h.at, score: h.score })),
  };
}
