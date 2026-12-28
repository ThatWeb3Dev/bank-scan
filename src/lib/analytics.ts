import type { Incident, Severity, Snapshot } from './types';
import { toDate } from './labels';

const DAY = 864e5;
export const ageDays = (i: Pick<Incident, 'reported'>, now: number) => (now - toDate(i.reported).getTime()) / DAY;
export const isDisruption = (i: Incident) => i.category === 'outage' || (i.category === 'payment_infra' && !i.malicious);
export const isOpen = (i: Incident) => i.status === 'new' || i.status === 'ongoing';
/** Confirmed or credibly reported, and not an ordinary outage. */
export const isSecurity = (i: Incident) => !isDisruption(i);

export type Marker = 'red' | 'orange' | 'yellow' | 'cyan' | 'green' | 'grey';
export const HISTORICAL_AFTER_DAYS = 180;
/** One marker colour per incident. Order matters: age first, then nature, then verification. */
export function markerOf(i: Incident, now: number): Marker {
  if (ageDays(i, now) > HISTORICAL_AFTER_DAYS) return 'grey';
  if (i.status === 'resolved') return 'green';
  if (isDisruption(i) && i.verification === 'confirmed') return 'cyan';
  if (i.verification !== 'confirmed' && i.verification !== 'reported') return 'yellow';
  if (i.severity === 'critical' && i.verification === 'confirmed') return 'red';
  if (i.severity === 'critical' || i.severity === 'high') return 'orange';
  return 'yellow';
}
export const MARKER_LABEL: Record<Marker, string> = {
  red: 'Confirmed critical', orange: 'High severity', yellow: 'Under investigation or unverified', cyan: 'Service disruption', green: 'Officially resolved', grey: `Historical (over ${HISTORICAL_AFTER_DAYS} days)`,
};

export function metrics(all: Incident[], now: number) {
  const within = (d: number) => all.filter((i) => { const a = ageDays(i, now); return a >= 0 && a <= d; });
  return [
    { key: 'confirmed', label: 'Confirmed security incidents', value: all.filter((i) => isSecurity(i) && i.verification === 'confirmed').length },
    { key: 'day', label: 'Reported in 24 hours', value: within(1).length },
    { key: 'banks30', label: 'Institutions in 30 days', value: new Set(within(30).flatMap((i) => i.banks)).size },
    { key: 'critical', label: 'Critical', value: all.filter((i) => i.severity === 'critical').length },
    { key: 'open', label: 'Under investigation', value: all.filter((i) => i.verification === 'investigating' || isOpen(i)).length },
    { key: 'resolved', label: 'Resolved', value: all.filter((i) => i.status === 'resolved').length },
    { key: 'breach', label: 'Data exposures', value: all.filter((i) => i.category === 'data_breach' || i.category === 'vendor_breach').length },
    { key: 'ransom', label: 'Ransomware', value: all.filter((i) => i.category === 'ransomware').length },
    { key: 'infra', label: 'Service disruptions', value: all.filter(isDisruption).length },
  ] as const;
}
export type MetricKey = ReturnType<typeof metrics>[number]['key'];
export function metricFilter(key: MetricKey, now: number): (i: Incident) => boolean {
  switch (key) {
    case 'confirmed': return (i) => isSecurity(i) && i.verification === 'confirmed';
    case 'day': return (i) => ageDays(i, now) <= 1;
    case 'banks30': return (i) => ageDays(i, now) <= 30;
    case 'critical': return (i) => i.severity === 'critical';
    case 'open': return (i) => i.verification === 'investigating' || isOpen(i);
    case 'resolved': return (i) => i.status === 'resolved';
    case 'breach': return (i) => i.category === 'data_breach' || i.category === 'vendor_breach';
    case 'ransom': return (i) => i.category === 'ransomware';
    case 'infra': return isDisruption;
  }
}

/* ---------- India Banking Cyber Threat Index ---------- */
export const SEV_WEIGHT: Record<Severity, number> = { critical: 1, high: 0.7, medium: 0.4, low: 0.15 };
export const VER_WEIGHT = { confirmed: 1, reported: 0.8, investigating: 0.6, unverified: 0.2, disputed: 0.2 } as const;
export const INDEX_WINDOW = 90;
export const HALF_LIFE = 14;
export const COMPONENTS = [
  { key: 'frequency', label: 'Recent frequency', max: 25, full: 6, how: 'Sum of recency × verification weights over 90 days. Full marks at 6.' },
  { key: 'severity', label: 'Documented severity', max: 25, full: 4, how: 'The same sum, multiplied by severity weight. Full marks at 4.' },
  { key: 'unresolved', label: 'Confirmed and unresolved', max: 20, full: 3, how: 'Severity weights of officially confirmed incidents still new or ongoing, over 90 days. Full marks at 3.' },
  { key: 'institutions', label: 'Institutions affected', max: 15, full: 10, how: 'Distinct institutions named in the last 30 days. Full marks at 10.' },
  { key: 'disruption', label: 'Service disruptions', max: 10, full: 3, how: 'Recency-weighted count of incidents that took a customer service offline. Full marks at 3.' },
  { key: 'recency', label: 'Time since last incident', max: 5, full: 1, how: 'Halves every 7 days since the latest report.' },
] as const;
export const LEVELS = [
  { max: 20, label: 'Low reported activity' }, { max: 40, label: 'Guarded' }, { max: 60, label: 'Elevated' }, { max: 80, label: 'High' }, { max: 100, label: 'Critical reported activity' },
];
export const levelOf = (score: number) => LEVELS.find((l) => score <= l.max)!.label;
const DISRUPTED = /suspend|unavailable|disrupt|offline|failed|decline|lost .*access|outage/i;

export interface IndexResult { score: number | null; level: string; reason?: string; parts: { key: string; label: string; points: number; max: number; raw: number; full: number; how: string }[] }
/** Pure function of the incident records and a point in time. Same code runs on the server and in the browser. */
export function threatIndex(all: Incident[], now: number, dataAsOf: number | null): IndexResult {
  if (dataAsOf === null || now - dataAsOf > 7 * DAY) return { score: null, level: 'Insufficient data', reason: 'No source has synchronised in the last 7 days.', parts: [] };
  const past = all.filter((i) => ageDays(i, now) >= 0);
  if (past.filter((i) => ageDays(i, now) <= 365).length < 3) return { score: null, level: 'Insufficient data', reason: 'Fewer than 3 incidents on file for the past year.', parts: [] };
  const win = past.filter((i) => ageDays(i, now) <= INDEX_WINDOW);
  const rec = (i: Incident) => Math.pow(0.5, ageDays(i, now) / HALF_LIFE);
  const sum = (xs: Incident[], f: (i: Incident) => number) => xs.reduce((t, i) => t + f(i), 0);
  const latest = Math.min(...past.map((i) => ageDays(i, now)));
  const raw: Record<string, number> = {
    frequency: sum(win, (i) => rec(i) * VER_WEIGHT[i.verification]),
    severity: sum(win, (i) => rec(i) * VER_WEIGHT[i.verification] * SEV_WEIGHT[i.severity]),
    unresolved: sum(win.filter((i) => i.verification === 'confirmed' && isOpen(i)), (i) => SEV_WEIGHT[i.severity]),
    institutions: new Set(win.filter((i) => ageDays(i, now) <= 30).flatMap((i) => i.banks)).size,
    disruption: sum(win.filter((i) => i.services.length > 0 && i.verification === 'confirmed' && (isDisruption(i) || DISRUPTED.test(i.impact + ' ' + i.summary))), rec),
    recency: Math.pow(0.5, latest / 7),
  };
  const parts = COMPONENTS.map((c) => ({ ...c, raw: raw[c.key], points: Math.min(1, raw[c.key] / c.full) * c.max }));
  const score = Math.round(parts.reduce((t, p) => t + p.points, 0));
  return { score, level: levelOf(score), parts };
}
export const dataAsOf = (s: Snapshot) => {
  const t = [s.last_sync, s.baseline_reviewed].filter(Boolean).map((x) => toDate(x!).getTime());
  return t.length ? Math.max(...t) : null;
};
export function indexSeries(all: Incident[], now: number, days: number, step: number) {
  const out: { t: number; score: number }[] = [];
  for (let d = days; d >= 0; d -= step) { const t = now - d * DAY; const r = threatIndex(all, t, t); if (r.score !== null) out.push({ t, score: r.score }); }
  return out;
}

/* ---------- history ---------- */
export type Grain = 'day' | 'week' | 'month' | 'year';
const istKey = (s: string) => new Date(toDate(s).getTime() + 5.5 * 36e5).toISOString().slice(0, 10);
export function trend(list: Incident[], grain: Grain, now: number) {
  const span = { day: 30, week: 26, month: 24, year: 11 }[grain];
  const n = new Date(now + 5.5 * 36e5);
  const buckets: { key: string; label: string; items: Incident[] }[] = [];
  const keyOf = (iso: string) => {
    if (grain === 'day') return iso;
    if (grain === 'month') return iso.slice(0, 7);
    if (grain === 'year') return iso.slice(0, 4);
    const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10);
  };
  for (let k = span - 1; k >= 0; k--) {
    const d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), grain === 'month' ? 1 : n.getUTCDate()));
    if (grain === 'day') d.setUTCDate(d.getUTCDate() - k);
    if (grain === 'week') d.setUTCDate(d.getUTCDate() - 7 * k);
    if (grain === 'month') d.setUTCMonth(d.getUTCMonth() - k);
    if (grain === 'year') d.setUTCFullYear(d.getUTCFullYear() - k);
    const key = keyOf(d.toISOString().slice(0, 10));
    const label = grain === 'year' ? key : grain === 'month' ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : new Date(key + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    buckets.push({ key, label, items: [] });
  }
  const m = new Map(buckets.map((b) => [b.key, b]));
  for (const i of list) m.get(keyOf(istKey(i.reported)))?.items.push(i);
  return buckets;
}
export const countBy = <K extends string>(list: Incident[], f: (i: Incident) => K | K[]) => {
  const m = new Map<K, number>();
  for (const i of list) for (const k of [f(i)].flat() as K[]) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};
export const resolutionDays = (i: Incident) =>
  i.status === 'resolved' && i.resolved ? Math.max(0, Math.round((toDate(i.resolved).getTime() - toDate(i.occurred ?? i.reported).getTime()) / DAY)) : null;
