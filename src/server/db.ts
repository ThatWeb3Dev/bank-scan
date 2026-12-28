import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { env } from './env';
import { BANKS } from '../lib/seed/banks';
import { INCIDENTS } from '../lib/seed/incidents';
import { ARTICLES } from '../lib/seed/articles';
import { SOURCES } from './sources';
import type { Incident } from '../lib/types';

type Row = Record<string, any>;
export interface Db { q<T = Row>(sql: string, params?: unknown[]): Promise<T[]>; exec(sql: string): Promise<void>; tx<T>(f: (d: Db) => Promise<T>): Promise<T> }

async function open(): Promise<Db> {
  if (env.databaseUrl) {
    const { default: pg } = await import('pg');
    pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());
    const pool = new pg.Pool({ connectionString: env.databaseUrl, max: 5 });
    const wrap = (c: { query: (s: string, p?: any[]) => Promise<{ rows: any[] }> }): Db => ({
      q: async (s, p) => (await c.query(s, p as any[])).rows,
      exec: async (s) => { await c.query(s); },
      tx: async (f) => {
        const k = await pool.connect();
        try { await k.query('begin'); const r = await f(wrap(k as any)); await k.query('commit'); return r; }
        catch (e) { await k.query('rollback'); throw e; } finally { k.release(); }
      },
    });
    return wrap(pool as any);
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const mem = env.ephemeral || env.dataDir.startsWith('memory');
  if (!mem) mkdirSync(path.resolve(env.dataDir), { recursive: true });
  const lite = new PGlite(mem ? 'memory://' : path.resolve(env.dataDir), { parsers: { 1184: (v: string) => new Date(v).toISOString() } });
  const wrap = (c: any): Db => ({
    q: async (s, p) => (await c.query(s, p)).rows, exec: async (s) => { await c.exec(s); },
    tx: (f) => ('transaction' in c ? c.transaction((t: any) => f(wrap(t))) : f(wrap(c))),
  });
  return wrap(lite);
}

const g = globalThis as unknown as { __bankScanDb?: Promise<Db> };
/** One connection per process, migrated and seeded on first use. */
export const db = () => (g.__bankScanDb ??= (async () => { const d = await open(); await migrate(d); return d; })().catch((e) => { g.__bankScanDb = undefined; throw e; }));

export async function migrate(d: Db) {
  await d.exec(readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8'));
  await d.tx(async (t) => {
    for (const b of BANKS)
      await t.q(`insert into banks (id,name,short,type,hq,lat,lng,aliases) values ($1,$2,$3,$4,$5,$6,$7,$8)
        on conflict (id) do update set name=excluded.name, short=excluded.short, type=excluded.type, hq=excluded.hq, lat=excluded.lat, lng=excluded.lng, aliases=excluded.aliases`,
        [b.id, b.name, b.short, b.type, b.hq, b.lat, b.lng, JSON.stringify(b.aliases ?? [])]);
    for (const s of SOURCES)
      await t.q(`insert into sources (id,name,kind,method,url,reliability,enabled) values ($1,$2,$3,$4,$5,$6,$7)
        on conflict (id) do update set name=excluded.name, kind=excluded.kind, method=excluded.method, url=excluded.url, reliability=excluded.reliability, enabled=excluded.enabled`,
        [s.id, s.name, s.kind, s.method, s.url, s.reliability, s.enabled]);
    // Reviewed records are inserted once. Later edits in the database are never overwritten.
    const have = new Set((await t.q<{ id: string }>('select id from incidents')).map((r) => r.id));
    for (const i of INCIDENTS) if (!have.has(i.id)) await insertIncident(t, i);
    for (const a of ARTICLES)
      await t.q(`insert into articles (id,url,title,publisher,kind,topic,published_at,added_at,banks,summary,incident_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict do nothing`,
        [a.id, a.url, a.title, a.publisher, a.kind, a.topic, a.published, a.added, JSON.stringify(a.banks), a.summary ?? null, a.incident_id ?? null]);
  });
}

export async function insertIncident(t: Db, i: Incident) {
  await t.q(`insert into incidents (id,title,category,severity,verification,status,malicious,occurred,occurred_end,reported,resolved,summary,impact,latest,loss_crore,loss_note,location,origin,added_at,updated_at)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
    [i.id, i.title, i.category, i.severity, i.verification, i.status, i.malicious, i.occurred, i.occurred_end ?? null, i.reported, i.resolved ?? null, i.summary, i.impact, i.latest ?? null, i.loss_crore ?? null, i.loss_note ?? null, i.location ? JSON.stringify(i.location) : null, i.origin, i.added, i.updated]);
  for (const [n, b] of i.banks.entries()) await t.q('insert into incident_banks values ($1,$2,$3)', [i.id, b, n]);
  for (const [n, s] of i.sources.entries())
    await t.q('insert into incident_sources (incident_id,position,publisher,title,url,kind,published) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing', [i.id, n, s.publisher, s.title, s.url, s.kind, s.published ?? null]);
  const src = (n?: number) => (n === undefined ? null : i.sources[n]?.url ?? null);
  for (const x of i.timeline) await t.q('insert into incident_updates (incident_id,date,text,source_url,recorded_at) values ($1,$2,$3,$4,$5)', [i.id, x.date, x.text, src(x.src), i.added]);
  for (const o of i.official) await t.q('insert into official_statements (incident_id,by_whom,text,date,source_url) values ($1,$2,$3,$4,$5)', [i.id, o.by, o.text, o.date, src(o.src)]);
  for (const s of new Set(i.services)) await t.q('insert into affected_services values ($1,$2)', [i.id, s]);
  for (const e of i.entities) await t.q('insert into incident_entities values ($1,$2,$3,$4) on conflict do nothing', [i.id, e.name, e.type, e.relation]);
}
