import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from '../lib/types';
import { BANK_TYPE_LABEL } from '../lib/seed/banks';
import { fmtDate } from '../lib/labels';
import { markerOf } from '../lib/analytics';
import { Mark, names } from './parts';
import { Glyph } from './Radar';
import { Icon } from './icons';

interface Hit { key: string; group: string; label: string; note: string; icon: React.ReactNode; run: () => void }
/** Jump to any page, bank or incident. Opens with Ctrl or Cmd + K, or "/". */
export function Palette({ s, now, pages, onClose, go, open, bank }: { s: Snapshot; now: number; pages: readonly (readonly [string, string, string])[]; onClose: () => void; go: (h: string) => void; open: (id: string) => void; bank: (id: string) => void }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0); const list = useRef<HTMLDivElement>(null);
  const hits = useMemo<Hit[]>(() => {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean), has = (t: string) => w.every((x) => t.toLowerCase().includes(x));
    const b = s.banks.filter((x) => has(`${x.name} ${x.short} ${x.hq} ${(x.aliases ?? []).join(' ')}`)).slice(0, w.length ? 6 : 0).map((x): Hit => ({ key: 'b' + x.id, group: 'Banks', label: x.name, note: `${BANK_TYPE_LABEL[x.type]}, ${x.hq}`, icon: <Mark b={x} />, run: () => bank(x.id) }));
    const i = s.incidents.filter((x) => has(`${x.title} ${names(x, s.banks, true)} ${names(x, s.banks)} ${x.services.join(' ')}`)).slice(0, w.length ? 8 : 5).map((x): Hit => ({ key: x.id, group: w.length ? 'Incidents' : 'Latest incidents', label: x.title, note: `${names(x, s.banks)}, ${fmtDate(x.reported)}`, icon: <Glyph kind={markerOf(x, now)} size={16} />, run: () => open(x.id) }));
    const p = pages.filter(([, l]) => has(l)).map(([k, l]): Hit => ({ key: 'p' + k, group: 'Pages', label: l, note: '', icon: <Icon n={k} size={18} />, run: () => go(k) }));
    return w.length ? [...b, ...i, ...p] : [...i, ...p];
  }, [q, s]);
  useEffect(() => { setAt(0); }, [q]); useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const run = (h?: Hit) => { if (h) { onClose(); h.run(); } };
  const key = (e: React.KeyboardEvent) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(hits.length - 1, a + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); } else if (e.key === 'Enter') { e.preventDefault(); run(hits[at]); } else if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
  return <div className="pal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><div role="dialog" aria-label="Search" onKeyDown={key}>
    <label><Icon n="search" /><input autoFocus id="palq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a bank, incident or page" aria-label="Search a bank, incident or page" aria-controls="pall" aria-activedescendant={hits[at] ? 'h-' + hits[at].key : undefined} /><kbd>esc</kbd></label>
    <div className="palr" id="pall" role="listbox" ref={list}>{hits.map((h, n) => <div key={h.key}>{(!n || hits[n - 1].group !== h.group) && <p>{h.group}</p>}<button id={'h-' + h.key} role="option" tabIndex={-1} aria-selected={n === at} onPointerMove={() => setAt(n)} onClick={() => run(h)}><span className="pi">{h.icon}</span><b>{h.label}</b><small>{h.note}</small></button></div>)}{!hits.length && <p className="none">Nothing matches “{q}”. Try a bank’s short name, such as SBI.</p>}</div></div></div>;
}
