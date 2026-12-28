# Bank Scan

A tracker of publicly reported security incidents at Indian banks. It reads feeds, groups reports into incidents, scores activity and shows everything on a radar of India. It does not scan or probe any bank.

## Run it

You need Node 20 or newer.

```
npm install
npm run dev
```

Open http://localhost:3000. With no settings at all you get an embedded Postgres in `./.data`, 29 reviewed incidents, feed refresh every 10 minutes, and keyword rules in place of AI. Copy `.env.example` to `.env.local` to turn on the rest.

| To turn on | Set |
| --- | --- |
| AI extraction and the AI Analyst | `ANTHROPIC_API_KEY` |
| A hosted database | `DATABASE_URL` (Supabase session pooler works) |
| Email sign-in and alerts | `RESEND_API_KEY`, `MAIL_FROM` |
| Telegram alerts | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_NAME`, `TELEGRAM_WEBHOOK_SECRET` |
| Scheduled refresh over HTTP | `CRON_SECRET` |
| Reviewing records | `ADMIN_TOKEN` |

Commands: `npm test`, `npm run build && npm start`, `npm run ingest` (one refresh), `npm run worker` (refresh loop without the website).

## Deploy

**Vercel.** Import the repository and deploy; no settings are required. Each visit refreshes the feeds when they are more than 10 minutes old. Without a database, new records live in memory and reset when Vercel recycles the server, and accounts and alerts are off.

To keep data, create a Supabase project and set `DATABASE_URL` in Vercel. To refresh with no visitors and to send digests, set `CRON_SECRET` in Vercel, then add the GitHub Actions variable `APP_URL` and secret `CRON_SECRET`.

**One server.** Run `npm run build && npm start`. The refresh loop runs inside the app. Keep `./.data` on a persistent disk or set `DATABASE_URL`.

Telegram: after deploying, call `https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram&secret_token=<TELEGRAM_WEBHOOK_SECRET>` once.

## How a report becomes an incident

1. `src/server/sources.ts` lists the feeds: RBI, NSE, GDELT and publisher RSS. Only headlines and syndicated summaries are read.
2. A keyword gate drops unrelated items, then Claude (or the rules in `extract.ts`) pulls out facts. The model has no tools, treats the item as untrusted, and must quote the text behind each key claim. Quotes that are not in the item void the claim.
3. Code sets severity and verification from those facts and the source's domain. The model never sets them.
4. The item joins an existing incident (`matchIncident`) or starts one, labelled as machine-made until a person reviews it.
5. Reviewed records keep their classification unless an official source reports a resolution. Every change is logged in `incident_updates`.

Correct, approve or withdraw a record:

```
curl -X PATCH $APP_URL/api/admin/incidents -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"id":"BSC-2026-0015","source_url":"https://...","note":"Why","set":{"status":"resolved","origin":"curated"}}'
```

Use `"set":{"published":false}` to withdraw one.

## Choices worth knowing

- **Google News is off.** Its robots.txt disallows automated reads. GDELT, an open news index, does that job. `ENABLE_GOOGLE_NEWS=true` switches it on if you have cleared it.
- **CERT-In, NPCI, BSE and Reuters** have no feed wired in directly. Their news arrives through GDELT and the publishers.
- **Radar and globe** are drawn on canvas with D3 rather than MapLibre and Three.js. That needs no map tiles and lets the state boundaries follow DataMeet's map of India.
- **Bank logos** are trademarks, so marks are text. Fill `banks.logo_url` with images you may use.
- **Threat index** weights are in `src/lib/analytics.ts` and explained on the Threat Index page.

State boundaries: DataMeet community maps, CC BY 4.0. Land outline: Natural Earth.
