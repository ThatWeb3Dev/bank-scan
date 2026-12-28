import { db } from '../src/server/db';
const d = await db(); const [r] = await d.q('select (select count(*) from banks)::int banks, (select count(*) from incidents)::int incidents, (select count(*) from articles)::int articles');
console.log('Database ready:', r); process.exit(0);
