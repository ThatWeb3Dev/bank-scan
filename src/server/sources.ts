import type { SourceKind } from '../lib/types';
import { env } from './env';

export interface Feed { id: string; name: string; kind: SourceKind; method: 'rss' | 'gdelt'; url: string; reliability: number; enabled: boolean; /** publisher shown when the item carries none */ publisher?: string }

const gdelt = (q: string) => `https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&format=json&maxrecords=75&timespan=3d&sort=datedesc&query=${encodeURIComponent(q)}`;
const gnews = (q: string) => `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:3d')}&hl=en-IN&gl=IN&ceid=IN:en`;
const F = (id: string, name: string, kind: SourceKind, url: string, reliability: number, method: Feed['method'] = 'rss', enabled = true): Feed =>
  ({ id, name, kind, url, reliability, method, enabled });

/**
 * Only published feeds and open APIs. Article pages are never scraped: the pipeline works from
 * the headline and summary each publisher syndicates, and links back to the original.
 */
// Business Standard and Moneycontrol answer automated reads with 403, so they stay off. GDELT still surfaces their stories.
export const SOURCES: Feed[] = [
  F('rbi-press', 'RBI press releases', 'official', 'https://www.rbi.org.in/pressreleases_rss.xml', 1),
  F('rbi-notify', 'RBI notifications', 'official', 'https://www.rbi.org.in/notifications_rss.xml', 1),
  F('nse', 'NSE corporate announcements', 'official', 'https://nsearchives.nseindia.com/content/RSS/Online_announcements.xml', 1),
  F('gdelt-attack', 'GDELT: attacks and breaches', 'aggregator', gdelt('(bank OR UPI OR NPCI) (cyberattack OR ransomware OR "data breach" OR "data leak" OR hacked) sourcecountry:IN sourcelang:english'), 0.6, 'gdelt'),
  F('gdelt-outage', 'GDELT: outages', 'aggregator', gdelt('(UPI OR "net banking" OR "mobile banking" OR ATM) (outage OR disruption OR "services down") sourcecountry:IN sourcelang:english'), 0.6, 'gdelt'),
  F('et', 'The Economic Times, banking', 'press', 'https://economictimes.indiatimes.com/industry/banking/finance/banking/rssfeeds/13358259.cms', 0.85),
  F('bs', 'Business Standard, finance', 'press', 'https://www.business-standard.com/rss/finance-103.rss', 0.85, 'rss', false),
  F('mint', 'Mint, industry', 'press', 'https://www.livemint.com/rss/industry', 0.85),
  F('hindu', 'The Hindu, business', 'press', 'https://www.thehindu.com/business/feeder/default.rss', 0.9),
  F('ie', 'The Indian Express, business', 'press', 'https://indianexpress.com/section/business/feed/', 0.85),
  F('mc', 'Moneycontrol, business', 'press', 'https://www.moneycontrol.com/rss/business.xml', 0.8, 'rss', false),
  F('medianama', 'MediaNama', 'trade', 'https://www.medianama.com/feed/', 0.8),
  F('bleeping', 'BleepingComputer', 'trade', 'https://www.bleepingcomputer.com/feed/', 0.8),
  F('thn', 'The Hacker News', 'trade', 'https://feeds.feedburner.com/TheHackersNews', 0.7),
  F('gnews-attack', 'Google News: attacks', 'aggregator', gnews('India bank (cyberattack OR ransomware OR "data breach" OR hacked)'), 0.6, 'rss', env.googleNews),
  F('gnews-official', 'Google News: CERT-In, NPCI, RBI', 'aggregator', gnews('(CERT-In OR NPCI OR RBI) bank cyber'), 0.6, 'rss', env.googleNews),
  F('gnews-reuters', 'Google News: Reuters', 'aggregator', gnews('India bank cyber site:reuters.com'), 0.6, 'rss', env.googleNews),
];

/** Publishers whose single report is enough for "Credibly reported". Matched on registrable domain. */
const TRUSTED = ['reuters.com', 'economictimes.com', 'indiatimes.com', 'thehindu.com', 'thehindubusinessline.com', 'indianexpress.com', 'livemint.com', 'business-standard.com', 'moneycontrol.com', 'ndtv.com', 'ndtvprofit.com', 'bloomberg.com', 'hindustantimes.com', 'cnbctv18.com', 'theprint.in', 'ptinews.com', 'aninews.in', 'medianama.com', 'techcrunch.com', 'bleepingcomputer.com', 'deccanherald.com', 'financialexpress.com'];
const OFFICIAL = ['rbi.org.in', 'nseindia.com', 'nseindia.in', 'bseindia.com', 'npci.org.in', 'cert-in.org.in', 'pib.gov.in', 'gov.in', 'bank.in'];
const under = (h: string, list: string[]) => list.some((d) => h === d || h.endsWith('.' + d));
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const tierOf = (url: string): 'official' | 'trusted' | 'other' => { const h = host(url); return under(h, OFFICIAL) ? 'official' : under(h, TRUSTED) ? 'trusted' : 'other'; };
