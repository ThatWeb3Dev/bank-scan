import type { Snapshot } from '../lib/types';
import { ANALYST_SYSTEM, buildContext, cleanCitations, localAnswer, retrieve, type Answer } from '../lib/analyst';

declare global { interface Window { __BANKSCAN_PREVIEW__?: Snapshot; claude?: { use?: (n: string) => Promise<any> } } }
export const isPreview = () => typeof window !== 'undefined' && !!window.__BANKSCAN_PREVIEW__;

export function store<T>(k: string, d: T): [T, (v: T) => void] {
  let v = d; try { const s = localStorage.getItem('bankscan:' + k); if (s !== null) v = JSON.parse(s); } catch { /* private mode */ }
  return [v, (n) => { try { localStorage.setItem('bankscan:' + k, JSON.stringify(n)); } catch { /* keep in memory only */ } }];
}
export async function save(filename: string, data: string): Promise<string> {
  if (isPreview()) {
    const d = await window.claude?.use?.('downloads').catch(() => null);
    if (d) { try { await d.save({ filename, data }); return 'Saved'; } catch { return 'Not saved'; } }
    try { await navigator.clipboard.writeText(data); return 'Copied to clipboard'; } catch { return 'Could not save here'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/markdown' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return 'Saved';
}
export async function ask(q: string, history: { q: string; a: string }[], s: Snapshot, now: number): Promise<Answer> {
  if (!isPreview()) {
    const r = await fetch('/api/analyst', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, history: history.slice(-3) }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'The analyst did not respond. Try again.'); return j;
  }
  const sample = await Promise.race([window.claude?.use?.('sample') ?? null, new Promise((r) => setTimeout(() => r(null), 4000))]).catch(() => null) as any;
  if (sample) {
    const last = history.at(-1); const r = retrieve(last ? `${last.q} ${q}` : q, s, now), ctx = buildContext(r.incidents, r.articles, s.banks);
    try {
      const x = await sample(`${ANALYST_SYSTEM}\n\nToday is 28 December 2026 (IST).\n${last ? `Previous question: ${last.q}\nPrevious answer: ${last.a}\n` : ''}<records>${ctx.json}</records>\n\nQuestion: ${q}`);
      if (x?.text) return { ...cleanCitations(x.text, ctx.citations), engine: 'claude' };
    } catch { /* declined or unavailable: answer from the records */ }
  }
  return localAnswer(q, s, now);
}
