import { useEffect, useMemo, useRef, useState } from 'react';
import { geoCircle, geoDistance, geoGraticule, geoMercator, geoOrthographic, geoPath, type GeoProjection } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import india from '../geo/india.json';
import land from '../geo/land.json';
import dotData from '../geo/dots.json';
import type { Bank, Incident } from '../lib/types';
import { MARKER_LABEL, ageDays, markerOf, type Marker } from '../lib/analytics';
import { SEVERITY, VERIFICATION, fmtDate } from '../lib/labels';
import { ping, sweepTick } from './audio';
import { paint } from './theme';

export const HEX: Record<Marker, string> = { red: 'var(--frd)', orange: 'var(--for)', yellow: 'var(--fye)', cyan: 'var(--fcy)', green: 'var(--fgr)', grey: 'var(--fgy)' };
const RANK: Marker[] = ['red', 'orange', 'yellow', 'cyan', 'green', 'grey'];
/** The Zero Mile Stone in Nagpur anchors the range rings. */
const CENTRE: [number, number] = [79.08, 21.15];
const KM = 6371;
const topo = india as any;
const outer = mesh(topo, topo.objects.states, (a: any, b: any) => a === b);
const inner = mesh(topo, topo.objects.states, (a: any, b: any) => a !== b);
const world = feature(land as any, (land as any).objects.land);
const RINGS = [400, 800, 1200, 1600];
const ringGeo = RINGS.map((r) => geoCircle().center(CENTRE).radius((r / KM) * (180 / Math.PI)).precision(3)());
const grid = geoGraticule().step([5, 5]).extent([[40, -10], [120, 50]])();
const globeGrid = geoGraticule().step([15, 15])();
const dots = dotData as number[];

export const REGIONS = {
  India: { c: [82.6, 22.4], k: 1 }, North: { c: [77.6, 30.6], k: 2.3 }, West: { c: [73.6, 20.6], k: 2.7 }, South: { c: [78.2, 12.9], k: 2.5 }, East: { c: [88.6, 24.2], k: 2.1 },
} as const;
export type Region = keyof typeof REGIONS;
interface View { c: [number, number]; k: number }
interface Cluster { x: number; y: number; items: Incident[]; kind: Marker; place: string; angle: number }

function shape(g: CanvasRenderingContext2D, k: Marker, x: number, y: number, r: number) {
  g.beginPath();
  if (k === 'red') { g.moveTo(x, y - r * 1.25); g.lineTo(x + r * 1.25, y); g.lineTo(x, y + r * 1.25); g.lineTo(x - r * 1.25, y); g.closePath(); }
  else if (k === 'orange') { g.moveTo(x, y - r * 1.2); g.lineTo(x + r * 1.15, y + r * 0.85); g.lineTo(x - r * 1.15, y + r * 0.85); g.closePath(); }
  else if (k === 'cyan') g.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
  else g.arc(x, y, k === 'grey' ? r * 0.62 : r, 0, 7);
}
export function Glyph({ kind, size = 12 }: { kind: Marker; size?: number }) {
  const c = HEX[kind];
  return <svg width={size} height={size} viewBox="-8 -8 16 16" aria-hidden="true" style={{ flex: 'none' }}>
    {kind === 'red' ? <path d="M0-7 7 0 0 7-7 0Z" fill={c} /> : kind === 'orange' ? <path d="M0-6.5 6.6 5.2-6.6 5.2Z" fill={c} /> : kind === 'cyan' ? <rect x="-5" y="-5" width="10" height="10" fill={c} />
      : kind === 'green' ? <circle r="4.6" fill="none" stroke={c} strokeWidth="2.6" /> : kind === 'yellow' ? <circle r="5.4" fill={c} /> : <circle r="3.4" fill={c} />}
  </svg>;
}

export interface RadarProps {
  incidents: Incident[]; banks: Bank[]; now: number; selected: string | null; onSelect: (id: string) => void; onBank?: (id: string) => void;
  region: Region; onRegion: (r: Region) => void; globe: boolean; onGlobe: (b: boolean) => void; reduced: boolean; showBanks?: boolean; legend?: boolean;
  /** Incidents to flare, used by replay and by live arrivals. */ flare?: string[]; children?: React.ReactNode;
}

export function Radar(p: RadarProps) {
  const box = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ c: [...REGIONS.India.c] as [number, number], k: 1 });
  const dirty = useRef(true), size = useRef({ w: 0, h: 0, d: 1 }), clusters = useRef<Cluster[]>([]), anim = useRef<{ from: View; to: View; t: number; ms: number } | null>(null);
  const live = useRef(p); live.current = p;
  const [tip, setTip] = useState<{ x: number; y: number; c?: Cluster; b?: Bank[] } | null>(null);
  const [list, setList] = useState<Cluster | null>(null);
  const flareAt = useRef(new Map<string, number>());
  const bankPts = useMemo(() => { const m = new Map<string, Bank[]>(); p.banks.forEach((b) => m.set(b.hq, [...(m.get(b.hq) ?? []), b])); return [...m.values()]; }, [p.banks]);
  const bankXY = useRef<{ x: number; y: number; b: Bank[] }[]>([]);

  const go = (to: View, ms = 850) => {
    if (live.current.reduced) { view.current = to; dirty.current = true; return; }
    anim.current = { from: { c: [...view.current.c] as [number, number], k: view.current.k }, to, t: performance.now(), ms };
  };
  useEffect(() => { setList(null); go({ c: [...REGIONS[p.region].c] as [number, number], k: p.globe ? (p.region === 'India' ? 1.55 : 2.6) : REGIONS[p.region].k }); }, [p.region, p.globe]);
  useEffect(() => { dirty.current = true; }, [p.incidents, p.now, p.showBanks]);
  useEffect(() => { const t = performance.now(); p.flare?.forEach((id) => flareAt.current.set(id, t)); if (p.flare?.length) ping(); }, [p.flare]);
  useEffect(() => {
    if (!p.selected) return; const i = p.incidents.find((x) => x.id === p.selected);
    if (i?.location && view.current.k < 1.9 && !p.globe) go({ c: [i.location.lng + 2.2, i.location.lat], k: 2.2 });
  }, [p.selected]);

  useEffect(() => {
    const B = base.current!, T = top.current!, bg = B.getContext('2d')!, g = T.getContext('2d')!;
    let raf = 0, sweep = -Math.PI / 2, prev = performance.now(), proj: GeoProjection, cx = 0, cy = 0, R = 0, n = dots.length / 2, still = false;
    const px = new Float32Array(n), py = new Float32Array(n), pa = new Float32Array(n), vis = new Uint8Array(n);
    const ro = new ResizeObserver(() => {
      const r = box.current!.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); size.current = { w: r.width, h: r.height, d };
      for (const c of [B, T]) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } dirty.current = true; still = false;
    }); ro.observe(box.current!);

    const layout = () => {
      const { w, h, d } = size.current, { c, k } = view.current, q = live.current, P = paint.c;
      const fit = Math.min(w / 0.66, (h - 84) / 0.6);
      proj = q.globe ? geoOrthographic().rotate([-c[0], -c[1]]).scale(Math.min(w, h) * 0.46 * k).translate([w / 2, h / 2 - 14]).clipAngle(90) : geoMercator().center(c).scale(fit * k).translate([w / 2, h / 2 + 6]);
      const path = geoPath(proj, bg); const line = (o: any, s: string, lw: number, dash: number[] = []) => { bg.beginPath(); path(o); bg.strokeStyle = s; bg.lineWidth = lw; bg.setLineDash(dash); bg.stroke(); bg.setLineDash([]); };
      bg.setTransform(d, 0, 0, d, 0, 0); bg.clearRect(0, 0, w, h);
      if (q.globe) { bg.beginPath(); path({ type: 'Sphere' } as any); bg.fillStyle = P.sea; bg.fill(); line(globeGrid, P.globeGrid, 0.6); bg.beginPath(); path(world as any); bg.fillStyle = P.continent; bg.fill(); line({ type: 'Sphere' }, P.rim, 1); }
      else line(grid, P.grid, 0.6);
      bg.beginPath(); path(outer as any); bg.fillStyle = P.land; bg.fill();
      line(inner, P.state, 0.7); line(outer, P.coast, 1.1);
      if (!q.globe) for (const r of ringGeo) { bg.beginPath(); path(r); bg.fillStyle = `rgba(${P.beam},.028)`; bg.fill(); }
      ringGeo.forEach((r, i) => line(r, P.ring, 0.8, i % 2 ? [2, 5] : []));
      const o = proj(CENTRE)!; cx = o[0]; cy = o[1]; const e = proj([CENTRE[0], CENTRE[1] + (1600 / KM) * (180 / Math.PI)])!; R = Math.hypot(e[0] - cx, e[1] - cy);
      if (!q.globe) { // compass bezel
        bg.strokeStyle = P.ring; bg.lineWidth = 1; bg.beginPath(); bg.arc(cx, cy, R + 13, 0, 7); bg.stroke(); bg.strokeStyle = P.ringText; bg.beginPath();
        for (let a = 0; a < 360; a += 3) { const u = ((a - 90) * Math.PI) / 180, l = a % 30 ? (a % 15 ? 4 : 7) : 12; bg.moveTo(cx + Math.cos(u) * R, cy + Math.sin(u) * R); bg.lineTo(cx + Math.cos(u) * (R + l), cy + Math.sin(u) * (R + l)); } bg.globalAlpha = 0.6; bg.stroke(); bg.globalAlpha = 1;
        bg.font = '500 10px "Martian Mono", monospace'; bg.fillStyle = P.ringText; bg.textAlign = 'center'; bg.textBaseline = 'middle';
        for (let a = 0; a < 360; a += 30) { const u = ((a - 90) * Math.PI) / 180, x = cx + Math.cos(u) * (R + 25), y = cy + Math.sin(u) * (R + 25); if (y > 58 && y < h - 48) bg.fillText(String(a).padStart(3, '0'), x, y); } bg.textBaseline = 'alphabetic';
      }
      bg.font = '500 11px "Martian Mono", monospace'; bg.fillStyle = P.ringText; bg.textAlign = 'left';
      if (!q.globe) RINGS.forEach((r, n) => { const a = proj(ringGeo[n].coordinates[0].reduce((m, q) => (Math.abs(q[0] - CENTRE[0] + (q[1] - CENTRE[1])) < Math.abs(m[0] - CENTRE[0] + (m[1] - CENTRE[1])) && q[0] > CENTRE[0] ? q : m), [999, 999] as number[]) as [number, number]); if (a && a[0] < w - 60 && geoDistance(c, CENTRE) < 1.4) bg.fillText(`${r} km`, a[0] + 5, a[1] - 5); });
      bg.strokeStyle = P.centre; bg.lineWidth = 1; bg.beginPath(); bg.moveTo(cx - 6, cy); bg.lineTo(cx + 6, cy); bg.moveTo(cx, cy - 6); bg.lineTo(cx, cy + 6); bg.stroke();
      const visible = (ll: [number, number]) => !q.globe || geoDistance(c, ll) < 1.5;
      for (let i = 0; i < n; i++) { const ll: [number, number] = [dots[2 * i], dots[2 * i + 1]], a = proj(ll)!; px[i] = a[0]; py[i] = a[1]; pa[i] = Math.atan2(a[1] - cy, a[0] - cx); vis[i] = visible(ll) && a[0] > -4 && a[0] < w + 4 && a[1] > -4 && a[1] < h + 4 ? 1 : 0; }
      bankXY.current = q.showBanks === false ? [] : bankPts.flatMap((b) => { const a = proj([b[0].lng, b[0].lat]); return a && visible([b[0].lng, b[0].lat]) ? [{ x: a[0], y: a[1], b }] : []; });
      const cs: Cluster[] = [];
      const items = q.incidents.filter((i) => i.location && ageDays(i, q.now) >= 0).map((i) => ({ i, m: markerOf(i, q.now) })).sort((a, b) => RANK.indexOf(a.m) - RANK.indexOf(b.m));
      for (const { i, m } of items) {
        const ll: [number, number] = [i.location!.lng, i.location!.lat]; if (!visible(ll)) continue; const a = proj(ll)!;
        const hit = cs.find((z) => Math.hypot(z.x - a[0], z.y - a[1]) < 18); if (hit) { hit.items.push(i); continue; }
        cs.push({ x: a[0], y: a[1], items: [i], kind: m, place: i.location!.label.split(/[,(]/)[0].trim(), angle: Math.atan2(a[1] - cy, a[0] - cx) });
      }
      // Name a cluster after the city most of its records belong to.
      for (const z of cs) { const n2 = new Map<string, number>(); for (const i of z.items) { const l = i.location!.label.split(/[,(]/)[0].trim(); n2.set(l, (n2.get(l) ?? 0) + 1); } z.place = [...n2].sort((a, b) => b[1] - a[1])[0][0]; }
      clusters.current = cs;
    };

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const { w, h, d } = size.current, q = live.current, P = paint.c; if (!w) return;
      const dt = Math.min(60, t - prev); prev = t;
      const a = anim.current;
      if (a) { const u = Math.min(1, (t - a.t) / a.ms), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2; view.current = { c: [a.from.c[0] + (a.to.c[0] - a.from.c[0]) * e, a.from.c[1] + (a.to.c[1] - a.from.c[1]) * e], k: a.from.k * (a.to.k / a.from.k) ** e }; dirty.current = true; if (u === 1) anim.current = null; }
      if (dirty.current) { layout(); dirty.current = false; still = false; }
      if (q.reduced && still) return; still = true;
      if (!q.reduced) { const old = sweep; sweep += (dt / 1000) * (Math.PI * 2 / 7); if (sweep > Math.PI) { sweep -= Math.PI * 2; } if (old < -Math.PI / 2 && sweep >= -Math.PI / 2) sweepTick(); }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      if (!q.reduced) {
        g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
        const cg = g.createConicGradient(sweep, cx, cy); cg.addColorStop(0, `rgba(${P.beam},0)`); cg.addColorStop(0.78, `rgba(${P.beam},0)`); cg.addColorStop(1, `rgba(${P.beam},${P.beamA})`);
        g.fillStyle = cg; g.fillRect(0, 0, w, h); g.strokeStyle = P.beamLine; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R); g.stroke(); g.restore();
      }
      // The land is a field of phosphor dots that light as the beam passes and fade behind it.
      const s = Math.max(1.3, Math.min(3.6, 1.65 * Math.sqrt(view.current.k) * (q.globe ? 0.7 : 1))), L = 14, paths = Array.from({ length: L }, () => new Path2D());
      for (let i = 0; i < n; i++) if (vis[i]) { let z = sweep - pa[i]; z -= Math.floor(z / (Math.PI * 2)) * Math.PI * 2; paths[q.reduced ? 5 : Math.min(L - 1, Math.floor(Math.exp(-z * 0.85) * L))].rect(px[i] - s / 2, py[i] - s / 2, s, s); }
      paths.forEach((pp, i) => { const v = i / (L - 1); g.fillStyle = P.dot(v); g.fill(pp); });
      g.strokeStyle = P.tick; g.lineWidth = 1; g.beginPath(); for (const b of bankXY.current) { g.moveTo(b.x - 3, b.y); g.lineTo(b.x + 3, b.y); g.moveTo(b.x, b.y - 3); g.lineTo(b.x, b.y + 3); } g.stroke();

      const boxes: number[][] = clusters.current.map((c) => [c.x - 11, c.y - 11, c.x + 11, c.y + 11]);
      for (const c of clusters.current) {
        const col = P.mark[c.kind], sel = c.items.some((i) => i.id === q.selected), r = c.kind === 'grey' ? 6 : 7;
        let z = sweep - c.angle; z -= Math.floor(z / (Math.PI * 2)) * Math.PI * 2; const lit = q.reduced ? 0.5 : Math.exp(-z * 0.9);
        const fl = Math.min(...c.items.map((i) => (t - (flareAt.current.get(i.id) ?? -1e9)) / 1800));
        if (c.kind !== 'grey' || sel) { const gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, 30); gr.addColorStop(0, col + P.glow[lit > 0.5 ? 0 : 1]); gr.addColorStop(1, col + '00'); g.fillStyle = gr; g.fillRect(c.x - 30, c.y - 30, 60, 60); }
        if (!q.reduced && c.kind !== 'grey') { const u = z / 2.2; if (u < 1) { g.strokeStyle = col; g.globalAlpha = (1 - u) * 0.9; g.lineWidth = 1.4; g.beginPath(); g.arc(c.x, c.y, r + u * 24, 0, 7); g.stroke(); g.globalAlpha = 1; } }
        if (fl < 1) { g.strokeStyle = col; g.lineWidth = 2; for (const o of [0, 0.25]) { const u = fl - o; if (u > 0) { g.globalAlpha = 1 - u; g.beginPath(); g.arc(c.x, c.y, 8 + u * 70, 0, 7); g.stroke(); } } g.globalAlpha = 1; }
        g.lineJoin = 'round'; shape(g, c.kind, c.x, c.y, r); g.strokeStyle = P.halo; g.lineWidth = 4; g.stroke();
        if (c.kind === 'green') { g.fillStyle = P.hollow; g.fill(); g.strokeStyle = col; g.lineWidth = 2.6; g.stroke(); } else { g.fillStyle = col; g.fill(); }
        if (sel) { g.strokeStyle = P.select; g.lineWidth = 1.5; for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sy = k & 2 ? 1 : -1; g.beginPath(); g.moveTo(c.x + sx * 15, c.y + sy * 8); g.lineTo(c.x + sx * 15, c.y + sy * 15); g.lineTo(c.x + sx * 8, c.y + sy * 15); g.stroke(); } }
        // Labels: try four sides, keep the first that is clear.
        if (c.kind === 'grey' && view.current.k < 1.5 && !sel) continue;
        const name = c.items.length > 1 ? `${c.place} ${c.items.length}` : live.current.banks.find((b) => b.id === c.items[0].banks[0])?.short ?? '';
        g.font = '500 12px "Martian Mono", monospace'; const tw = g.measureText(name).width;
        const spots = [[c.x + 15, c.y - 7], [c.x - 15 - tw, c.y - 7], [c.x - tw / 2, c.y + 14], [c.x - tw / 2, c.y - 30]];
        const at = spots.find(([x, y]) => x > 4 && x + tw < w - 4 && !boxes.some((b) => b[0] < x + tw + 4 && b[2] > x - 4 && b[1] < y + 15 && b[3] > y - 1 && !(b[0] === c.x - 11 && b[1] === c.y - 11)));
        if (!at) continue; boxes.push([at[0], at[1], at[0] + tw, at[1] + 14]);
        g.textAlign = 'left'; g.textBaseline = 'top'; g.strokeStyle = P.halo; g.lineWidth = 4; g.strokeText(name, at[0], at[1] + 1); g.fillStyle = c.kind === 'grey' ? P.labelDim : P.label; g.fillText(name, at[0], at[1] + 1); g.textBaseline = 'alphabetic';
      }
    };
    raf = requestAnimationFrame(draw);

    /* pointer: drag to pan, pinch or wheel to zoom, tap to open */
    const pts = new Map<number, [number, number]>(); let moved = 0, pinch = 0;
    const at = (e: PointerEvent | WheelEvent): [number, number] => { const r = T.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const near = (x: number, y: number, tol = 20) => clusters.current.map((c) => ({ c, d: Math.hypot(c.x - x, c.y - y) })).filter((z) => z.d < tol).sort((a, b) => a.d - b.d)[0]?.c;
    const clampC = (c: [number, number]): [number, number] => live.current.globe ? [c[0], Math.max(-80, Math.min(80, c[1]))] : [Math.max(64, Math.min(101, c[0])), Math.max(3, Math.min(39, c[1]))];
    const zoomBy = (f: number, x?: number, y?: number) => {
      const v = view.current, k = Math.max(0.8, Math.min(live.current.globe ? 7 : 14, v.k * f)); const g0 = x !== undefined && proj.invert ? proj.invert([x, y!]) : null;
      const q = k / v.k; view.current = { k, c: g0 && !live.current.globe ? clampC([g0[0] + (v.c[0] - g0[0]) / q, g0[1] + (v.c[1] - g0[1]) / q]) : v.c }; anim.current = null; dirty.current = true;
    };
    const down = (e: PointerEvent) => { pts.set(e.pointerId, at(e)); moved = 0; T.setPointerCapture(e.pointerId); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } };
    const move = (e: PointerEvent) => {
      const xy = at(e), old = pts.get(e.pointerId);
      if (!old) { const c = near(...xy); const b = c ? undefined : bankXY.current.find((z) => Math.hypot(z.x - xy[0], z.y - xy[1]) < 9)?.b; T.style.cursor = c || b ? 'pointer' : 'grab'; setTip(c ? { x: c.x, y: c.y, c } : b ? { x: xy[0], y: xy[1], b } : null); return; }
      pts.set(e.pointerId, xy);
      if (pts.size === 2) { const [a, b] = [...pts.values()], z = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomBy(z / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = z; moved = 99; return; }
      const dx = xy[0] - old[0], dy = xy[1] - old[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 5) return; setTip(null); setList(null); anim.current = null;
      const v = view.current; const deg = 180 / Math.PI / proj.scale(); view.current = { k: v.k, c: clampC([v.c[0] - dx * deg, v.c[1] + dy * deg * Math.cos((v.c[1] * Math.PI) / 180)]) }; dirty.current = true;
    };
    const up = (e: PointerEvent) => {
      const xy = at(e), was = pts.delete(e.pointerId); pinch = 0; if (!was || moved > 6 || e.type === 'pointercancel') return;
      const c = near(...xy, 24); setTip(null);
      if (!c) { const b = bankXY.current.find((z) => Math.hypot(z.x - xy[0], z.y - xy[1]) < 12)?.b; if (b?.length === 1) live.current.onBank?.(b[0].id); setList(null); return; }
      if (c.items.length === 1) { setList(null); live.current.onSelect(c.items[0].id); return; }
      const ls = c.items.map((i) => i.location!), spread = Math.max(...ls.map((l) => geoDistance([l.lng, l.lat], [ls[0].lng, ls[0].lat]) * KM));
      if (spread > 25 && view.current.k < 9 && !live.current.globe) go({ c: [ls.reduce((s, l) => s + l.lng, 0) / ls.length, ls.reduce((s, l) => s + l.lat, 0) / ls.length], k: Math.min(12, view.current.k * 2.6) }); else setList(c);
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), ...at(e)); setTip(null); setList(null); };
    const leave = () => setTip(null); const btn = (e: Event) => { const f = (e as CustomEvent).detail as number; go({ c: view.current.c, k: Math.max(0.8, Math.min(12, view.current.k * f)) }, 320); };
    T.addEventListener('pointerdown', down); T.addEventListener('pointermove', move); T.addEventListener('pointerup', up); T.addEventListener('pointercancel', up); T.addEventListener('pointerleave', leave); T.addEventListener('wheel', wheel, { passive: false }); T.addEventListener('zoomby', btn);
    const look = () => { dirty.current = true; }; addEventListener('bankscan:look', look);
    void document.fonts?.ready.then(() => { dirty.current = true; });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('bankscan:look', look); for (const [k, f] of Object.entries({ pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: leave, wheel, zoomby: btn })) T.removeEventListener(k, f as any); };
  }, [bankPts]);

  const zoom = (f: number) => top.current?.dispatchEvent(new CustomEvent('zoomby', { detail: f }));
  const short = (i: Incident) => i.banks.map((id) => p.banks.find((b) => b.id === id)?.short).join(', ');
  const place = (x: number, y: number) => ({ left: Math.max(8, Math.min(x + 18, size.current.w - 288)), top: Math.max(8, Math.min(y - 12, size.current.h - 130)) });
  return <div className="radar deep" ref={box}>
    <canvas ref={base} aria-hidden="true" />
    <canvas ref={top} className="hit" role="img" aria-label={`Map of India with ${p.incidents.filter((i) => ageDays(i, p.now) >= 0).length} reported incidents. The same records are listed in the feed and on the Incidents page.`} />
    <div className="r-regions" role="group" aria-label="Region">
      {(Object.keys(REGIONS) as Region[]).map((r) => <button key={r} aria-pressed={p.region === r} onClick={() => { if (p.region === r) go({ c: [...REGIONS[r].c] as [number, number], k: REGIONS[r].k }); p.onRegion(r); }}>{r}</button>)}
    </div>
    <div className="r-zoom"><button aria-label="Zoom in" onClick={() => zoom(1.7)}>+</button><button aria-label="Zoom out" onClick={() => zoom(1 / 1.7)}>−</button><button aria-pressed={p.globe} onClick={() => p.onGlobe(!p.globe)}>{p.globe ? 'Map' : 'Globe'}</button></div>
    {p.legend !== false && <ul className="legend">{RANK.map((m) => <li key={m}><Glyph kind={m} />{MARKER_LABEL[m]}</li>)}</ul>}
    {tip && !list && <div className="tip" style={place(tip.x, tip.y)}>
      {tip.c ? tip.c.items.length === 1 ? <><b>{short(tip.c.items[0])}</b> {tip.c.items[0].title}<small>{SEVERITY[tip.c.items[0].severity]}, {VERIFICATION[tip.c.items[0].verification].toLowerCase()}, {fmtDate(tip.c.items[0].reported)}</small><small>Marker: {tip.c.items[0].location!.label}</small></> : <><b>{tip.c.place}</b> {tip.c.items.length} records near here<small>Select to open or zoom in</small></>
        : <><b>{tip.b![0].hq}</b> {tip.b!.length === 1 ? `${tip.b![0].name} headquarters` : `${tip.b!.length} headquarters: ${tip.b!.map((b) => b.short).join(', ')}`}</>}
    </div>}
    {list && <div className="tip picker" style={{ left: Math.max(8, Math.min(list.x + 18, size.current.w - 330)), top: Math.max(8, Math.min(list.y - 20, size.current.h - 320)) }}>
      <header><b>{list.place}</b><button aria-label="Close list" onClick={() => setList(null)}>✕</button></header>
      {[...list.items].sort((a, b) => b.reported.localeCompare(a.reported)).map((i) => <button key={i.id} onClick={() => { setList(null); p.onSelect(i.id); }}><Glyph kind={markerOf(i, p.now)} /><span><b>{short(i)}</b> {i.title}<small>{fmtDate(i.reported)}</small></span></button>)}
    </div>}
    {p.children}
  </div>;
}
