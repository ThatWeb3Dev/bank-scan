create table if not exists banks (
  id text primary key, name text not null, short text not null, type text not null, hq text not null,
  lat double precision not null, lng double precision not null, aliases jsonb not null default '[]', logo_url text
);
create table if not exists sources (
  id text primary key, name text not null, kind text not null, method text not null, url text not null,
  reliability real not null, enabled boolean not null default true,
  last_attempt timestamptz, last_success timestamptz, last_error text, etag text,
  items_seen integer not null default 0, items_kept integer not null default 0
);
create table if not exists incidents (
  id text primary key, title text not null, category text not null,
  severity text not null check (severity in ('critical','high','medium','low')),
  verification text not null check (verification in ('confirmed','reported','investigating','unverified','disputed')),
  status text not null check (status in ('new','ongoing','contained','resolved','unknown')),
  malicious boolean not null default false,
  occurred text, occurred_end text, reported text not null, resolved text,
  summary text not null, impact text not null default '', latest text,
  loss_crore double precision, loss_note text, location jsonb,
  origin text not null check (origin in ('curated','ai','rules')),
  published boolean not null default true,
  added_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists incident_banks (
  incident_id text references incidents(id) on delete cascade, bank_id text references banks(id), position integer not null default 0,
  primary key (incident_id, bank_id)
);
create table if not exists articles (
  id text primary key, url text unique not null, title text not null, publisher text not null, kind text not null, topic text not null,
  published_at text not null, added_at timestamptz not null default now(), banks jsonb not null default '[]', summary text,
  incident_id text references incidents(id) on delete set null, source_id text references sources(id)
);
create index if not exists articles_added on articles (added_at desc);
create table if not exists incident_sources (
  incident_id text references incidents(id) on delete cascade, position integer not null, publisher text not null, title text not null,
  url text not null, kind text not null, published text, primary key (incident_id, url)
);
create table if not exists incident_updates (
  id bigserial primary key, incident_id text not null references incidents(id) on delete cascade,
  date text not null, text text not null, source_url text, recorded_at timestamptz not null default now(),
  -- change log for structured fields, null for plain timeline entries
  field text, old_value text, new_value text
);
create table if not exists official_statements (
  id bigserial primary key, incident_id text not null references incidents(id) on delete cascade,
  by_whom text not null, text text not null, date text, source_url text
);
create table if not exists affected_services (
  incident_id text references incidents(id) on delete cascade, service text not null, primary key (incident_id, service)
);
create table if not exists incident_entities (
  incident_id text references incidents(id) on delete cascade, name text not null, type text not null, relation text not null,
  primary key (incident_id, name)
);
create table if not exists threat_index_history (at timestamptz primary key default now(), score integer, parts jsonb not null);
create table if not exists ingest_runs (
  id bigserial primary key, started_at timestamptz not null default now(), finished_at timestamptz,
  sources_ok integer not null default 0, sources_failed integer not null default 0, new_articles integer not null default 0, new_incidents integer not null default 0
);
create table if not exists events (id bigserial primary key, type text not null, incident_id text, article_id text, at timestamptz not null default now());

create table if not exists users (
  id text primary key, email text unique not null, created_at timestamptz not null default now(),
  telegram_chat text, telegram_code text unique, include_unverified boolean not null default false
);
create table if not exists login_tokens (hash text primary key, email text not null, expires_at timestamptz not null);
create table if not exists sessions (hash text primary key, user_id text not null references users(id) on delete cascade, expires_at timestamptz not null);
create table if not exists watchlists (user_id text references users(id) on delete cascade, bank_id text references banks(id), primary key (user_id, bank_id));
create table if not exists subscriptions (
  user_id text references users(id) on delete cascade, topic text not null, channel text not null check (channel in ('email','telegram')),
  primary key (user_id, topic, channel)
);
create table if not exists notifications (
  id bigserial primary key, user_id text not null references users(id) on delete cascade, channel text not null, dedupe text not null,
  subject text not null, body text not null, created_at timestamptz not null default now(), sent_at timestamptz, attempts integer not null default 0, error text,
  unique (user_id, channel, dedupe)
);
create table if not exists rate_limits (key text primary key, count integer not null, resets_at timestamptz not null);
create table if not exists locks (name text primary key, until timestamptz not null);

-- On Supabase the REST API exposes public tables. These switch that off; the app connects as the owner.
do $$ declare t text; begin
  foreach t in array array['banks','sources','incidents','incident_banks','articles','incident_sources','incident_updates','official_statements','affected_services','incident_entities','threat_index_history','ingest_runs','events','users','login_tokens','sessions','watchlists','subscriptions','notifications','rate_limits','locks']
  loop execute format('alter table %I enable row level security', t); end loop;
end $$;
