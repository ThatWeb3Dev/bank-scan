import type { Article } from '../types';
import { BASELINE_REVIEWED, INCIDENTS } from './incidents';

const A = (n: number, title: string, publisher: string, url: string, published: string, topic: Article['topic'], summary: string, kind: Article['kind'] = 'trade', banks: string[] = []): Article =>
  ({ id: `ART-B${String(n).padStart(3, '0')}`, title, publisher, url, published, added: BASELINE_REVIEWED, kind, topic, banks, summary, incident_id: null });

const SECTOR: Article[] = [
  A(1, 'RBI tightens bank cybersecurity, flags 22 exploited flaws', 'Elets BFSI', 'https://bfsi.eletsonline.com/rbi-bank-cybersecurity-22-vulnerabilities/', '2026-12-24', 'regulator', 'Reports confidential RBI advisories dated 20 and 22 December 2026 covering 22 exploited vulnerabilities and tighter internet banking controls.'),
  A(2, 'RBI cyberattack advisory: banks told to look for intruders', 'Press Insider', 'https://pressinsider.com/technology/rbi-banks-cyberattack-checks-software-flaws/', '2026-12-24', 'regulator', 'Cites CNBC-TV18: the RBI wants banks to look for signs of past intrusion even after patching.'),
  A(3, 'RBI urges banks to build specialist cyber teams', 'Elets BFSI', 'https://bfsi.eletsonline.com/rbi-banks-specialist-cyber-teams/', '2026-12-18', 'regulator', 'CERT-In detected and mitigated 9.18 lakh cyber incidents aimed at banks between January 2025 and June 2026, according to data shared in Parliament.'),
  A(4, 'RBI calls for dedicated cybersecurity teams across banks', 'The420', 'https://the420.in/rbi-banks-cybersecurity-rising-cyberattacks/', '2026-12-18', 'regulator', 'Directions were given at a meeting with executive directors of major banks on 14 December.'),
  A(5, 'UPI technical decline rate falls to 0.25% in November 2026', 'MediaNama', 'https://www.medianama.com/2026/12/223-technical-upi-decline-rate-falls-remitter-banks-november/', '2026-12-25', 'outage', 'The volume-weighted rate across the top 20 remitter banks fell from 0.47% in October. NPCI publishes no network-wide figure.', 'press'),
  A(6, 'Suspected ransomware disrupts Rajasthan government sites and co-operative banking services', 'The Daily Jagran', 'https://thedailyjagran.com/india/news/rajasthan-cyberattack-enters-3rd-day-over-100-govt-websites-down-30-lakh-farmers-face-trouble-10341410', '2026-12-26', 'advisory', 'More than 100 state websites were affected. The co-operatives registrar said systems were suspended to protect depositors. No individual bank is named, so there is no incident record.', 'press'),
  A(7, 'RBI tightens bank cybersecurity checks after series of attacks', 'CXO Voice', 'https://cxovoice.com/rbi-tightens-bank-cybersecurity-checks-after-series-of-attacks-expose-banking-vulnerabilities/', '2026-11-01', 'regulator', 'Reports closer RBI checks on bank security after several incidents. It also describes more than 700 unauthorised transfers that cost two Mumbai lenders about US$2 million.'),
];

const seen = new Set<string>();
const uses = new Map<string, string[]>();
for (const i of INCIDENTS) for (const s of i.sources) uses.set(s.url, [...(uses.get(s.url) ?? []), i.id]);
const byId = new Map(INCIDENTS.map((i) => [i.id, i]));
const FROM_INCIDENTS: Article[] = INCIDENTS.flatMap((i) => i.sources.filter((s) => s.published).map((s) => ({ i, s })))
  .filter(({ s }) => (seen.has(s.url) ? false : (seen.add(s.url), true)))
  .map(({ i, s }, n) => ({
    id: `ART-I${String(n + 1).padStart(3, '0')}`, title: s.title, publisher: s.publisher, url: s.url, published: s.published!, added: BASELINE_REVIEWED,
    kind: s.kind, topic: i.category === 'outage' ? 'outage' as const : 'incident' as const, 
    // A round-up that covers several incidents is not tied to any one of them.
    incident_id: uses.get(s.url)!.length === 1 ? i.id : null,
    banks: [...new Set(uses.get(s.url)!.flatMap((id) => byId.get(id)!.banks))], summary: null,
  }));

export const ARTICLES: Article[] = [...SECTOR, ...FROM_INCIDENTS].sort((a, b) => b.published.localeCompare(a.published));
