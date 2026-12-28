import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Incident, Snapshot } from '../lib/types';
import { CATEGORY, SEVERITY, VERIFICATION, ago, fmtShort, fmtStamp } from '../lib/labels';
import { ageDays, countBy, dataAsOf, metrics, threatIndex, trend, type MetricKey } from '../lib/analytics';
import { Columns, Count, Gauge, Mark, Pulse, Rows, SEV_HEX, Ver, names } from './parts';
import { Radar, type Region } from './Radar';
import { Panel } from './Panel';
import { Graph } from './Graph';
import { Alerts, Analyst, Banks, IndexPage, Incidents, Newsroom, RadarPage, Reports, Settings, type Ctx, type Prefs } from './views';
import { isPreview, store } from './client';
import { alertTone, sound } from './audio';
import { applyTheme } from './theme';

const NAV = [['overview', 'Overview'], ['live-radar', 'Live Radar'], ['incidents', 'Incidents'], ['banks', 'Banks'], ['threat-index', 'Threat Index'], ['graph', 'Intelligence Graph'], ['newsroom', 'Newsroom'], ['analyst', 'AI Analyst'], ['reports', 'Reports'], ['alerts', 'Alerts'], ['preferences', 'Settings']] as const;
const BOOT = ['Initialising intelligence engine', 'Connecting public data sources', 'Synchronising banking network', 'Loading cyber radar', 'Intelligence system online'];

function useMotion(m: Prefs['motion']) { const [r, set] = useState(false); useEffect(() => { const q = matchMedia('(prefers-reduced-motion: reduce)'); const f = () => set(m === 'reduced' || (m === 'auto' && q.matches)); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, [m]); return r; }
function Clock() { const [t, set] = useState(''); useEffect(() => { const f = () => set(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' })); f(); const i = setInterval(f, 1000); return () => clearInterval(i); }, []); return <time className="clock" suppressHydrationWarning>{t} IST</time>; }

function Boot({ ready, done }: { ready: boolean; done: () => void }) {
  const [n, set] = useState(1); useEffect(() => { if (n < BOOT.length - 1 || (n === BOOT.length - 1 && ready)) { const t = setTimeout(() => set(n + 1), 360); return () => clearTimeout(t); } if (n === BOOT.length) { const t = setTimeout(done, 520); return () => clearTimeout(t); } }, [n, ready]);
  return <div className="boot" onClick={done} role="status" aria-label="Starting"><div><p className="bootmark">Bank Scan</p>{BOOT.map((l, i) => <p key={l} className={i < n ? 'on' : ''}>{l.toUpperCase()}{i === BOOT.length - 1 ? '.' : '...'}</p>)}<button className="lk" onClick={done}>Skip</button></div></div>;
}

export function Feed({ c, big, fresh }: { c: Ctx; big?: boolean; fresh: Set<string> }) {
  return <section className="feed" aria-label="Intelligence feed"><header><h2>Intelligence feed</h2><span className="mono">{c.s.incidents.length} records</span></header>
    <ol>{c.s.incidents.slice(0, big ? 40 : 30).map((i) => { const res = i.status === 'resolved', tag = res ? 'Resolved' : i.severity === 'critical' && i.verification === 'confirmed' ? 'Critical' : i.verification === 'disputed' ? 'Disputed' : 'Reported'; return <li key={i.id} className={fresh.has(i.id) ? 'new' : ''}><button onClick={() => c.open(i.id)} aria-current={c.selected === i.id || undefined}>
      <span className="f1"><Mark b={c.s.banks.find((b) => b.id === i.banks[0])} /><span className={`ftag ${res ? 'g' : tag === 'Critical' ? 'r' : tag === 'Disputed' ? 'y' : 'o'}`}>{tag}</span><span className="fc">{CATEGORY[i.category]}</span><time>{fmtShort(i.reported)}{i.reported.slice(0, 4) !== String(new Date(c.now).getFullYear()) && ` ${i.reported.slice(0, 4)}`}</time></span>
      <strong>{i.title.toLowerCase().startsWith(names(i, c.s.banks, true).toLowerCase()) ? '' : `${names(i, c.s.banks, i.banks.length < 3)}: `}{i.title}</strong>
      <span className="f2"><span className="sevline"><i style={{ background: SEV_HEX[i.severity] }} />{SEVERITY[i.severity]}</span><Ver v={i.verification} /><span className="pub">{i.sources[0].publisher}</span></span><span className="read">Read full record</span></button></li>; })}</ol></section>;
}

function Ticker({ c, still }: { c: Ctx; still: boolean }) {
  const l = c.s.incidents.filter((i) => i.verification === 'confirmed' && ageDays(i, c.now) < 120).slice(0, 12); const reg = c.s.articles.filter((a) => a.topic === 'regulator').slice(0, 3);
  const row = (k: string) => <div key={k} aria-hidden={k === 'b' || undefined}>{l.map((i) => <button key={i.id} tabIndex={k === 'b' ? -1 : 0} onClick={() => c.open(i.id)}><b>{names(i, c.s.banks)}</b> {i.title} <time>{fmtShort(i.reported)}</time></button>)}{reg.map((a) => <button key={a.id} tabIndex={k === 'b' ? -1 : 0} onClick={() => c.go('newsroom')}><b>RBI</b> {a.title} <time>{fmtShort(a.published)}</time></button>)}</div>;
  return <div className={`ticker${still ? ' still' : ''}`} aria-label="Verified headlines"><span className="tk">Confirmed</span><div className="tw" style={{ '--n': l.length + reg.length } as React.CSSProperties}>{row('a')}{!still && row('b')}</div></div>;
}

function Overview({ c, metric, fresh, command }: { c: Ctx; metric: (k: MetricKey) => void; fresh: Set<string>; command: boolean }) {
  const [region, setRegion] = useState<Region>('India'), [globe, setGlobe] = useState(false); const m = metrics(c.s.incidents, c.now), last = c.s.incidents.reduce((a, i) => (i.updated > a ? i.updated : a), '');
  const mo = trend(c.s.incidents, 'month', c.now).slice(-12), cats = countBy(c.s.incidents.filter((i) => ageDays(i, c.now) <= 365), (i) => i.category).slice(0, 6); const flare = useMemo(() => [...fresh], [fresh]);
  return <div className="ov"><div className="metrics">{m.map((x) => <button key={x.key} className={`m-${x.key}`} onClick={() => metric(x.key)}><b><Count v={x.value} still={c.reduced} /></b><span>{x.label}</span></button>)}<div className="m-upd"><b>{c.s.mode === 'preview' ? '28 Dec' : ago(c.s.last_sync ?? last, Date.now())}</b><span>Latest intelligence</span></div></div>
    <section className="left"><h2>Banking Cyber Threat Index</h2><button className="gbtn" onClick={() => c.go('threat-index')} aria-label="Open the threat index and its method"><Gauge ix={c.ix} size={command ? 340 : 262} /></button><p className="cap">Publicly reported activity. Not an RBI rating or a measure of network security. <button className="lk" onClick={() => c.go('threat-index')}>Method</button></p>
      <h2>Intelligence pulse</h2><Pulse dates={c.s.articles.map((a) => a.published)} now={c.now} /><p className="cap">Articles per day, last 45 days</p>
      <h2>Reports by month</h2><Columns h={118} data={mo.map((b) => ({ label: b.label.split(' ')[0], segs: (['critical', 'high', 'medium', 'low'] as const).map((k) => ({ v: b.items.filter((i: Incident) => i.severity === k).length, c: SEV_HEX[k], name: SEVERITY[k] })) }))} />
      <h2>Categories, past year</h2><Rows data={cats.map(([k, v]) => ({ k, label: CATEGORY[k], v }))} /></section>
    <div className="centre"><Radar incidents={c.s.incidents} banks={c.s.banks} now={c.now} selected={c.selected} onSelect={c.open} onBank={c.bank} region={region} onRegion={setRegion} globe={globe} onGlobe={setGlobe} reduced={c.reduced} flare={flare} /></div>
    <Feed c={c} fresh={fresh} big={command} /><Ticker c={c} still={c.reduced} /></div>;
}

const EMPTY = new Set<string>();
export default function App({ initial }: { initial?: Snapshot }) {
  const [s, setS] = useState<Snapshot | null>(initial ?? null), [err, setErr] = useState(''), [route, setRoute] = useState('overview'), [sel, setSel] = useState<string | null>(null), [bankId, setBank] = useState<string | null>(null), [metric, setMetric] = useState<MetricKey | null>(null), [cmd, setCmd] = useState(false), [link, setLink] = useState<'live' | 'retry'>('retry');
  const [prefs, setP] = useState<Prefs>({ sound: false, motion: 'auto', boot: true, theme: 'light' }), [watched, setW] = useState<string[]>([]), [notify, setN] = useState(false), [boot, setBoot] = useState<boolean | null>(null), [fresh, setFresh] = useState<Set<string>>(EMPTY), [tick, setTick] = useState(() => Date.now());
  const reduced = useMotion(prefs.motion), known = useRef<Set<string> | null>(null), ref = useRef({ watched, notify }); ref.current = { watched, notify };
  useEffect(() => { const p = store<Prefs>('prefs', { sound: false, motion: 'auto', boot: true, theme: 'light' })[0]; setP(p); applyTheme(p.theme ?? 'light'); sound.on = p.sound; setW(store<string[]>('watch', [])[0]); setN(store('notify', false)[0]); let seen = false; try { seen = !!sessionStorage.getItem('bankscan:boot'); } catch { /* fine */ } setBoot(p.boot && !seen && !location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  const prefsSet = (p: Prefs) => { setP(p); applyTheme(p.theme ?? 'light'); store('prefs', p)[1](p); sound.on = p.sound; if (p.sound && !prefs.sound) alertTone(); };
  const watch = useCallback((id: string) => setW((w) => { const n = w.includes(id) ? w.filter((x) => x !== id) : [...w, id]; store('watch', n)[1](n); return n; }), []);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/snapshot'); if (!r.ok) throw new Error(); const n = (await r.json()) as Snapshot; const ids = new Set(n.incidents.map((i) => i.id));
      if (known.current) { const add = n.incidents.filter((i) => !known.current!.has(i.id)); if (add.length) { setFresh(new Set(add.map((i) => i.id))); alertTone(); if (ref.current.notify && Notification.permission === 'granted') for (const i of add.filter((x) => (x.severity === 'critical' && x.verification !== 'unverified' && x.verification !== 'disputed') || x.banks.some((b) => ref.current.watched.includes(b)))) new Notification(`[${VERIFICATION[i.verification]}] ${names(i, n.banks)}`, { body: i.title, tag: i.id }); } }
      known.current = ids; setS(n); setErr('');
    } catch { setErr('The server is not answering. Showing the last data received.'); }
  }, []);
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 30_000); if (initial) return () => clearInterval(t); void load();
    const es = new EventSource('/api/stream'); let seen = ''; es.addEventListener('version', (e) => { setLink('live'); if (seen && seen !== (e as MessageEvent).data) void load(); seen = (e as MessageEvent).data; }); es.onopen = () => setLink('live'); es.onerror = () => setLink('retry'); return () => { es.close(); clearInterval(t); };
  }, [initial, load]);

  useEffect(() => { const f = () => { const h = decodeURIComponent(location.hash.slice(1)); if (h.startsWith('incident-')) { setSel(h.slice(9)); return; } if (h.startsWith('bank-')) { setRoute('banks'); setBank(h.slice(5)); setSel(null); return; } setBank(null); setRoute(NAV.some(([k]) => k === h) ? h : 'overview'); setSel(null); document.querySelector('main')?.scrollTo(0, 0); }; f(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const go = useCallback((h: string) => { if (location.hash.slice(1) === h) { setSel(null); return; } location.hash = h; }, []);
  const nav = (h: string) => { setMetric(null); go(h); };
  const open = useCallback((id: string) => setSel(id), []), close = useCallback(() => { setSel(null); if (location.hash.startsWith('#incident-')) history.replaceState(null, '', '#overview'); }, []);
  const command = () => { setCmd(true); go('overview'); document.documentElement.requestFullscreen?.().catch(() => {}); }; const leave = useCallback(() => { setCmd(false); if (document.fullscreenElement) void document.exitFullscreen(); }, []);
  useEffect(() => { const f = () => { if (!document.fullscreenElement) setCmd(false); }; const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.fullscreenElement) setCmd(false); }; document.addEventListener('fullscreenchange', f); addEventListener('keydown', k); return () => { document.removeEventListener('fullscreenchange', f); removeEventListener('keydown', k); }; }, []);

  const now = s?.mode === 'preview' ? Date.parse(s.generated) : tick; const ix = useMemo(() => (s ? threatIndex(s.incidents, now, dataAsOf(s)) : null), [s, now]);
  if (boot === null || !s || !ix) return <><div className="load">{err || 'Loading records. The first visit after a quiet spell reads the live feeds and can take up to 30 seconds.'}{err && <button className="btn" onClick={() => void load()}>Try again</button>}</div>{boot && <Boot ready={!!s} done={() => { try { sessionStorage.setItem('bankscan:boot', '1'); } catch { /* fine */ } setBoot(false); }} />}</>;
  const c: Ctx = { s, now, ix, reduced, open, bank: (id) => { setSel(null); go('bank-' + id); }, go: nav, selected: sel, watched, watch }; const inc = s.incidents.find((i) => i.id === sel), pv = isPreview(), stale = !pv && (!s.last_sync || Date.now() - Date.parse(s.last_sync) > 36e5);
  const failing = s.sources.filter((x) => x.enabled && x.last_error).length;
  return <div className={`app r-${route}${cmd ? ' cmd' : ''}${reduced ? ' calm' : ''}${inc ? ' has-panel' : ''}`}>
    {boot && <Boot ready done={() => { try { sessionStorage.setItem('bankscan:boot', '1'); } catch { /* fine */ } setBoot(false); }} />}
    <header className="top"><a className="wm" href="#overview" aria-label="Bank Scan overview"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="var(--cy)" strokeWidth="1.8" /><circle cx="12" cy="12" r="5.5" fill="none" stroke="var(--cy)" strokeWidth="1.2" opacity=".6" /><path d="M12 12 19.4 4.6A10.5 10.5 0 0 1 22.5 12Z" fill="var(--cy)" /><path d="M8 13.5 10.2 15.7 8 17.9 5.8 15.7Z" fill="var(--frd)" /></svg><b>Bank Scan</b></a>
      {!cmd && <nav aria-label="Main">{NAV.map(([k, l]) => <a key={k} href={'#' + k} aria-current={route === k ? 'page' : undefined} onClick={() => setMetric(null)}>{l}</a>)}</nav>}{cmd && <p className="cmdt">India banking cyber intelligence</p>}
      <div className="sys"><button className={`fresh ${pv ? 'pv' : err || stale ? 'st' : 'ok'}`} onClick={() => { nav('newsroom'); setTimeout(() => document.getElementById('sources')?.scrollIntoView(), 80); }} title={pv ? 'Records reviewed 28 December 2026' : `Last synchronised: ${fmtStamp(s.last_sync)}`}><i />{pv ? 'Preview, 28 Dec 2026' : !s.last_sync ? (failing && failing === s.sources.filter((x) => x.enabled).length ? 'No feed reachable yet' : 'Waiting for first sync') : `${link === 'live' ? 'Synced' : 'Reconnecting, synced'} ${ago(s.last_sync, tick)}`}{failing > 0 && !pv && s.last_sync && `, ${failing} failing`}</button><Clock /><button className="ic" onClick={() => prefsSet({ ...prefs, theme: prefs.theme === 'light' ? 'dark' : 'light' })} aria-label={`Switch to ${prefs.theme === 'light' ? 'dark' : 'light'} mode`}>{prefs.theme === 'light' ? 'Dark' : 'Light'}</button><button className="ic" aria-pressed={prefs.sound} onClick={() => prefsSet({ ...prefs, sound: !prefs.sound })}>{prefs.sound ? 'Mute' : 'Sound'}</button><button className="ic" onClick={cmd ? leave : command}>{cmd ? 'Exit' : 'Command mode'}</button></div></header>
    {err && <p className="banner" role="alert">{err}</p>}
    <main>{route === 'overview' ? <Overview c={c} fresh={fresh} command={cmd} metric={(k) => { leave(); setMetric(k); go('incidents'); }} /> : route === 'live-radar' ? <RadarPage c={c} /> : route === 'incidents' ? <Incidents c={c} preset={metric} /> : route === 'banks' ? <Banks c={c} id={bankId} key={bankId} /> : route === 'threat-index' ? <IndexPage c={c} /> : route === 'graph' ? <Graph s={s} reduced={reduced} onSelect={open} onBank={c.bank} /> : route === 'newsroom' ? <Newsroom c={c} /> : route === 'analyst' ? <Analyst c={c} /> : route === 'reports' ? <Reports c={c} /> : route === 'alerts' ? <Alerts c={c} notify={notify} setNotify={(b) => { setN(b); store('notify', b)[1](b); }} /> : <Settings p={prefs} set={prefsSet} c={c} />}</main>
    {inc && <Panel i={inc} s={s} now={now} onClose={close} onBank={c.bank} watched={watched} onWatch={watch} />}</div>;
}
