import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Bank, Incident, Severity, SourceRef, Verification } from '../lib/types';
import { SEVERITY, VERIFICATION, toDate } from '../lib/labels';
import { LEVELS, type IndexResult } from '../lib/analytics';

export const SEV_HEX: Record<Severity, string> = { critical: 'var(--frd)', high: 'var(--for)', medium: 'var(--fye)', low: 'var(--flo)' };
export const href = (u: string) => (/^https?:\/\//i.test(u) ? u : undefined);
export const Sev = ({ s }: { s: Severity }) => <span className={`sev sev-${s}`}>{SEVERITY[s]}</span>;
const VMARK: Record<Verification, string> = { confirmed: '●', reported: '◐', investigating: '◌', unverified: '○', disputed: '×' };
export const Ver = ({ v }: { v: Verification }) => <span className={`ver ver-${v}`}><i aria-hidden="true">{VMARK[v]}</i> {VERIFICATION[v]}</span>;
/** Bank marks are drawn as text. Real logos belong to the banks; set banks.logo_url to use ones you are licensed to show. */
export const Mark = ({ b, big }: { b?: Bank; big?: boolean }) => <span className={`mark${big ? ' big' : ''}`} aria-hidden="true">{b?.logo_url ? <img src={b.logo_url} alt="" /> : b?.short ?? '?'}</span>;
export const Src = ({ s, n }: { s: SourceRef; n?: number }) => <a href={href(s.url)} target="_blank" rel="noopener noreferrer">{n !== undefined && <sup>{n}</sup>}{s.publisher}</a>;

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null); const [w, set] = useState(0);
  useLayoutEffect(() => { const e = ref.current!; const ro = new ResizeObserver(() => set(e.clientWidth)); ro.observe(e); set(e.clientWidth); return () => ro.disconnect(); }, []);
  return [ref, w] as const;
}
export function Count({ v, still }: { v: number; still?: boolean }) {
  const [n, set] = useState(v); const from = useRef(0);
  useEffect(() => {
    if (still || document.hidden) { set(v); from.current = v; return; }
    const a = from.current, t0 = performance.now(); let r = 0;
    const step = (t: number) => { const u = Math.min(1, (t - t0) / 900); set(Math.round(a + (v - a) * (1 - (1 - u) ** 3))); if (u < 1) r = requestAnimationFrame(step); else from.current = v; };
    r = requestAnimationFrame(step); return () => { cancelAnimationFrame(r); from.current = v; };
  }, [v, still]);
  return <>{n.toLocaleString('en-IN')}</>;
}

const levelHex = (s: number) => (s > 80 ? 'var(--frd)' : s > 60 ? 'var(--for)' : s > 40 ? 'var(--fye)' : s > 20 ? 'var(--fcy)' : 'var(--fgr)');
export function Gauge({ ix, size = 250 }: { ix: IndexResult; size?: number }) {
  const N = 101, a0 = -225, sweep = 270, s = ix.score;
  const pt = (deg: number, r: number) => { const a = (deg * Math.PI) / 180; return [Math.cos(a) * r, Math.sin(a) * r].map((x) => x.toFixed(2)).join(' '); };
  return <svg className="gauge" viewBox="-110 -104 220 196" style={{ maxWidth: size }} role="img" aria-label={s === null ? 'Threat index: insufficient data' : `Threat index ${s} of 100, ${ix.level}`}>
    {Array.from({ length: N }, (_, i) => { const on = s !== null && i <= s, major = i % 20 === 0, d = a0 + (i / 100) * sweep; return <path key={i} d={`M${pt(d, major ? 76 : 80)} L${pt(d, 94)}`} stroke={on ? levelHex(Math.max(1, i)) : 'var(--off)'} strokeWidth={major ? 2.2 : 1.7} opacity={on ? 0.55 + 0.45 * (i / Math.max(1, s!)) : 1} />; })}
    {[0, 20, 40, 60, 80, 100].map((v) => { const [x, y] = pt(a0 + (v / 100) * sweep, 104).split(' '); return <text key={v} x={x} y={+y + 3} textAnchor="middle" className="g-tick">{v}</text>; })}
    {s !== null && <path d={`M${pt(a0 + (s / 100) * sweep, 66)} L${pt(a0 + (s / 100) * sweep - 3, 57)} L${pt(a0 + (s / 100) * sweep + 3, 57)}Z`} fill={levelHex(s)} />}
    <text y={s === null ? 4 : 14} textAnchor="middle" className={s === null ? 'g-none' : 'g-num'}>{s === null ? 'No reading' : s}</text>
    <text y={36} textAnchor="middle" className="g-lvl" fill="var(--ink)">{ix.level}</text>
  </svg>;
}
export const LevelScale = ({ s }: { s: number | null }) => <ol className="levels">{LEVELS.map((l, i) => { const lo = i ? LEVELS[i - 1].max + 1 : 0; return <li key={l.max} aria-current={s !== null && s >= lo && s <= l.max || undefined}><i style={{ background: levelHex(l.max) }} />{lo} to {l.max}<span>{l.label}</span></li>; })}</ol>;

type Seg = { v: number; c: string; name: string };
export function Columns({ data, h = 170, onPick }: { data: { label: string; segs: Seg[]; note?: string }[]; h?: number; onPick?: (n: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(); const [hot, setHot] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.segs.reduce((t, s) => t + s.v, 0))), top = max <= 4 ? max : Math.ceil(max / 2) * 2, L = 26, B = 22, T = 8, iw = Math.max(1, w - L), step = iw / data.length, bw = Math.max(2, Math.min(34, step * 0.66)), y = (v: number) => T + (h - T - B) * (1 - v / top);
  const every = Math.max(1, Math.ceil(54 / step));
  return <div className="chart" ref={ref}>{w > 0 && <svg width={w} height={h} role="img" aria-label={`Column chart. ${data.map((d) => `${d.label}: ${d.segs.reduce((t, s) => t + s.v, 0)}`).join(', ')}`} onPointerLeave={() => setHot(null)}>
    {[0, top / 2, top].map((v) => <g key={v}><line x1={L} x2={w} y1={y(v)} y2={y(v)} className="gl" /><text x={L - 6} y={y(v) + 4} textAnchor="end" className="ax">{Number.isInteger(v) ? v : ''}</text></g>)}
    {data.map((d, i) => { let acc = 0; return <g key={d.label + i} onPointerEnter={() => setHot(i)} onClick={() => onPick?.(i)} style={{ cursor: onPick ? 'pointer' : 'default' }}>
      <rect x={L + i * step} y={T} width={step} height={h - T - B} fill={hot === i ? 'var(--hov)' : 'transparent'} />
      {d.segs.filter((s) => s.v > 0).map((s) => { const y1 = y(acc); acc += s.v; const y0 = y(acc); return <rect key={s.name} x={L + i * step + (step - bw) / 2} y={y0 + 1} width={bw} height={Math.max(1, y1 - y0 - 2)} fill={s.c} />; })}
      {i % every === 0 && <text x={L + i * step + step / 2} y={h - 6} textAnchor="middle" className="ax">{d.label}</text>}</g>; })}
  </svg>}{hot !== null && data[hot] && <div className="ctip" style={{ left: Math.max(0, Math.min(w - 170, L + hot * step + step / 2 - 80)) }}><b>{data[hot].label}</b>{data[hot].segs.filter((s) => s.v).map((s) => <span key={s.name}><i style={{ background: s.c }} />{s.name}: {s.v}</span>)}{!data[hot].segs.some((s) => s.v) && <span>No records</span>}{data[hot].note && <span>{data[hot].note}</span>}</div>}</div>;
}
export const Rows = ({ data, fmt = String, c = 'var(--fcy)', onPick }: { data: { k: string; label: string; v: number; note?: string; c?: string }[]; fmt?: (n: number) => string; c?: string; onPick?: (k: string) => void }) => {
  const m = Math.max(...data.map((d) => d.v), 1);
  return <ul className="rows">{data.map((d) => { const inner = <><span className="rl">{d.label}</span><span className="rb"><i style={{ width: `${(d.v / m) * 100}%`, background: d.c ?? c }} /></span><span className="rv">{fmt(d.v)}</span>{d.note && <small>{d.note}</small>}</>; return <li key={d.k}>{onPick ? <button onClick={() => onPick(d.k)}>{inner}</button> : <div>{inner}</div>}</li>; })}</ul>;
};
export function Line({ pts, h = 170, max = 100, bands }: { pts: { t: number; v: number }[]; h?: number; max?: number; bands?: number[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(); const [hot, setHot] = useState<number | null>(null); const id = useId();
  if (pts.length < 2) return <p className="empty">Two or more readings are needed to draw a line.</p>;
  const L = 30, B = 22, T = 8, t0 = pts[0].t, t1 = pts.at(-1)!.t, x = (t: number) => L + ((t - t0) / (t1 - t0)) * (w - L - 8), y = (v: number) => T + (h - T - B) * (1 - v / max), d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  const ds = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  return <div className="chart" ref={ref}>{w > 0 && <svg width={w} height={h} role="img" aria-label={`Line chart from ${pts[0].v} to ${pts.at(-1)!.v}`} onPointerMove={(e) => { const px = e.clientX - e.currentTarget.getBoundingClientRect().left; setHot(pts.reduce((b, p, i) => (Math.abs(x(p.t) - px) < Math.abs(x(pts[b].t) - px) ? i : b), 0)); }} onPointerLeave={() => setHot(null)}>
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--fcy)" stopOpacity=".25" /><stop offset="1" stopColor="var(--fcy)" stopOpacity="0" /></linearGradient></defs>
    {(bands ?? [0, max / 2, max]).map((v) => <g key={v}><line x1={L} x2={w} y1={y(v)} y2={y(v)} className="gl" /><text x={L - 6} y={y(v) + 4} textAnchor="end" className="ax">{v}</text></g>)}
    <path d={`${d}L${x(t1)} ${y(0)}L${x(t0)} ${y(0)}Z`} fill={`url(#${id})`} /><path d={d} fill="none" stroke="var(--fcy)" strokeWidth="2" strokeLinejoin="round" />
    <text x={L} y={h - 6} className="ax">{ds(t0)}</text><text x={w - 8} y={h - 6} textAnchor="end" className="ax">{ds(t1)}</text>
    {hot !== null && <><line x1={x(pts[hot].t)} x2={x(pts[hot].t)} y1={T} y2={h - B} stroke="var(--cy)" strokeOpacity=".4" /><circle cx={x(pts[hot].t)} cy={y(pts[hot].v)} r="4.5" fill="var(--fcy)" stroke="var(--bg)" strokeWidth="2" /></>}
  </svg>}{hot !== null && <div className="ctip" style={{ left: Math.max(0, Math.min(w - 130, x(pts[hot].t) - 60)) }}><b>{ds(pts[hot].t)}</b><span>{pts[hot].v}</span></div>}</div>;
}
/** Reports per day across the window: the intelligence pulse. */
export function Pulse({ dates, now, days = 45, h = 44 }: { dates: string[]; now: number; days?: number; h?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(); const n = new Array(days).fill(0); for (const d of dates) { const k = days - 1 - Math.floor((now - toDate(d).getTime()) / 864e5); if (k >= 0 && k < days) n[k]++; }
  const m = Math.max(...n, 1), st = w / days; let d = `M0 ${h - 6}`; n.forEach((v, i) => { const x = i * st; if (v) { const a = (v / m) * (h - 14); d += `L${x + st * 0.2} ${h - 6}L${x + st * 0.4} ${h - 6 - a}L${x + st * 0.6} ${h - 6 + Math.min(5, a / 4)}L${x + st * 0.8} ${h - 6}`; } else d += `L${x + st} ${h - 6}`; });
  return <div className="pulse" ref={ref}>{w > 0 && <svg width={w} height={h} role="img" aria-label={`Reports per day over ${days} days, peaking at ${m}`}><path d={d} fill="none" stroke="var(--fgr)" strokeWidth="1.5" strokeLinejoin="round" /><path className="beat" d={d} fill="none" stroke="var(--beat)" strokeWidth="1.8" pathLength={100} /></svg>}</div>;
}
export const names = (i: Incident, banks: Bank[], full = false) => i.banks.map((id) => { const b = banks.find((x) => x.id === id); return full ? b?.name : b?.short; }).filter(Boolean).join(', ');

/** Twelve monthly counts; the current month is solid. */
export const Spark = ({ v }: { v: number[] }) => { const m = Math.max(1, ...v); return <svg className="spark" viewBox={`0 0 ${v.length * 6} 20`} preserveAspectRatio="none" aria-hidden="true">{v.map((x, i) => <rect key={i} x={i * 6 + 0.75} width={4.5} y={20 - Math.max(1.5, (x / m) * 20)} height={Math.max(1.5, (x / m) * 20)} opacity={i === v.length - 1 ? 1 : x ? 0.5 : 0.22} />)}</svg>; };
export const IndexBars = ({ ix }: { ix: IndexResult }) => <ul className="ixb">{ix.parts.map((p) => <li key={p.key}><span>{p.label}</span><i><b style={{ width: `${(p.points / p.max) * 100}%` }} /></i><em>{Math.round(p.points)}/{p.max}</em></li>)}</ul>;
