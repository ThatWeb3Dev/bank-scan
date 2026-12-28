export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { env } = await import('./server/env'); if (!env.inProcess) return;
  const g = globalThis as { __bankScanTimer?: boolean }; if (g.__bankScanTimer) return; g.__bankScanTimer = true;
  const { schedule } = await import('./server/schedule'); schedule();
}
