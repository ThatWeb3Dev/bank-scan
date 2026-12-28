import { z } from 'zod';
import { env } from '@/server/env';
import { claude } from '@/server/extract';
import { ip, json, limited, sameOrigin } from '@/server/http';
import { snapshot } from '@/server/repo';
import { ANALYST_SYSTEM, buildContext, cleanCitations, localAnswer, retrieve, type Answer } from '@/lib/analyst';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const Body = z.object({ question: z.string().trim().min(3).max(500), history: z.array(z.object({ q: z.string().max(500), a: z.string().max(3000) })).max(4).default([]) });
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'Cross-site request refused' }, 403);
  if (await limited(`ask:${ip(req)}`, 12, 60)) return json({ error: 'That is a lot of questions at once. Wait a minute and ask again.' }, 429);
  const p = Body.safeParse(await req.json().catch(() => null)); if (!p.success) return json({ error: 'Ask a question between 3 and 500 characters.' }, 400);
  const s = await snapshot(); const now = Date.now(); const { question, history } = p.data; const c = claude();
  if (!c || (await limited('ask:day', env.analystDailyCap, 86400))) return json(localAnswer(question, s, now));
  // A follow-up such as "and last month?" needs the previous question to retrieve on.
  const r = retrieve(history.length ? `${history.at(-1)!.q} ${question}` : question, s, now); const ctx = buildContext(r.incidents, r.articles, s.banks);
  try {
    const m = await c.messages.create({
      model: env.analystModel, max_tokens: 4000, system: ANALYST_SYSTEM,
      messages: [...history.flatMap((h) => [{ role: 'user' as const, content: h.q }, { role: 'assistant' as const, content: h.a.replace(/\[\d+\]/g, '') }]),
        { role: 'user', content: `Today is ${new Date(now + 5.5 * 36e5).toISOString().slice(0, 10)} (IST). Records on file: ${s.incidents.length}; the ${r.incidents.length} most relevant follow.\n<records>${ctx.json}</records>\n\nQuestion: ${question}` }],
    });
    const text = m.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim(); if (!text) throw new Error('empty answer');
    return json({ ...cleanCitations(text, ctx.citations), engine: 'claude' } satisfies Answer);
  } catch (e) { console.warn('[analyst]', (e as Error).message); return json(localAnswer(question, s, now)); }
}
