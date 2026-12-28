export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Verification = 'confirmed' | 'reported' | 'investigating' | 'unverified' | 'disputed';
export type Status = 'new' | 'ongoing' | 'contained' | 'resolved' | 'unknown';
export type Category =
  | 'ransomware' | 'data_breach' | 'unauthorised_transfer' | 'account_compromise' | 'ddos'
  | 'vendor_breach' | 'payment_infra' | 'outage' | 'card_atm' | 'intrusion_attempt' | 'api_vulnerability';
export type SourceKind = 'official' | 'press' | 'trade' | 'aggregator' | 'reference';
export type BankType = 'psb' | 'private' | 'sfb' | 'payments' | 'rrb' | 'coop' | 'nbfc' | 'infra';

export interface Bank {
  id: string; name: string; short: string; type: BankType; hq: string; lat: number; lng: number;
  aliases?: string[]; logo_url?: string | null;
}
export interface SourceRef { publisher: string; title: string; url: string; published?: string | null; kind: SourceKind }
export interface TimelineEntry { date: string; text: string; src?: number }
export interface Entity { name: string; type: 'vendor' | 'network' | 'infra' | 'service'; relation: string }
export interface Incident {
  id: string;
  title: string;
  category: Category;
  banks: string[];
  /** When it happened, when it was first reported, when this platform recorded it. Kept apart on purpose. */
  occurred: string | null;
  occurred_end?: string | null;
  reported: string;
  added: string;
  updated: string;
  severity: Severity;
  verification: Verification;
  status: Status;
  /** true only when a source describes malicious activity. Outages stay false. */
  malicious: boolean;
  summary: string;
  impact: string;
  latest?: string;
  loss_crore?: number | null;
  loss_note?: string | null;
  resolved?: string | null;
  services: string[];
  entities: Entity[];
  location: { label: string; lat: number; lng: number; basis: 'headquarters' | 'incident' } | null;
  official: { by: string; text: string; date: string | null; src: number }[];
  sources: SourceRef[];
  timeline: TimelineEntry[];
  origin: 'curated' | 'ai' | 'rules';
}
export interface Article {
  id: string; title: string; publisher: string; url: string; published: string; added: string;
  kind: SourceKind; topic: 'incident' | 'regulator' | 'advisory' | 'outage' | 'analysis';
  incident_id?: string | null; banks: string[]; summary?: string | null;
}
export interface SourceStatus {
  id: string; name: string; kind: SourceKind; method: string; url: string; enabled: boolean;
  last_success: string | null; last_attempt: string | null; last_error: string | null;
  items_seen: number; items_kept: number; reliability: number;
}
export interface IndexPoint { at: string; score: number | null }
export interface Snapshot {
  mode: 'live' | 'preview';
  generated: string;
  last_sync: string | null;
  baseline_reviewed: string;
  ai_enabled: boolean;
  banks: Bank[]; incidents: Incident[]; articles: Article[]; sources: SourceStatus[];
  index_history: IndexPoint[];
}
