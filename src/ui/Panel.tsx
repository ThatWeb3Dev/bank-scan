import { useEffect, useRef } from 'react';
import type { Incident, Snapshot } from '../lib/types';
import { CATEGORY, KIND, STATUS, crore, fmtDate, fmtStamp } from '../lib/labels';
import { markerOf } from '../lib/analytics';
import { Mark, Sev, Src, Ver, href } from './parts';
import { Glyph } from './Radar';

const STEPS = ['new', 'ongoing', 'contained', 'resolved'] as const;

export function Panel({ i, s, now, onClose, onBank, watched, onWatch }: { i: Incident; s: Snapshot; now: number; onClose: () => void; onBank: (id: string) => void; watched: string[]; onWatch: (id: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); ref.current?.scrollTo(0, 0); }, [i.id]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const b = s.banks.find((x) => x.id === i.banks[0]); const single = i.banks.length === 1;
  return <aside className="panel" ref={ref} tabIndex={-1} role="dialog" aria-label={`Incident record: ${i.title}`}>
    <div className="ph deep"><header><Mark b={b} big /><div><p className="p-bank">{i.banks.map((id, n) => <span key={id}>{n > 0 && ', '}<button className="lk" onClick={() => onBank(id)}>{s.banks.find((x) => x.id === id)?.name}</button></span>)}</p><small className="mono">{i.id}</small></div><button className="x" onClick={onClose} aria-label="Close record">✕</button></header>
    <h2>{i.title}</h2>
    <p className="chips"><Sev s={i.severity} /><Ver v={i.verification} /><span className="pill">{CATEGORY[i.category]}</span></p></div>
    <div className="pb"><ol className="steps" aria-label={`Status: ${STATUS[i.status]}`}>{STEPS.map((x, n) => { const at = STEPS.indexOf(i.status as typeof STEPS[number]); return <li key={x} className={at >= n ? 'on' : ''} aria-current={at === n ? 'step' : undefined}>{STATUS[x]}</li>; })}</ol>{i.status === 'unknown' && <p className="dim">No source on file states where this case stands.</p>}
    {i.origin !== 'curated' && <p className="note amber">{i.origin === 'ai' ? 'Extracted by AI from the linked reports. A person has not reviewed it.' : 'Created by keyword rules from the linked report. A person has not reviewed it.'}</p>}
    {!i.malicious && <p className="note cyan">The sources do not establish a cyberattack.</p>}
    <dl className="times"><div><dt>Occurred</dt><dd>{i.occurred ? fmtDate(i.occurred) + (i.occurred_end ? ` to ${fmtDate(i.occurred_end)}` : '') : 'Not stated'}</dd></div><div><dt>Reported</dt><dd>{fmtStamp(i.reported)}</dd></div><div><dt>Added here</dt><dd>{fmtStamp(i.added)}</dd></div><div><dt>Status</dt><dd><Glyph kind={markerOf(i, now)} /> {STATUS[i.status]}</dd></div></dl>
    <h3>Summary</h3><p>{i.summary}</p>
    <h3>Known impact</h3><p>{i.impact}</p>
    {(i.loss_crore || i.loss_note) && <p className="loss">{i.loss_crore ? <b>{crore(i.loss_crore)}</b> : null} <span>{i.loss_note}</span></p>}
    {i.services.length > 0 && <p className="tags">{i.services.map((x) => <span key={x}>{x}</span>)}</p>}
    {i.latest && <><h3>Latest development</h3><p>{i.latest}</p></>}
    <h3>Official response</h3>{i.official.length ? i.official.map((o, n) => <blockquote key={n}><p>{o.text}</p><footer>{o.by}{o.date && `, ${fmtDate(o.date)}`}{i.sources[o.src] && <> (<Src s={i.sources[o.src]} />)</>}</footer></blockquote>) : <p className="dim">No official statement is on file.</p>}
    <h3>Timeline</h3><ol className="tl">{i.timeline.map((t, n) => <li key={n}><time>{fmtDate(t.date)}</time><p>{t.text} {t.src !== undefined && i.sources[t.src] && <Src s={i.sources[t.src]} n={t.src + 1} />}</p></li>)}</ol>
    {i.entities.length > 0 && <><h3>Named in the reports</h3><ul className="ents">{i.entities.map((e) => <li key={e.name}><b>{e.name}</b> {e.relation}</li>)}</ul></>}
    <h3>Sources</h3><ol className="srcs">{i.sources.map((x) => <li key={x.url}><a href={href(x.url)} target="_blank" rel="noopener noreferrer">{x.title}</a><small>{x.publisher}, {x.published ? fmtDate(x.published) : 'date not listed'}. {KIND[x.kind]}</small></li>)}</ol>
    {i.location && <p className="dim">Map marker: {i.location.label}. {i.location.basis === 'headquarters' && 'It shows the institution, not where an attack came from.'}</p>}
    {single && b && <button className="btn" onClick={() => onWatch(b.id)} aria-pressed={watched.includes(b.id)}>{watched.includes(b.id) ? `Unwatch ${b.short}` : `Watch ${b.name}`}</button>}</div>
  </aside>;
}
