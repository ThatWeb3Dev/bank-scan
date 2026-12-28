import type { Snapshot } from './types';
import { ageDays, dataAsOf, isOpen, threatIndex } from './analytics';
import { CATEGORY, SEVERITY, STATUS, VERIFICATION, crore, fmtDate, fmtStamp } from './labels';

/** Builds the situation report from records only. `days` is 1 for daily, 7 for weekly. */
export function briefing(s: Snapshot, now: number, days: 1 | 7, only?: string[]) {
  const pick = s.incidents.filter((i) => !only?.length || i.banks.some((b) => only.includes(b)));
  const name = (ids: string[]) => ids.map((id) => s.banks.find((b) => b.id === id)?.name ?? id).join(', ');
  const fresh = pick.filter((i) => ageDays(i, now) <= days).sort((a, b) => b.reported.localeCompare(a.reported));
  // "Moves" are timeline entries dated inside the window on incidents first reported earlier.
  const cut = now - days * 864e5;
  const moves = pick.filter((i) => !fresh.includes(i)).flatMap((i) => i.timeline.filter((t) => Date.parse(t.date + (t.date.length === 10 ? 'T23:59:59+05:30' : '')) >= cut).map((t) => ({ i, t })));
  const open = pick.filter((i) => isOpen(i) && !fresh.includes(i)).sort((a, b) => b.reported.localeCompare(a.reported));
  const news = s.articles.filter((a) => !a.incident_id && Date.parse(a.published + (a.published.length === 10 ? 'T23:59:59+05:30' : '')) >= now - Math.max(days, 4) * 864e5).slice(0, 8);
  const ix = threatIndex(s.incidents, now, dataAsOf(s));
  const L: string[] = [];
  L.push(`# Banking cyber situation report: ${fmtDate(new Date(now).toISOString())}`, '', `${days === 1 ? 'Daily' : 'Weekly'} report. Records as of ${fmtStamp(s.last_sync ?? s.baseline_reviewed)}.`, '');
  L.push(`Threat index: ${ix.score === null ? 'insufficient data' : `${ix.score} of 100 (${ix.level})`}. ${fresh.length} new ${fresh.length === 1 ? 'incident' : 'incidents'}, ${moves.length} ${moves.length === 1 ? 'development' : 'developments'} on earlier ones, ${open.length} older incidents still open.`, '');
  L.push('## New incidents', '');
  if (!fresh.length) L.push(`No new incidents were recorded in the last ${days === 1 ? '24 hours' : '7 days'}. That reflects public reporting, not the security of any bank.`, '');
  for (const i of fresh) L.push(`### ${name(i.banks)}: ${i.title}`, `${SEVERITY[i.severity]} severity, ${VERIFICATION[i.verification].toLowerCase()}, ${STATUS[i.status].toLowerCase()}. ${CATEGORY[i.category]}. Reported ${fmtDate(i.reported)}.`, '', `${i.summary} ${i.impact}${i.loss_crore ? ` Amount reported: ${crore(i.loss_crore)}.` : ''}`, '', `Sources: ${i.sources.slice(0, 3).map((x) => `[${x.publisher}](${x.url})`).join(', ')}`, '');
  if (moves.length) { L.push('## Developments on earlier incidents', ''); for (const { i, t } of moves) L.push(`- ${name(i.banks)}, ${fmtDate(t.date)}: ${t.text}${t.src !== undefined && i.sources[t.src] ? ` ([${i.sources[t.src].publisher}](${i.sources[t.src].url}))` : ''}`); L.push(''); }
  if (open.length) { L.push('## Still open', ''); for (const i of open) L.push(`- ${name(i.banks)}: ${i.title} (${VERIFICATION[i.verification].toLowerCase()}, reported ${fmtDate(i.reported)})`); L.push(''); }
  if (news.length) { L.push('## Regulator and sector news', ''); for (const a of news) L.push(`- ${fmtDate(a.published)}: ${a.title} ([${a.publisher}](${a.url}))`); L.push(''); }
  L.push('## About this report', '', 'Compiled automatically from public reports. The index is an independent measure of reported activity. It is not an RBI rating and does not measure the security of any network.');
  return L.join('\n');
}
