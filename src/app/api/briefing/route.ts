import { briefing } from '@/lib/briefing';
import { snapshot } from '@/server/repo';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const days = new URL(req.url).searchParams.get('period') === 'weekly' ? 7 : 1; const now = Date.now();
  const day = new Date(now + 5.5 * 36e5).toISOString().slice(0, 10);
  return new Response(briefing(await snapshot(), now, days), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': `attachment; filename="bank-scan-${days === 1 ? 'daily' : 'weekly'}-${day}.md"` } });
}
