import { db } from '@/server/db';
import { ip, json, limited } from '@/server/http';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
/** Sends the latest version number. The browser refetches the snapshot when it changes. */
export async function GET(req: Request) {
  if (await limited(`stream:${ip(req)}`, 30, 60)) return json({ error: 'Too many connections. Try again in a minute.' }, 429);
  const enc = new TextEncoder(); const d = await db(); let timer: ReturnType<typeof setTimeout>; let last = ''; const born = Date.now();
  const body = new ReadableStream({
    start(c) {
      const stop = () => { clearTimeout(timer); try { c.close(); } catch { /* already closed */ } };
      const tick = async () => {
        try {
          const [r] = await d.q("select (select coalesce(max(id),0) from events)::text || ':' || (select coalesce(max(id),0) from ingest_runs where finished_at is not null)::text || ':' || (select coalesce(max(updated_at)::text,'') from incidents) as v");
          c.enqueue(enc.encode(r.v !== last ? `event: version\ndata: ${JSON.stringify(r.v)}\n\n` : ': keep-alive\n\n')); last = r.v;
          if (Date.now() - born > 280_000) return stop();
          timer = setTimeout(tick, 8000);
        } catch { stop(); }
      };
      req.signal.addEventListener('abort', stop); void tick();
    },
    cancel() { clearTimeout(timer); },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' } });
}
