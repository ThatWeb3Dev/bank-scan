import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Incident, Snapshot } from '../lib/types';
import { CATEGORY, SEVERITY, VERIFICATION, ago, fmtShort, fmtStamp } from '../lib/labels';
import { ageDays, countBy, dataAsOf, indexSeries, markerOf, metricFilter, metrics, threatIndex, trend, type MetricKey } from '../lib/analytics';
import { Columns, Count, Gauge, IndexBars, Line, Pulse, Rows, SEV_HEX, Spark, Ver, names } from './parts';
import { Glyph, Radar, type Region } from './Radar';
import { Panel } from './Panel';
import { Graph } from './Graph';
import { Alerts, Analyst, Banks, IndexPage, Incidents, Newsroom, RadarPage, Reports, Settings, type Ctx, type Prefs } from './views';
import { isPreview, store } from './client';
import { alertTone, sound } from './audio';
import { applyTheme } from './theme';
import { LOGO } from './logo';
import { Icon } from './icons';
import { Palette } from './Palette';

const NAV = [['overview', 'Overview', 'Overview'], ['live-radar', 'Live Radar', 'Radar'], ['incidents', 'Incidents', 'Incidents'], ['banks', 'Banks', 'Banks'], ['threat-index', 'Threat Index', 'Index'], ['graph', 'Intelligence Graph', 'Graph'], ['newsroom', 'Newsroom', 'News'], ['analyst', 'AI Analyst', 'Analyst'], ['reports', 'Reports', 'Reports'], ['alerts', 'Alerts', 'Alerts'], ['preferences', 'Settings', 'Settings']] as const;
const BOOT = ['Initialising intelligence engine', 'Connecting public data sources', 'Synchronising banking network', 'Loading cyber radar', 'Intelligence system online'];

function useMotion(m: Prefs['motion']) { const [r, set] = useState(false); useEffect(() => { const q = matchMedia('(prefers-reduced-motion: reduce)'); const f = () => set(m === 'reduced' || (m === 'auto' && q.matches)); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, [m]); return r; }
function Clock() { const [t, set] = useState(''); useEffect(() => { const f = () => set(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' })); f(); const i = setInterval(f, 1000); return () => clearInterval(i); }, []); return <time className="clock" suppressHydrationWarning>{t} IST</time>; }

function Boot({ ready, done }: { ready: boolean; done: () => void }) {
  const [n, set] = useState(1); useEffect(() => { if (n < BOOT.length - 1 || (n === BOOT.length - 1 && ready)) { const t = setTimeout(() => set(n + 1), 360); return () => clearTimeout(t); } if (n === BOOT.length) { const t = setTimeout(done, 520); return () => clearTimeout(t); } }, [n, ready]);
  return <div className="boot" onClick={done} role="status" aria-label="Starting"><div><img className="bootlogo" src={LOGO} width={96} height={96} alt="" /><p className="bootmark">Bank Scan</p>{BOOT.map((l, i) => <p key={l} className={i < n ? 'on' : ''}>{l.toUpperCase()}{i === BOOT.length - 1 ? '.' : '...'}</p>)}<button className="lk" onClick={done}>Skip</button></div></div>;
}

const VIEWS = [['all', 'All'], ['open', 'Open'], ['critical', 'Critical'], ['watch', 'Watching']] as const;
export function Feed({ c, big, fresh }: { c: Ctx; big?: boolean; fresh: Set<string> }) {
  const [v, setV] = useState<(typeof VIEWS)[number][0]>('all'); const yr = String(new Date(c.now).getFullYear());
  const l = c.s.incidents.filter((i) => v === 'all' || (v === 'open' ? i.status === 'new' || i.status === 'ongoing' : v === 'critical' ? i.severity === 'critical' : i.banks.some((b) => c.watched.includes(b))));
  return <section className="card feed" aria-label="Intelligence feed"><header><h2>Intelligence feed</h2><span className="mono">{l.length}</span></header>
    <div className="ftabs" role="group" aria-label="Filter the feed">{VIEWS.map(([k, n]) => <button key={k} aria-pressed={v === k} onClick={() => setV(k)}>{n}</button>)}</div>
    {!l.length && <p className="empty">{v === 'watch' ? 'You are not watching any bank with a record. Open a bank and choose “Watch this bank”.' : 'Nothing here right now.'}</p>}
    <ol>{l.slice(0, big ? 40 : 30).map((i) => { const res = i.status === 'resolved', tag = res ? 'Resolved' : i.severity === 'critical' && i.verification === 'confirmed' ? 'Critical' : i.verification === 'disputed' ? 'Disputed' : 'Reported', full = names(i, c.s.banks, true); return <li key={i.id} className={fresh.has(i.id) ? 'new' : ''}><button onClick={() => c.open(i.id)} aria-current={c.selected === i.id || undefined}>
      <span className="ft"><Glyph kind={markerOf(i, c.now)} size={18} /></span><span className="fb">
      <span className="f1"><b>{names(i, c.s.banks, i.banks.length < 3)}</b><time>{fmtShort(i.reported)}{!i.reported.startsWith(yr) && ` ${i.reported.slice(0, 4)}`}</time></span>
      <strong>{i.title.toLowerCase().startsWith(full.toLowerCase() + ' ') ? i.title.slice(full.length + 1).replace(/^./, (x) => x.toUpperCase()) : i.title}</strong>
      <span className="f2"><span className={`ftag ${res ? 'g' : tag === 'Critical' ? 'r' : tag === 'Disputed' ? 'y' : 'o'}`}>{tag}</span><span>{SEVERITY[i.severity]}</span><Ver v={i.verification} /></span>
      <span className="f3"><span>{CATEGORY[i.category]}, {i.sources[0].publisher}</span><span className="read">Read full record</span></span></span></button></li>; })}</ol></section>;
}

function Ticker({ c, still }: { c: Ctx; still: boolean }) {
  const l = c.s.incidents.filter((i) => i.verification === 'confirmed' && ageDays(i, c.now) < 120).slice(0, 12); const reg = c.s.articles.filter((a) => a.topic === 'regulator').slice(0, 3);
  const row = (k: string) => <div key={k} aria-hidden={k === 'b' || undefined}>{l.map((i) => <button key={i.id} tabIndex={k === 'b' ? -1 : 0} onClick={() => c.open(i.id)}><b>{names(i, c.s.banks)}</b> {i.title} <time>{fmtShort(i.reported)}</time></button>)}{reg.map((a) => <button key={a.id} tabIndex={k === 'b' ? -1 : 0} onClick={() => c.go('newsroom')}><b>RBI</b> {a.title} <time>{fmtShort(a.published)}</time></button>)}</div>;
  return <div className={`ticker deep${still ? ' still' : ''}`} aria-label="Verified headlines"><span className="tk">Confirmed</span><div className="tw" style={{ '--n': l.length + reg.length } as React.CSSProperties}>{row('a')}{!still && row('b')}</div></div>;
}

const DAYS30 = 30;
function Overview({ c, metric, fresh, command }: { c: Ctx; metric: (k: MetricKey) => void; fresh: Set<string>; command: boolean }) {
  const [region, setRegion] = useState<Region>('India'), [globe, setGlobe] = useState(false); const L = c.s.incidents, m = metrics(L, c.now), hour = Math.floor(c.now / 36e5);
  const kpi = useMemo(() => m.map((x) => { const windowed = x.key === 'day' || x.key === 'banks30', l = windowed ? L : L.filter(metricFilter(x.key, c.now)), n = l.filter((i) => ageDays(i, c.now) <= DAYS30).length; return { v: trend(l, 'month', c.now).slice(-12).map((b) => b.items.length), note: x.key === 'banks30' ? `of ${c.s.banks.length} tracked` : `${n} in 30 days` }; }), [c.s, hour]);
  const line = useMemo(() => indexSeries(L, c.now, 180, 4).map((p) => ({ t: p.t, v: p.score })), [c.s, hour]);
  const mo = trend(L, 'month', c.now).slice(-12), year = L.filter((i) => ageDays(i, c.now) <= 365), cats = countBy(year, (i) => i.category).slice(0, 6), top = countBy(L, (i) => i.banks).slice(0, 6), news = c.s.articles.filter((a) => a.topic === 'regulator' || a.topic === 'analysis').slice(0, 5); const flare = useMemo(() => [...fresh], [fresh]);
  return <div className="ov"><div className="kpis">{m.map((x, n) => <button key={x.key} className={`card kpi m-${x.key}`} onClick={() => metric(x.key)}><span className="kl">{x.label}</span><b><Count v={x.value} still={c.reduced} /></b><Spark v={kpi[n].v} /><small>{kpi[n].note}</small></button>)}</div>
    <section className="card deep ixc"><header><h2>Banking Cyber Threat Index</h2><button className="lk" onClick={() => c.go('threat-index')}>Method</button></header><button className="gbtn" onClick={() => c.go('threat-index')} aria-label="Open the threat index and its method"><Gauge ix={c.ix} size={command ? 360 : 212} /></button><IndexBars ix={c.ix} /><p className="cap">Publicly reported activity. Not an RBI rating or a measure of network security.</p><div className="ixl"><div className="pl"><h3>Trend</h3><span>Score, last 180 days</span></div><Line pts={line} h={command ? 150 : 112} bands={[0, 50, 100]} /></div><div className="pl"><h3>Pulse</h3><span>Articles a day, last 45 days</span></div><Pulse dates={c.s.articles.map((a) => a.published)} now={c.now} /></section>
    <div className="card centre"><Radar incidents={L} banks={c.s.banks} now={c.now} selected={c.selected} onSelect={c.open} onBank={c.bank} region={region} onRegion={setRegion} globe={globe} onGlobe={setGlobe} reduced={c.reduced} flare={flare} /></div>
    <Feed c={c} fresh={fresh} big={command} />
    {!command && <div className="more"><section className="card"><h2>Reports by month</h2><Columns h={196} data={mo.map((b) => ({ label: b.label.split(' ')[0], segs: (['critical', 'high', 'medium', 'low'] as const).map((k) => ({ v: b.items.filter((i: Incident) => i.severity === k).length, c: SEV_HEX[k], name: SEVERITY[k] })) }))} /></section>
      <section className="card"><h2>Categories, past year</h2><Rows data={cats.map(([k, v]) => ({ k, label: CATEGORY[k], v }))} /></section>
      <section className="card"><h2>Most reported institutions</h2><Rows data={top.map(([k, v]) => ({ k, label: c.s.banks.find((b) => b.id === k)?.name ?? k, v }))} onPick={c.bank} /><p className="cap">More reports can mean more disclosure, not weaker security.</p></section>
      <section className="card"><h2>Regulator and sector news</h2><ul className="nl">{news.map((a) => <li key={a.id}><a href={/^https?:/.test(a.url) ? a.url : undefined} target="_blank" rel="noopener noreferrer">{a.title}</a><small>{a.publisher}, {fmtShort(a.published)}</small></li>)}</ul></section></div>}</div>;
}

const EMPTY = new Set<string>();
export default function App({ initial }: { initial?: Snapshot }) {
  const [s, setS] = useState<Snapshot | null>(initial ?? null), [err, setErr] = useState(''), [route, setRoute] = useState('overview'), [sel, setSel] = useState<string | null>(null), [bankId, setBank] = useState<string | null>(null), [metric, setMetric] = useState<MetricKey | null>(null), [cmd, setCmd] = useState(false), [link, setLink] = useState<'live' | 'retry'>('retry'), [find, setFind] = useState(false);
  useEffect(() => { const k = (e: KeyboardEvent) => { const typing = /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement)?.tagName); if ((e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setFind((x) => !x); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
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
    {!cmd && <nav className="rail deep" aria-label="Main"><a className="wm" href="#overview" aria-label="Bank Scan overview"><img src={LOGO} width={40} height={40} alt="" /></a>{NAV.map(([k, l, sh]) => <a key={k} href={'#' + k} aria-label={l} title={l} aria-current={route === k ? 'page' : undefined} onClick={() => setMetric(null)}><Icon n={k} size={21} /><span>{sh}</span></a>)}</nav>}
    <header className="top">{cmd ? <p className="cmdt"><img src={LOGO} width={34} height={34} alt="" />Bank Scan, India banking cyber intelligence</p> : <><b className="wt">Bank Scan</b><button className="find" onClick={() => setFind(true)}><Icon n="search" size={18} /><span>Search a bank, incident or page</span><kbd>{typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></button></>}
      <div className="sys"><button className={`fresh ${pv ? 'pv' : err || stale ? 'st' : 'ok'}`} onClick={() => { nav('newsroom'); setTimeout(() => document.getElementById('sources')?.scrollIntoView(), 80); }} title={pv ? 'Records reviewed 28 December 2026' : `Last synchronised: ${fmtStamp(s.last_sync)}`}><i /><span>{pv ? 'Preview, 28 Dec 2026' : !s.last_sync ? (failing && failing === s.sources.filter((x) => x.enabled).length ? 'No feed reachable yet' : 'Waiting for first sync') : `${link === 'live' ? 'Synced' : 'Reconnecting, synced'} ${ago(s.last_sync, tick)}`}{failing > 0 && !pv && s.last_sync && `, ${failing} failing`}</span></button><Clock /><button className="ic sq" onClick={() => prefsSet({ ...prefs, theme: prefs.theme === 'light' ? 'dark' : 'light' })} title={prefs.theme === 'light' ? 'Dark mode' : 'Light mode'} aria-label={`Switch to ${prefs.theme === 'light' ? 'dark' : 'light'} mode`}><Icon n={prefs.theme === 'light' ? 'moon' : 'sun'} size={18} /></button><button className="ic sq" aria-pressed={prefs.sound} title={prefs.sound ? 'Mute' : 'Sound on'} aria-label="Sound" onClick={() => prefsSet({ ...prefs, sound: !prefs.sound })}><Icon n={prefs.sound ? 'sound' : 'mute'} size={18} /></button><button className="ic cm" onClick={cmd ? leave : command}><Icon n="full" size={17} />{cmd ? 'Exit' : 'Command mode'}</button></div></header>
    {err && <p className="banner" role="alert">{err}</p>}
    <main>{route === 'overview' ? <Overview c={c} fresh={fresh} command={cmd} metric={(k) => { leave(); setMetric(k); go('incidents'); }} /> : route === 'live-radar' ? <RadarPage c={c} /> : route === 'incidents' ? <Incidents c={c} preset={metric} /> : route === 'banks' ? <Banks c={c} id={bankId} key={bankId} /> : route === 'threat-index' ? <IndexPage c={c} /> : route === 'graph' ? <Graph s={s} reduced={reduced} onSelect={open} onBank={c.bank} /> : route === 'newsroom' ? <Newsroom c={c} /> : route === 'analyst' ? <Analyst c={c} /> : route === 'reports' ? <Reports c={c} /> : route === 'alerts' ? <Alerts c={c} notify={notify} setNotify={(b) => { setN(b); store('notify', b)[1](b); }} /> : <Settings p={prefs} set={prefsSet} c={c} />}</main>
    {route === 'overview' && <Ticker c={c} still={c.reduced} />}
    {inc && <button className="scrim" aria-label="Close record" tabIndex={-1} onClick={close} />}
    {find && <Palette s={s} now={now} pages={NAV} onClose={() => setFind(false)} go={nav} open={open} bank={c.bank} />}
    {inc && <Panel i={inc} s={s} now={now} onClose={close} onBank={c.bank} watched={watched} onWatch={watch} />}</div>;
}
