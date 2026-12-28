import { createHash, randomBytes } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import type { Bank, Incident, SourceRef, Status, Verification } from '../lib/types';
import { db, insertIncident, type Db } from './db';
import { SOURCES, host, tierOf, type Feed } from './sources';
import { extract, prefilter, severityFrom, type Extraction, type RawItem } from './extract';
import { snapshot } from './repo';
import { dataAsOf, threatIndex } from '../lib/analytics';
import { queueAlerts, flush } from './notify';

const UA = 'BankScanBot/1.0 (public banking incident tracker; reads syndicated feeds only)';
const MAX_BYTES = 6_000_000;

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const strip = (s: unknown) => String(s ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n) => ENT[n])
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim();
/** NSE writes "27-Dec-2026 20:12:27" and RBI omits the zone. Both are IST. */
export function parseDate(s: string): string | null {
  const t = strip(s); if (!t) return null;
  const nse = t.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})(?: (\d{2}:\d{2}:\d{2}))?$/);
  const z = nse ? `${nse[1]} ${nse[2]} ${nse[3]} ${nse[4] ?? '00:00:00'} +0530` : /(GMT|UTC|Z|[+-]\d{2}:?\d{2}|[A-Z]{3})$/.test(t) ? t.replace(/IST$/, '+0530') : `${t} +0530`;
  const d = new Date(z); return Number.isNaN(+d) ? null : d.toISOString();
}
const canonical = (u: string) => { try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return null; x.hash = ''; for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|cmpid)/i.test(k)) x.searchParams.delete(k); return x.toString(); } catch { return null; } };

const xml = new XMLParser({ ignoreAttributes: false, processEntities: false, htmlEntities: false, parseTagValue: false });
export function parseFeed(body: string, f: Feed): RawItem[] {
  if (f.method === 'gdelt') {
    const j = JSON.parse(body) as { articles?: { url: string; title: string; seendate: string; domain: string }[] };
    return (j.articles ?? []).flatMap((a) => {
      const url = canonical(a.url); const m = a.seendate.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/);
      return url && m ? [{ title: strip(a.title), text: '', url, publisher: a.domain, published: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00.000Z`, sourceId: f.id }] : [];
    });
  }
  const d = xml.parse(body); const items = [d?.rss?.channel?.item ?? d?.feed?.entry ?? []].flat();
  return items.flatMap((x: any): RawItem[] => {
    const link = typeof x.link === 'object' ? [x.link].flat().find((l: any) => l['@_rel'] !== 'self')?.['@_href'] : x.link;
    const url = canonical(strip(link || x.guid?.['#text'] || x.guid)); const published = parseDate(x.pubDate ?? x.published ?? x.updated ?? '');
    if (!url || !published) return [];
    const src = strip(x.source?.['#text'] ?? ''); let title = strip(x.title);
    if (src && title.endsWith(` - ${src}`)) title = title.slice(0, -src.length - 3);
    const text = strip(x.description ?? x.summary ?? '').slice(0, 2500);
    return [{ title, text: text === title ? '' : text, url, publisher: src || f.name.split(/,|:/)[0], published, sourceId: f.id }];
  });
}

async function pull(f: Feed, etag: string | null, until = Infinity, again = false): Promise<{ items: RawItem[]; etag: string | null }> {
  const r = await fetch(f.url, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/xml, application/json;q=0.9, */*;q=0.5', ...(etag ? { 'if-none-match': etag } : {}) }, signal: AbortSignal.timeout(Math.max(1, Math.min(12_000, until - Date.now()))) });
  if (r.status === 304) return { items: [] as RawItem[], etag };
  if (r.status === 429 && f.method === 'gdelt' && !again && until - Date.now() > 12_000) { await new Promise((k) => setTimeout(k, 7000)); return pull(f, etag, until, true); }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const body = await r.text(); if (body.length > MAX_BYTES) throw new Error('Feed is larger than the size limit');
  if (f.method === 'rss' && !/<(rss|feed)[\s>]/i.test(body.slice(0, 2000))) throw new Error('Response is not a feed');
  return { items: parseFeed(body, f), etag: r.headers.get('etag') };
}

const STOP = new Set('the a an of in on for to and or is are was were by with from at as after over into its it says said bank banks cyber india indian'.split(' '));
export const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N}. ]+/gu, ' ').split(/\s+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter((w) => w.length > 2 && !STOP.has(w)));
export const similarity = (a: string, b: string) => { const x = tokens(a), y = tokens(b); if (!x.size || !y.size) return 0; let n = 0; x.forEach((w) => y.has(w) && n++); return n / (x.size + y.size - n); };

/** Which existing incident, if any, does this item describe? */
export function matchIncident(x: Extraction, item: RawItem, all: Incident[]): Incident | null {
  const at = Date.parse(item.published); let best: { i: Incident; v: number } | null = null;
  for (const i of all) {
    if (!i.banks.some((b) => x.banks.includes(b))) continue;
    const last = Math.max(Date.parse(i.reported), ...i.timeline.map((t) => Date.parse(t.date)));
    const gap = (at - last) / 864e5; if (gap > 45 || at < Date.parse(i.reported) - 5 * 864e5) continue;
    const fam = (c: string) => (c === 'outage' || c === 'payment_infra' || c === 'ddos' ? 'service' : c === 'data_breach' || c === 'vendor_breach' || c === 'api_vulnerability' ? 'data' : 'access');
    const outage = i.category === 'outage' && x.category === 'outage';
    if (outage && gap > 2) continue; // separate outages are separate incidents
    const v = similarity(`${item.title} ${item.text}`, `${i.title} ${i.summary} ${i.impact} ${i.timeline.map((t) => t.text).join(' ')}`) + (x.category === i.category ? 0.25 : fam(x.category) === fam(i.category) ? 0.12 : 0) + Math.max(0, 0.1 - Math.max(0, gap) / 300);
    if (v >= 0.2 && (!best || v > best.v)) best = { i, v };
  }
  return best?.i ?? null;
}

/** Independent publishers are counted by site, so one outlet cannot corroborate itself. */
export function verificationFrom(sources: Pick<SourceRef, 'url' | 'kind'>[], x: { confirms: boolean; denies: boolean }): Verification {
  if (sources.some((s) => tierOf(s.url) === 'official') && !x.denies) return 'confirmed';
  if (x.denies) return 'disputed';
  const trusted = new Set(sources.filter((s) => tierOf(s.url) === 'trusted').map((s) => host(s.url)));
  if (x.confirms && trusted.size) return 'confirmed';
  if (trusted.size || new Set(sources.map((s) => host(s.url))).size >= 3) return 'reported';
  return 'unverified';
}

const event = (t: Db, type: string, incident: string | null, article: string | null) => t.q('insert into events (type,incident_id,article_id) values ($1,$2,$3)', [type, incident, article]);
async function change(t: Db, i: Incident, field: 'status' | 'verification' | 'severity', to: string, url: string, date: string) {
  await t.q(`update incidents set ${field}=$2, updated_at=now()${field === 'status' && to === 'resolved' ? ', resolved=$3' : ''} where id=$1`, field === 'status' && to === 'resolved' ? [i.id, to, date] : [i.id, to]);
  await t.q('insert into incident_updates (incident_id,date,text,source_url,field,old_value,new_value) values ($1,$2,$3,$4,$5,$6,$7)', [i.id, date, `${field[0].toUpperCase() + field.slice(1)} changed from ${i[field]} to ${to}.`, url, field, i[field], to]);
}

export async function process1(item: RawItem, x: Extraction, banks: Bank[], all: Incident[]): Promise<'article' | 'incident' | 'update' | 'skip'> {
  if (!x.relevant) return 'skip';
  const d = await db(); const tier = tierOf(item.url); const kind: SourceRef['kind'] = tier === 'official' ? 'official' : tier === 'trusted' ? 'press' : 'trade';
  const id = 'ART-' + createHash('sha256').update(item.url).digest('hex').slice(0, 12).toUpperCase(); const day = new Date(Date.parse(item.published) + 5.5 * 36e5).toISOString().slice(0, 10);
  return d.tx(async (t) => {
    const ins = await t.q(`insert into articles (id,url,title,publisher,kind,topic,published_at,banks,summary,source_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning id`,
      [id, item.url, item.title.slice(0, 300), item.publisher, kind, x.topic, item.published, JSON.stringify(x.banks), x.engine === 'ai' ? x.summary : null, item.sourceId]);
    if (!ins.length) return 'skip';
    await event(t, 'article', null, id);
    const specific = x.banks.length > 0 && x.banks.length <= 5 && (x.topic === 'incident' || x.topic === 'outage');
    const hit = specific ? matchIncident(x, item, all) : null;
    const src: SourceRef = { publisher: item.publisher, title: item.title.slice(0, 300), url: item.url, kind, published: day };
    if (hit) {
      await t.q('update articles set incident_id=$2 where id=$1', [id, hit.id]);
      await t.q('insert into incident_sources (incident_id,position,publisher,title,url,kind,published) select $1, coalesce(max(position),-1)+1,$2,$3,$4,$5,$6 from incident_sources where incident_id=$1 on conflict do nothing', [hit.id, src.publisher, src.title, src.url, kind, day]);
      const sources = [...hit.sources, src]; let moved = false;
      // Reviewed records keep their classification until a person changes it, except for official resolution notices.
      if (hit.origin !== 'curated') {
        const v = verificationFrom(sources, { confirms: x.institution_confirms || hit.official.length > 0, denies: x.institution_denies });
        const rank = { unverified: 0, investigating: 1, reported: 2, disputed: 3, confirmed: 4 };
        if (rank[v] > rank[hit.verification]) { await change(t, hit, 'verification', v, item.url, day); moved = true; }
      }
      const order: Status[] = ['new', 'unknown', 'ongoing', 'contained', 'resolved'];
      const mayMove = hit.origin === 'curated' ? tier === 'official' : tier !== 'other';
      if (mayMove && ['contained', 'resolved'].includes(x.status) && order.indexOf(x.status) > order.indexOf(hit.status)) { await change(t, hit, 'status', x.status, item.url, day); moved = true; }
      const known = hit.timeline.some((e) => similarity(e.text, item.title) > 0.5 || e.date === day);
      if (!known) await t.q('insert into incident_updates (incident_id,date,text,source_url) values ($1,$2,$3,$4)', [hit.id, day, item.title.slice(0, 200), item.url]);
      if (x.statement) await t.q('insert into official_statements (incident_id,by_whom,text,date,source_url) values ($1,$2,$3,$4,$5)', [hit.id, banks.find((b) => b.id === hit.banks[0])!.name, x.statement, day, item.url]);
      await t.q('update incidents set updated_at=now() where id=$1', [hit.id]);
      hit.sources.push(src); if (!known) hit.timeline.push({ date: day, text: item.title });
      if (moved || !known) await event(t, x.status === 'resolved' && moved ? 'resolved' : 'update', hit.id, id);
      return 'update';
    }
    // A new incident needs one or two named institutions and either stated malice, data exposure or a named-service outage.
    const creates = specific && x.banks.length <= 2 && (x.malicious || x.topic === 'incident' || x.category === 'data_breach' || (x.topic === 'outage' && x.services.length > 0));
    if (!creates) return 'article';
    const bank = banks.find((b) => b.id === x.banks[0])!; const now = new Date().toISOString();
    const inc: Incident = {
      id: `BSC-${day.slice(0, 4)}-${randomBytes(3).toString('hex').toUpperCase()}`, title: x.title, category: x.category, banks: x.banks, occurred: x.occurred, reported: day, added: now, updated: now,
      severity: severityFrom(x), verification: verificationFrom([src], { confirms: x.institution_confirms, denies: x.institution_denies }), status: x.status, resolved: x.status === 'resolved' ? day : null, malicious: x.malicious,
      summary: x.engine === 'ai' ? x.summary : `Reported by ${item.publisher}. Open the source for details; this record was created by keyword rules and has not been reviewed.`, impact: x.impact || 'Not stated in the syndicated summary.',
      loss_crore: x.loss_crore, loss_note: x.loss_crore ? 'As stated in the first report.' : null, services: x.services, entities: [], official: x.statement ? [{ by: bank.name, text: x.statement, date: day, src: 0 }] : [],
      location: { label: `${bank.hq} (${bank.name} headquarters)`, lat: bank.lat, lng: bank.lng, basis: 'headquarters' }, sources: [src], timeline: [{ date: day, text: item.title.slice(0, 200), src: 0 }], origin: x.engine,
    };
    await insertIncident(t, inc); await t.q('update articles set incident_id=$2 where id=$1', [id, inc.id]); await event(t, 'incident', inc.id, id); all.push(inc);
    return 'incident';
  });
}

export async function withLock<T>(name: string, seconds: number, f: () => Promise<T>): Promise<T | null> {
  const d = await db();
  const got = await d.q(`insert into locks values ($1, now() + $2 * interval '1 second') on conflict (name) do update set until=excluded.until where locks.until < now() returning name`, [name, seconds]);
  if (!got.length) return null;
  try { return await f(); } finally { await d.q('delete from locks where name=$1', [name]); }
}

/** maxWait limits the time spent on feeds, for hosts where a visitor is waiting on the run. */
export async function ingest(log: (s: string) => void = console.log, maxWait = Infinity) {
  const until = Date.now() + maxWait;
  return withLock('ingest', 280, async () => {
    const d = await db(); const [{ id: run }] = await d.q<{ id: number }>('insert into ingest_runs default values returning id');
    const meta = new Map((await d.q('select id, etag, last_success from sources')).map((r) => [r.id, r]));
    const feeds = SOURCES.filter((s) => s.enabled); const queue: RawItem[] = []; let ok = 0, bad = 0;
    const one = async (f: Feed) => {
      try {
        const r = await pull(f, meta.get(f.id)?.etag ?? null, until); queue.push(...r.items); ok++;
        await d.q('update sources set last_attempt=now(), last_success=now(), last_error=null, etag=$2, items_seen=items_seen+$3 where id=$1', [f.id, r.etag, r.items.length]);
      } catch (e) {
        bad++; const m = (e as Error).cause ? `${(e as Error).message}: ${String(((e as Error).cause as Error).message ?? '')}` : (e as Error).message;
        await d.q('update sources set last_attempt=now(), last_error=$2 where id=$1', [f.id, m.slice(0, 200)]); log(`[ingest] ${f.id}: ${m}`);
      }
    };
    // GDELT asks for no more than one request every five seconds, so its queries run in turn beside the RSS feeds.
    const gdelt = async () => { for (const [n, f] of feeds.filter((x) => x.method === 'gdelt').entries()) { if (n) await new Promise((r) => setTimeout(r, 6000)); await one(f); } };
    await Promise.all([gdelt(), ...feeds.filter((f) => f.method === 'rss').map(one)]);

    const snap = await snapshot(); const { banks, incidents } = snap;
    const known = new Set((await d.q<{ url: string }>('select url from articles')).map((r) => r.url)); const recent = snap.articles.slice(0, 400).map((a) => a.title); const seen = new Set<string>();
    const fresh = queue.filter((i) => !known.has(i.url) && !seen.has(i.url) && seen.add(i.url) && Date.now() - Date.parse(i.published) < 10 * 864e5 && prefilter(i, banks))
      .sort((a, b) => Date.parse(a.published) - Date.parse(b.published)).slice(-60);
    let arts = 0, incs = 0;
    for (const item of fresh) {
      if (recent.some((t) => similarity(t, item.title) > 0.85)) continue; // the same wire copy under another URL
      try {
        const r = await process1(item, await extract(item, banks), banks, incidents);
        if (r === 'skip') continue; arts++; recent.push(item.title); if (r === 'incident') incs++;
        await d.q('update sources set items_kept=items_kept+1 where id=$1', [item.sourceId]);
      } catch (e) { log(`[ingest] item failed: ${(e as Error).message}`); }
    }
    await d.q('update ingest_runs set finished_at=now(), sources_ok=$2, sources_failed=$3, new_articles=$4, new_incidents=$5 where id=$1', [run, ok, bad, arts, incs]);
    const after = await snapshot(); const ix = threatIndex(after.incidents, Date.now(), dataAsOf(after));
    await d.q('insert into threat_index_history (score, parts) values ($1,$2) on conflict do nothing', [ix.score, JSON.stringify(ix.parts.map(({ key, points, raw }) => ({ key, points, raw })))]);
    await queueAlerts(); await flush();
    log(`[ingest] ${ok} feeds ok, ${bad} failed, ${arts} new articles, ${incs} new incidents`);
    return { ok, failed: bad, articles: arts, incidents: incs };
  });
}
