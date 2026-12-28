import { schedule } from '../src/server/schedule';
schedule(); // standalone worker: run beside the web app with INGEST_IN_PROCESS=false on the web side
