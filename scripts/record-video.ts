// Set or remove the YouTube video of a current record (Records page).
// Usage: DATABASE_URL=... tsx scripts/record-video.ts set <event> <single|average> <youtube url>
//        DATABASE_URL=... tsx scripts/record-video.ts remove <event> <single|average>
// The record is the world record; use --scope asia or --scope ph for another.
import { parseArgs } from 'node:util';
import { createDb } from '../src/lib/server/db/client.ts';
import { RECORD_SCOPES, RESULT_TYPES } from '../src/lib/server/wca/records.ts';
import { removeRecordVideo, setRecordVideo } from '../src/lib/server/wca/videos.ts';

const USAGE = `Usage: record-video.ts set <event> <single|average> <youtube url> [--scope world|asia|ph]
       record-video.ts remove <event> <single|average> [--scope world|asia|ph]`;

function stop(message: string): never {
	console.error(message);
	process.exit(1);
}

function readArgs() {
	try {
		return parseArgs({
			allowPositionals: true,
			options: { scope: { type: 'string', default: 'world' } }
		});
	} catch (err) {
		return stop(`${(err as Error).message}\n${USAGE}`);
	}
}

const { positionals, values } = readArgs();
const [command, eventId, typeArg, link] = positionals;
const type = RESULT_TYPES.find((t) => t === typeArg);
const scope = RECORD_SCOPES.find((s) => s === values.scope);
const count = command === 'set' ? 4 : command === 'remove' ? 3 : 0;
if (!type || !scope || positionals.length !== count) stop(USAGE);

const url = process.env.DATABASE_URL;
if (!url) stop('DATABASE_URL is not set');

const handle = await createDb(url);
const key = { scope, eventId, type };
try {
	if (command === 'set') {
		const { result, youtubeId } = await setRecordVideo(handle.db, key, link);
		console.log(`${scope} ${eventId} ${type} ${result}: video ${youtubeId}`);
	} else {
		const removed = await removeRecordVideo(handle.db, key);
		console.log(`${scope} ${eventId} ${type}: ${removed ? 'video removed' : 'had no video'}`);
	}
} catch (err) {
	console.error((err as Error).message);
	process.exitCode = 1;
} finally {
	await handle.close();
}
