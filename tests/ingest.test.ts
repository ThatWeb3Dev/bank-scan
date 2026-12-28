import test from 'node:test';
import assert from 'node:assert/strict';
process.env.PGLITE_DIR = 'memory'; process.env.DATABASE_URL = ''; process.env.ANTHROPIC_API_KEY = ''; process.env.RESEND_API_KEY = 'test'; process.env.MAIL_FROM = 'a@b.test';
const { ingest } = await import('../src/server/ingest'); const { db } = await import('../src/server/db'); const { snapshot } = await import('../src/server/repo'); const { queueDigest } = await import('../src/server/notify');

/** Runs the whole pipeline against stub feeds. The items below are test fixtures and never leave this file. */
const now = Date.now(); const when = (h: number) => new Date(now - h * 36e5).toUTCString();
const rss = (xs: [string, string, number, string][]) => `<rss version="2.0"><channel>${xs.map(([t, d, h, u]) => `<item><title><![CDATA[${t}]]></title><description><![CDATA[${d}]]></description><link>${u}</link><pubDate>${when(h)}</pubDate></item>`).join('')}</channel></rss>`;
const mails: any[] = []; let extra: [string, string, number, string][] = [];
globalThis.fetch = (async (u: any, o: any) => {
  const url = String(u);
  if (url.includes('api.resend.com')) { mails.push(JSON.parse(o.body)); return new Response('{}'); }
  if (url.includes('thehindu')) return new Response(rss([
    ['TEST Canara Bank hit by ransomware, UPI services suspended', 'TEST The bank said systems were isolated.', 3, 'https://www.thehindu.com/t1'],
    ['TEST UPI down: outage hits payments across India', 'TEST NPCI cites a technical issue.', 2, 'https://www.thehindu.com/t2'],
    ['TEST Canara Bank share price rises', 'x', 1, 'https://www.thehindu.com/t3'], ...extra]));
  if (url.includes('gdelt')) return new Response(JSON.stringify({ articles: [{ url: 'https://www.livemint.com/t9', title: 'TEST Canara Bank ransomware attack: UPI services still suspended', seendate: new Date(now - 36e5).toISOString().replace(/[-:]|\.\d+/g, ''), domain: 'livemint.com' }] }));
  return new Response('down', { status: 503 });
}) as typeof fetch;

test('ingestion end to end', async () => {
  const d = await db(); await d.q("insert into users (id,email) values ('u1','u@x.test')"); await d.q("insert into subscriptions values ('u1','ransomware','email'),('u1','daily','email')"); await d.q("insert into rate_limits values ('cursor:alerts',0,'2999-01-01')");
  const r = await ingest(() => {}); assert.equal(r!.incidents, 2);
  const s = await snapshot(); assert.equal(s.incidents.length, 31);
  const c = s.incidents.find((i) => i.banks.includes('canara'))!; assert.equal(c.category, 'ransomware'); assert.equal(c.verification, 'reported'); assert.equal(c.origin, 'rules'); assert.equal(c.sources.length, 2, 'second report joins the first');
  const o = s.incidents.find((i) => i.title.includes('UPI down'))!; assert.equal(o.malicious, false); assert.equal(o.category, 'outage');
  assert.ok(s.sources.find((x) => x.id === 'rbi-press')!.last_error?.includes('503')); assert.ok(s.last_sync);
  assert.ok(mails.length >= 1); assert.match(mails[0].subject, /Credibly reported/);
  const n = mails.length; const again = await ingest(() => {}); assert.equal(again!.articles, 0); assert.equal(mails.length, n, 'no repeat alerts');
  extra = [['TEST Canara Bank restores UPI services after ransomware attack', 'TEST Services were restored.', 0, 'https://www.thehindu.com/t4']]; await ingest(() => {});
  const c2 = (await snapshot()).incidents.find((i) => i.id === c.id)!; assert.equal(c2.status, 'resolved'); assert.ok(c2.timeline.some((t) => /Status changed/.test(t.text)));
  assert.equal(await queueDigest('daily'), 1);
});
