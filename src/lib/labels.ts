import type { Category, Severity, SourceKind, Status, Verification } from './types';

export const SEVERITY: Record<Severity, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
export const VERIFICATION: Record<Verification, string> = {
  confirmed: 'Officially confirmed', reported: 'Credibly reported', investigating: 'Under investigation', unverified: 'Unverified', disputed: 'Disputed',
};
export const STATUS: Record<Status, string> = { new: 'Newly reported', ongoing: 'Ongoing', contained: 'Contained', resolved: 'Resolved', unknown: 'Unknown' };
export const CATEGORY: Record<Category, string> = {
  ransomware: 'Ransomware', data_breach: 'Data exposure', unauthorised_transfer: 'Unauthorised transfer', account_compromise: 'Account compromise',
  ddos: 'DDoS or bot attack', vendor_breach: 'Third-party vendor', payment_infra: 'Payment infrastructure', outage: 'Service outage',
  card_atm: 'Card or ATM', intrusion_attempt: 'Intrusion attempt', api_vulnerability: 'Vulnerability claim',
};
export const KIND: Record<SourceKind, string> = { official: 'Official', press: 'Press', trade: 'Trade press', aggregator: 'Tracker', reference: 'Reference' };

const IST = 'Asia/Kolkata';
const dateOnly = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
/** Date-only strings are read as midnight IST so they never slip a day. */
export const toDate = (s: string) => new Date(dateOnly(s) ? `${s}T00:00:00+05:30` : s);
export const fmtDate = (s: string | null | undefined) =>
  s ? toDate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST }) : 'Not stated';
export const fmtShort = (s: string) => toDate(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: IST });
export const fmtStamp = (s: string | null | undefined) =>
  !s ? 'Never' : dateOnly(s) ? fmtDate(s)
    : `${fmtDate(s)}, ${toDate(s).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: IST })} IST`;
export const crore = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })} cr`;
export const ago = (s: string, now: number) => {
  const m = Math.max(0, Math.round((now - toDate(s).getTime()) / 6e4));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
