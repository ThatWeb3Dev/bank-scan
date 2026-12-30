import { useEffect, useMemo, useRef, useState } from 'react';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import type { Severity, Snapshot } from '../lib/types';
import { SEVERITY, VERIFICATION, fmtDate } from '../lib/labels';
import { paint } from './theme';

type Kind = 'bank' | 'network' | 'vendor' | 'infra' | 'service' | 'incident';
interface N extends SimulationNodeDatum { id: string; label: string; kind: Kind; ref?: string; deg: number; sev?: Severity }
interface E { source: N; target: N; text: string; incident: string }
export const KINDS: Record<Kind, [string, string]> = { incident: ['Incident', 'var(--for)'], bank: ['Bank or lender', 'var(--fcy)'], network: ['Payment network', 'var(--fgr)'], vendor: ['Vendor', 'var(--vi)'], infra: ['Infrastructure', 'var(--bl)'], service: ['Affected service or group', 'var(--fgy)'] };
/** Vendors named in the records are drawn once even when a bank record exists under the same name. */
export function build(s: Snapshot) {
  const nodes = new Map<string, N>(), edges: E[] = []; const byName = new Map(s.banks.map((b) => [b.name.toLowerCase(), b])); s.banks.forEach((b) => (b.aliases ?? []).forEach((a) => byName.set(a.toLowerCase(), b)));
  const add = (id: string, label: string, kind: Kind, ref?: string, sev?: Severity) => { let n = nodes.get(id); if (!n) nodes.set(id, (n = { id, label, kind, ref, deg: 0, sev })); return n; };
  const link = (a: N, b: N, text: string, incident: string) => { if (edges.some((e) => e.source === a && e.target === b)) return; a.deg++; b.deg++; edges.push({ source: a, target: b, text, incident }); };
  for (const i of s.incidents) {
    const n = add(i.id, i.title, 'incident', i.id, i.severity);
    const bankNode = (id: string) => { const b = s.banks.find((x) => x.id === id)!; return add('b:' + id, b.type === 'infra' ? (id === 'npci' ? 'NPCI' : b.name) : b.short, id === 'npci' ? 'network' : b.type === 'infra' ? 'vendor' : 'bank', id); };
    i.banks.forEach((id) => link(bankNode(id), n, 'named in', i.id));
    i.entities.forEach((e) => { const b = byName.get(e.name.toLowerCase()); link(n, b ? bankNode(b.id) : add('e:' + e.name, e.name, e.type), e.relation, i.id); });
    i.services.forEach((v) => { if (!byName.has(v.toLowerCase()) && !i.entities.some((e) => e.name === v)) link(n, add('e:' + v, v, 'service'), 'affected service', i.id); });
  }
  return { nodes: [...nodes.values()], edges };
}

export function Graph({ s, reduced, onSelect, onBank }: { s: Snapshot; reduced: boolean; onSelect: (id: string) => void; onBank: (id: string) => void }) {
  const [hide, setHide] = useState<Kind[]>(['service']); const [sel, setSel] = useState<string | null>(null); const [recent, setRecent] = useState(false);
  const g = useMemo(() => { const x = build({ ...s, incidents: recent ? s.incidents.filter((i) => i.reported >= '2026') : s.incidents }); const nodes = x.nodes.filter((n) => !hide.includes(n.kind)); return { nodes, edges: x.edges.filter((e) => !hide.includes(e.source.kind) && !hide.includes(e.target.kind)) }; }, [s, hide, recent]);
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), st = useRef({ sel, hover: null as N | null, x: 0, y: 0, k: 1 }); st.current.sel = sel;
  useEffect(() => {
    const c = cv.current!, ctx = c.getContext('2d')!; let w = 0, h = 0, raf = 0; const d = Math.min(2, devicePixelRatio || 1); const v = st.current; let fitted = false;
    const near = new Map<string, Set<string>>(); g.edges.forEach((e) => { for (const [a, b] of [[e.source.id, e.target.id], [e.target.id, e.source.id]]) near.set(a, (near.get(a) ?? new Set()).add(b)); });
    const R = (n: N) => (n.kind === 'incident' ? 5 : 6 + Math.sqrt(n.deg) * 2.6);
    const sim = forceSimulation(g.nodes).force('l', forceLink<N, any>(g.edges).distance(64).strength(0.55)).force('q', forceManyBody().strength(-190).distanceMax(420)).force('x', forceX().strength(0.055)).force('y', forceY().strength(0.075)).force('c', forceCollide<N>((n) => R(n) + 13)).stop();
    for (let i = 0; i < 260; i++) sim.tick();
    const fit = () => { const xs = g.nodes.map((n) => n.x!), ys = g.nodes.map((n) => n.y!); if (!xs.length) return; const [x0, x1, y0, y1] = [Math.min(...xs) - 50, Math.max(...xs) + 70, Math.min(...ys) - 30, Math.max(...ys) + 40]; v.k = Math.min(1.6, w / (x1 - x0), h / (y1 - y0)); v.x = w / 2 - ((x0 + x1) / 2) * v.k; v.y = h / 2 - ((y0 + y1) / 2) * v.k; };
    const ro = new ResizeObserver(() => { const r = box.current!.getBoundingClientRect(); w = r.width; h = r.height; c.width = w * d; c.height = h * d; if (!fitted || w) { fit(); fitted = true; } }); ro.observe(box.current!);
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw); const P = paint.c; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h); ctx.translate(v.x, v.y); ctx.scale(v.k, v.k);
      const f = v.hover?.id ?? v.sel, on = (id: string) => !f || id === f || near.get(f)?.has(id);
      for (const [i, e] of g.edges.entries()) { const hot = f && (e.source.id === f || e.target.id === f); ctx.strokeStyle = hot ? P.edgeHot : P.edge; ctx.globalAlpha = f && !hot ? 0.25 : 1; ctx.lineWidth = hot ? 1.6 : 1; ctx.beginPath(); ctx.moveTo(e.source.x!, e.source.y!); ctx.lineTo(e.target.x!, e.target.y!); ctx.stroke();
        if (!reduced && (hot || !f)) { const u = (t / 2600 + i * 0.37) % 1; ctx.fillStyle = hot ? P.sparkHot : P.spark; ctx.fillRect(e.source.x! + (e.target.x! - e.source.x!) * u - 1, e.source.y! + (e.target.y! - e.source.y!) * u - 1, 2, 2); } }
      const boxes: number[][] = g.nodes.map((n) => [n.x! - R(n), n.y! - R(n), n.x! + R(n), n.y! + R(n)]);
      for (const n of [...g.nodes].sort((a, b) => +(b.id === f) - +(a.id === f) || b.deg - a.deg)) {
        ctx.globalAlpha = on(n.id) ? 1 : 0.22; const r = R(n), x = n.x!, y = n.y!; ctx.beginPath(); if (n.kind === 'incident') { ctx.moveTo(x, y - r * 1.4); ctx.lineTo(x + r * 1.4, y); ctx.lineTo(x, y + r * 1.4); ctx.lineTo(x - r * 1.4, y); ctx.closePath(); ctx.fillStyle = P.sev[n.sev!]; ctx.fill(); } else { ctx.arc(x, y, r, 0, 7); ctx.fillStyle = P.node; ctx.fill(); ctx.strokeStyle = P.kind[n.kind as keyof typeof P.kind]; ctx.lineWidth = 2.2; ctx.stroke(); }
        if (n.id === v.sel) { ctx.strokeStyle = P.select; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.stroke(); }
        if (n.kind === 'incident' && n.id !== f && !(f && near.get(f)?.has(n.id))) continue;
        const fs = 12 / Math.min(1.25, Math.max(0.55, v.k)), text = n.label.length > 40 ? n.label.slice(0, 38) + '…' : n.label; ctx.font = `500 ${fs}px "Anek Latin", sans-serif`; const tw = ctx.measureText(text).width, bx = [x - tw / 2, y + r + 4, x + tw / 2, y + r + 5 + fs];
        if (n.id !== f && boxes.some((b) => b[0] < bx[2] && b[2] > bx[0] && b[1] < bx[3] && b[3] > bx[1])) continue; boxes.push(bx); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.strokeStyle = P.halo; ctx.lineWidth = 3.5; ctx.strokeText(text, x, y + r + 4); ctx.fillStyle = P.nodeText; ctx.fillText(text, x, y + r + 4);
      } ctx.globalAlpha = 1;
    }; raf = requestAnimationFrame(draw);
    const pos = (e: PointerEvent | WheelEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const pick = (e: PointerEvent) => { const [x, y] = pos(e).map((q, i) => (q - (i ? v.y : v.x)) / v.k); return g.nodes.map((n) => ({ n, z: Math.hypot(n.x! - x, n.y! - y) - R(n) })).filter((q) => q.z < 9 / v.k).sort((a, b) => a.z - b.z)[0]?.n ?? null; };
    let drag: { p: number[]; n: N | null; m: number } | null = null;
    const dn = (e: PointerEvent) => { drag = { p: pos(e), n: pick(e), m: 0 }; c.setPointerCapture(e.pointerId); };
    const mv = (e: PointerEvent) => { if (!drag) { v.hover = pick(e); c.style.cursor = v.hover ? 'pointer' : 'grab'; return; } const q = pos(e), dx = q[0] - drag.p[0], dy = q[1] - drag.p[1]; drag.m += Math.abs(dx) + Math.abs(dy); drag.p = q; if (drag.m < 4) return; if (drag.n) { drag.n.x! += dx / v.k; drag.n.y! += dy / v.k; } else { v.x += dx; v.y += dy; } };
    const u = () => { if (drag && drag.m < 4) setSel(drag.n?.id ?? null); drag = null; }; const wh = (e: WheelEvent) => { e.preventDefault(); const q = pos(e), z = Math.max(0.3, Math.min(4, v.k * Math.exp(-e.deltaY * 0.0015))); v.x = q[0] - ((q[0] - v.x) / v.k) * z; v.y = q[1] - ((q[1] - v.y) / v.k) * z; v.k = z; };
    const lv = () => { v.hover = null; };
    c.addEventListener('pointerdown', dn); c.addEventListener('pointermove', mv); c.addEventListener('pointerup', u); c.addEventListener('pointercancel', u); c.addEventListener('pointerleave', lv); c.addEventListener('wheel', wh, { passive: false });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); for (const [k, f2] of Object.entries({ pointerdown: dn, pointermove: mv, pointerup: u, pointercancel: u, pointerleave: lv, wheel: wh })) c.removeEventListener(k, f2 as any); };
  }, [g, reduced]);
  const node = g.nodes.find((n) => n.id === sel); const es = node ? g.edges.filter((e) => e.source === node || e.target === node) : [];
  return <div className="split graphpage"><div className="graphbox deep" ref={box}><canvas ref={cv} role="img" aria-label={`Network of ${g.nodes.length} nodes and ${g.edges.length} documented links. Use the list beside it to browse.`} />
    <div className="gkey" role="group" aria-label="Show or hide node types">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} aria-pressed={!hide.includes(k)} disabled={k === 'incident'} onClick={() => setHide(hide.includes(k) ? hide.filter((x) => x !== k) : [...hide, k])}><i style={{ background: k === 'incident' ? 'linear-gradient(90deg,var(--frd) 33%,var(--for) 33% 66%,var(--fye) 66%)' : KINDS[k][1] }} />{KINDS[k][0]}</button>)}<button aria-pressed={recent} onClick={() => setRecent(!recent)}>2026 only</button></div></div>
    <section className="side">{node ? <><h2>{node.label}</h2><p className="dim">{KINDS[node.kind][0]}, {es.length} documented {es.length === 1 ? 'link' : 'links'}</p>
      {node.kind === 'bank' || (node.ref && node.kind !== 'incident') ? <button className="btn" onClick={() => onBank(node.ref!)}>Open profile</button> : node.kind === 'incident' ? <button className="btn" onClick={() => onSelect(node.ref!)}>Open record</button> : null}
      <ul className="links">{es.map((e, n) => { const o = e.source === node ? e.target : e.source, i = s.incidents.find((x) => x.id === e.incident)!; return <li key={n}><button onClick={() => (o.kind === 'incident' ? onSelect(o.ref!) : setSel(o.id))}><b>{o.label}</b><span>{e.text}</span></button><small>{SEVERITY[i.severity]}, {VERIFICATION[i.verification].toLowerCase()}, {fmtDate(i.reported)}. Source: {i.sources[0].publisher}</small></li>; })}</ul></>
      : <><h2>Who appears in the same reports</h2><p>Each line means a source on file names both ends in one incident. A line does not show an attack path or a technical dependency.</p><p className="dim">Select a node to see its links. Drag to move, scroll to zoom.</p><h3>Most connected</h3><ul className="links">{g.nodes.filter((n) => n.kind !== 'incident').sort((a, b) => b.deg - a.deg).slice(0, 8).map((n) => <li key={n.id}><button onClick={() => setSel(n.id)}><b>{n.label}</b><span>{n.deg} {n.deg === 1 ? 'incident' : 'incidents'}</span></button></li>)}</ul></>}</section></div>;
}
