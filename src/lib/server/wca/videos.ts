import { and, eq } from 'drizzle-orm';
import { schema, type Db } from '../db/index.ts';
import { formatWcaResult } from './format.ts';
import type { RecordScope, ResultType } from './records.ts';

const ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** The 11-character video id of a YouTube watch, youtu.be, shorts or embed URL, or null. */
export function youtubeId(input: string): string | null {
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	if (url.username || url.password || url.port) return null;
	const host = url.hostname.replace(/^(www|m)\./, '');
	let id: string | null | undefined;
	if (host === 'youtu.be') id = /^\/([^/]+)\/?$/.exec(url.pathname)?.[1];
	else if (host === 'youtube.com' && /^\/watch\/?$/.test(url.pathname)) {
		id = url.searchParams.get('v');
	} else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
		id = /^\/(?:shorts|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
	}
	return id && ID_RE.test(id) ? id : null;
}

export interface RecordKey {
	scope: RecordScope;
	eventId: string;
	type: ResultType;
}

async function currentBest(db: Db, key: RecordKey): Promise<number> {
	const rec = schema.wcaRecords;
	const [row] = await db
		.select({ best: rec.best })
		.from(rec)
		.where(and(eq(rec.scope, key.scope), eq(rec.eventId, key.eventId), eq(rec.type, key.type)));
	if (!row) throw new Error(`No ${key.scope} record for ${key.eventId} ${key.type}.`);
	return row.best;
}

/** Stores the video of a current record. Scopes that share the result share the video. */
export async function setRecordVideo(
	db: Db,
	key: RecordKey,
	url: string
): Promise<{ result: string; youtubeId: string }> {
	const id = youtubeId(url);
	if (!id) throw new Error('Not a YouTube video link.');
	const best = await currentBest(db, key);
	const v = schema.wcaRecordVideos;
	await db
		.insert(v)
		.values({ eventId: key.eventId, type: key.type, best, youtubeId: id })
		.onConflictDoUpdate({ target: [v.eventId, v.type, v.best], set: { youtubeId: id } });
	return { result: formatWcaResult(key.eventId, best, key.type) ?? '', youtubeId: id };
}

/** Removes the video of a current record; false when it had none. */
export async function removeRecordVideo(db: Db, key: RecordKey): Promise<boolean> {
	const best = await currentBest(db, key);
	const v = schema.wcaRecordVideos;
	const gone = await db
		.delete(v)
		.where(and(eq(v.eventId, key.eventId), eq(v.type, key.type), eq(v.best, best)))
		.returning({ best: v.best });
	return gone.length > 0;
}
