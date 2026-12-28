const e = process.env;
export const env = {
  databaseUrl: e.DATABASE_URL || '',
  dataDir: e.PGLITE_DIR || './.data/bank-scan',
  appUrl: (e.APP_URL || (e.VERCEL_PROJECT_PRODUCTION_URL ? `https://${e.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/$/, ''),
  cronSecret: e.CRON_SECRET || '',
  adminToken: e.ADMIN_TOKEN || '',
  anthropicKey: e.ANTHROPIC_API_KEY || '',
  extractModel: e.AI_EXTRACT_MODEL || 'claude-haiku-5-5',
  analystModel: e.AI_ANALYST_MODEL || 'claude-sonnet-5-6',
  analystDailyCap: Number(e.AI_ANALYST_DAILY_CAP || 300),
  resendKey: e.RESEND_API_KEY || '',
  mailFrom: e.MAIL_FROM || '',
  telegramToken: e.TELEGRAM_BOT_TOKEN || '',
  telegramBot: e.TELEGRAM_BOT_NAME || '',
  telegramSecret: e.TELEGRAM_WEBHOOK_SECRET || '',
  googleNews: e.ENABLE_GOOGLE_NEWS === 'true',
  minutes: Math.min(60, Math.max(5, Number(e.INGEST_MINUTES || 10))),
  inProcess: e.INGEST_IN_PROCESS !== 'false' && !e.VERCEL,
  /** Serverless with no database: records live in memory, so accounts are switched off. */
  ephemeral: !!e.VERCEL && !e.DATABASE_URL,
  serverless: !!e.VERCEL,
  prod: e.NODE_ENV === 'production',
};
