import { ingest } from '../src/server/ingest';
console.log((await ingest()) ?? 'Another run holds the lock.'); process.exit(0);
