import { defaultSessionId, type SlowCubersDb, type StoredSolve } from '#lib/timer/db.ts';

/** Solve sync with the server. Logged-in only; never throws into the UI. */

export const BATCH = 100;
export const MIN_BACKOFF_MS = 5_000;
export const MAX_BACKOFF_MS = 5 * 60_000;
export const DEBOUNCE_MS = 2_000;
export const INTERVAL_MS = 60_000;
const PULL_LIMIT = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Names the account a request is for; the server answers 409 when someone else is logged in. */
export const USER_HEADER = 'x-slowcubers-user';

export type SyncStatus = 'idle' | 'syncing' | 'paused' | 'stopped';

export class HttpError extends Error {
	constructor(
		readonly status: number,
		readonly body: { error?: string; fields?: Record<string, string[]> } = {},
		readonly retryAfterMs = 0
	) {
		super(`HTTP ${status}`);
	}
}

/** The request never got a full answer (no connection), unlike an HttpError. */
export class NetworkError extends Error {}

export interface PulledSolve {
	clientId: string;
	eventId: string;
	sessionId: string | null;
	timeMs: number;
	penalty: StoredSolve['penalty'];
	inspectionMs: number | null;
	scramble: string;
	source: StoredSolve['source'];
	createdAt: number;
	syncedAt: number;
}

interface Cursor {
	since: number;
	afterId: number;
}

export interface SyncOptions {
	db: SlowCubersDb;
	userId: string;
	fetch?: typeof fetch;
	storage?: Pick<Storage, 'getItem' | 'setItem'>;
	now?: () => number;
	onStatus?: (status: SyncStatus) => void;
	/** Called after a pull changed local data. */
	onChange?: () => void;
}

export function cursorKey(userId: string): string {
	// Not the older `slowcubers:pull-cursor:`: those cursors belong to the shared database.
	return `slowcubers:solves-cursor:${userId}`;
}

export function deletionCursorKey(userId: string): string {
	return `slowcubers:deletions-cursor:${userId}`;
}

/** The server wants a positive time; a DNF's raw time does not matter. */
function payload(s: StoredSolve) {
	return {
		clientId: s.clientId,
		eventId: s.eventId,
		sessionId: s.sessionId,
		timeMs: s.penalty === 'dnf' ? Math.max(1, s.timeMs) : s.timeMs,
		penalty: s.penalty,
		inspectionMs: s.inspectionMs,
		scramble: s.scramble,
		// Imported times count as typed in: they can never be ranked.
		source: s.source === 'import' ? 'manual' : s.source,
		createdAt: s.createdAt
	};
}

const sameResult = (
	a: Pick<StoredSolve, 'penalty' | 'timeMs'>,
	b: Pick<StoredSolve, 'penalty' | 'timeMs'>
) => a.penalty === b.penalty && (a.penalty === 'dnf' || a.timeMs === b.timeMs);

export class SyncClient {
	status: SyncStatus = 'idle';
	backoffMs = 0;
	/** No request before this time (backoff). */
	nextAllowedAt = 0;

	private opts: SyncOptions;
	private fetch: typeof fetch;
	private now: () => number;
	private running: Promise<void> | undefined;
	/** The current backoff came from a lost connection, not from the server. */
	private networkPaused = false;

	constructor(opts: SyncOptions) {
		this.opts = opts;
		this.fetch = opts.fetch ?? ((...args) => fetch(...args));
		this.now = opts.now ?? Date.now;
	}

	private setStatus(s: SyncStatus) {
		// A run still in flight must not bring a stopped client back.
		if (this.status === s || this.status === 'stopped') return;
		this.status = s;
		this.opts.onStatus?.(s);
	}

	private async request(path: string, init?: RequestInit): Promise<unknown> {
		let res: Response;
		try {
			res = await this.fetch(path, {
				...init,
				credentials: 'same-origin',
				headers: {
					[USER_HEADER]: this.opts.userId,
					...(init?.body ? { 'content-type': 'application/json' } : {})
				}
			});
		} catch (e) {
			throw new NetworkError('Request failed', { cause: e });
		}
		if (!res.ok) {
			let body = {};
			try {
				body = await res.json();
			} catch {
				// no JSON body
			}
			const retry = Number(res.headers.get('retry-after'));
			throw new HttpError(res.status, body, Number.isFinite(retry) ? retry * 1000 : 0);
		}
		try {
			return await res.json();
		} catch (e) {
			// Bad JSON is the server's fault; anything else is a connection lost mid-answer.
			if (e instanceof SyntaxError) throw e;
			throw new NetworkError('Response was cut off', { cause: e });
		}
	}

	private post(path: string, body: unknown) {
		return this.request(path, { method: 'POST', body: JSON.stringify(body) });
	}

	/** Push, then pull solves and deletions. Safe to call often: overlapping calls share one run, backoff is respected. */
	run(): Promise<void> {
		if (this.status === 'stopped' || this.now() < this.nextAllowedAt) return Promise.resolve();
		this.running ??= this.cycle().finally(() => (this.running = undefined));
		return this.running;
	}

	/** The connection is back: drop a wait caused by losing it (never one the server asked for) and run. */
	async reconnect(): Promise<void> {
		// A run that started before the drop may be about to fail; let it finish first.
		await this.running;
		if (this.networkPaused) {
			this.networkPaused = false;
			this.backoffMs = 0;
			this.nextAllowedAt = 0;
		}
		return this.run();
	}

	stop() {
		this.setStatus('stopped');
	}

	private async cycle() {
		this.setStatus('syncing');
		try {
			await this.push();
			await this.pull();
			await this.pullDeletions();
			this.backoffMs = 0;
			this.nextAllowedAt = 0;
			this.networkPaused = false;
			this.setStatus('idle');
		} catch (e) {
			// Logged out, not a member, or another account logged in from another tab.
			if (e instanceof HttpError && [401, 403, 409].includes(e.status)) {
				this.setStatus('stopped');
				return;
			}
			this.backoffMs = Math.min(MAX_BACKOFF_MS, Math.max(MIN_BACKOFF_MS, this.backoffMs * 2));
			const wait = Math.max(this.backoffMs, e instanceof HttpError ? e.retryAfterMs : 0);
			this.nextAllowedAt = this.now() + Math.min(MAX_BACKOFF_MS, wait);
			this.networkPaused = e instanceof NetworkError;
			this.setStatus('paused');
		}
	}

	async push(): Promise<void> {
		const { db } = this.opts;
		// Imports go last: thousands of old solves must not hold up today's (hourly limit).
		const imported = (s: StoredSolve) => Number(s.source === 'import');
		const pending = (await db.solves.filter((s) => s.syncedAt === null).toArray()).sort(
			(a, b) => imported(a) - imported(b) || a.createdAt - b.createdAt
		);

		// Ids the server cannot take stay local.
		const invalid = pending.filter((s) => !UUID.test(s.clientId));
		if (invalid.length) await this.mark(invalid, { syncedAt: -1 });
		const valid = pending.filter((s) => UUID.test(s.clientId));

		// Deletes, and edits of solves the server already has (delete + re-push = update).
		const toServerDelete = valid.filter((s) => s.serverKnown);
		for (let i = 0; i < toServerDelete.length; i += 500) {
			const chunk = toServerDelete.slice(i, i + 500);
			await this.post('/api/solves/delete', { clientIds: chunk.map((s) => s.clientId) });
			await this.mark(chunk, { serverKnown: false });
		}
		const deleted = valid.filter((s) => s.deleted);
		if (deleted.length) await this.mark(deleted, { syncedAt: this.now() });

		let queue = valid.filter((s) => !s.deleted);
		let size = BATCH;
		while (queue.length) {
			const batch = queue.slice(0, size);
			try {
				const res = (await this.post('/api/solves/sync', { solves: batch.map(payload) })) as {
					accepted: string[];
					duplicates: string[];
				};
				const done = new Set([...res.accepted, ...res.duplicates]);
				await this.mark(
					batch.filter((s) => done.has(s.clientId)),
					{ syncedAt: this.now(), serverKnown: true }
				);
				queue = queue.slice(batch.length);
			} catch (e) {
				if (!(e instanceof HttpError)) throw e;
				if (e.status === 429 && e.body.error === 'too_fast' && batch.length > 1) {
					// Solves recorded close together: send fewer at a time.
					size = Math.max(1, Math.floor(batch.length / 2));
					continue;
				}
				if (e.status === 400 && e.body.fields) {
					const bad = new Set(
						Object.keys(e.body.fields)
							.map((k) => /^solves\.(\d+)\./.exec(k)?.[1])
							.filter((x): x is string => x !== undefined)
							.map(Number)
					);
					if (bad.size === 0) throw e;
					const refused = batch.filter((_, i) => bad.has(i));
					await this.mark(refused, { syncedAt: -1 });
					queue = queue.filter((s) => !refused.includes(s));
					continue;
				}
				throw e;
			}
		}
	}

	/** Update rows only if the user did not change them while the request ran. */
	private async mark(sent: StoredSolve[], changes: Partial<StoredSolve>) {
		const byId = new Map(sent.map((s) => [s.clientId, s]));
		if (byId.size === 0) return;
		await this.opts.db.solves
			.where('clientId')
			.anyOf([...byId.keys()])
			.modify((row) => {
				const was = byId.get(row.clientId);
				if (!was || row.syncedAt !== null) return;
				if (row.deleted !== was.deleted || !sameResult(row, was)) {
					// The server has the old version, so the new edit or delete must reach it.
					if (changes.serverKnown) row.serverKnown = true;
					return;
				}
				Object.assign(row, changes);
			});
	}

	private readCursor(key: string): Cursor {
		try {
			const raw = this.opts.storage?.getItem(key);
			const c = raw ? (JSON.parse(raw) as Cursor) : null;
			if (c && Number.isFinite(c.since) && Number.isFinite(c.afterId)) return c;
		} catch {
			// start over
		}
		return { since: 0, afterId: 0 };
	}

	async pull(): Promise<number> {
		const key = cursorKey(this.opts.userId);
		let cursor = this.readCursor(key);
		let changed = 0;
		for (let page = 0; page < 100; page++) {
			const q = new URLSearchParams({
				since: String(cursor.since),
				afterId: String(cursor.afterId),
				limit: String(PULL_LIMIT)
			});
			const res = (await this.request(`/api/solves?${q}`)) as {
				solves: PulledSolve[];
				next: Cursor | null;
			};
			changed += await this.merge(res.solves);
			// The last page has no cursor: resume from its newest syncedAt (re-reading ties is harmless).
			const lastSync = res.solves.reduce((m, s) => Math.max(m, s.syncedAt), cursor.since);
			cursor = res.next ?? { since: lastSync, afterId: 0 };
			this.opts.storage?.setItem(key, JSON.stringify(cursor));
			if (!res.next) break;
		}
		if (changed) this.opts.onChange?.();
		return changed;
	}

	/** Remove solves that another device deleted. */
	async pullDeletions(): Promise<number> {
		const key = deletionCursorKey(this.opts.userId);
		let cursor = this.readCursor(key);
		let removed = 0;
		for (let page = 0; page < 100; page++) {
			const q = new URLSearchParams({
				since: String(cursor.since),
				afterId: String(cursor.afterId),
				limit: String(PULL_LIMIT)
			});
			let res: { clientIds: string[]; next: Cursor | null; lastDeletedAt: number | null };
			try {
				res = (await this.request(`/api/solves/deletions?${q}`)) as typeof res;
			} catch (e) {
				// An older server does not have this endpoint.
				if (e instanceof HttpError && e.status === 404) break;
				throw e;
			}
			removed += await this.applyDeletions(res.clientIds);
			cursor = res.next ?? { since: res.lastDeletedAt ?? cursor.since, afterId: 0 };
			this.opts.storage?.setItem(key, JSON.stringify(cursor));
			if (!res.next) break;
		}
		if (removed) this.opts.onChange?.();
		return removed;
	}

	/**
	 * Really removes the rows, so a solve restored later is merged as new. Kept: unsynced changes
	 * (they are pushed again), solves the server refused, and solves deleted on this device: those
	 * are hidden already and Undo needs the row.
	 */
	private applyDeletions(clientIds: string[]): Promise<number> {
		return this.opts.db.solves
			.where('clientId')
			.anyOf(clientIds)
			.filter((s) => s.syncedAt !== null && s.syncedAt !== -1 && !s.deleted)
			.delete();
	}

	/** Insert solves from other devices; never overwrite local unsynced edits or deletes. */
	async merge(solves: PulledSolve[]): Promise<number> {
		const { db } = this.opts;
		let changed = 0;
		await db.transaction('rw', db.solves, db.sessions, async () => {
			for (const s of solves) {
				const local = await db.solves.get(s.clientId);
				if (local) {
					if (local.syncedAt === null) continue;
					if (local.deleted && local.serverKnown !== false) {
						// The server was never told about this delete (a push whose answer got lost).
						await db.solves.update(s.clientId, { syncedAt: null, serverKnown: true });
						continue;
					}
					// Still marked deleted here: our delete reached the server, then another device
					// restored the solve.
					if (!local.deleted && sameResult(local, s)) {
						if (!local.serverKnown) await db.solves.update(s.clientId, { serverKnown: true });
						continue;
					}
					await db.solves.update(s.clientId, {
						timeMs: s.timeMs,
						penalty: s.penalty,
						syncedAt: s.syncedAt,
						deleted: false,
						serverKnown: true
					});
					changed++;
					continue;
				}
				const sessionId = s.sessionId ?? defaultSessionId(s.eventId);
				if (!(await db.sessions.get(sessionId))) {
					const isDefault = sessionId === defaultSessionId(s.eventId);
					await db.sessions.put({
						id: sessionId,
						eventId: s.eventId,
						name: isDefault ? 'Session 1' : 'Synced session',
						createdAt: s.createdAt
					});
				}
				await db.solves.put({
					clientId: s.clientId,
					eventId: s.eventId,
					sessionId,
					timeMs: s.timeMs,
					penalty: s.penalty,
					inspectionMs: s.inspectionMs,
					scramble: s.scramble,
					source: s.source,
					createdAt: s.createdAt,
					syncedAt: s.syncedAt,
					deleted: false,
					serverKnown: true
				});
				changed++;
			}
		});
		return changed;
	}
}

/**
 * Runs a SyncClient on start, when back online, when the page is shown again, after local changes
 * (debounced) and every minute. Does nothing while the browser is offline.
 */
export class SyncScheduler {
	private debounce: ReturnType<typeof setTimeout> | undefined;
	private interval: ReturnType<typeof setInterval> | undefined;
	private readonly online = () => void this.client.reconnect();
	private readonly visible = () => {
		if (document.visibilityState !== 'hidden') this.run();
	};

	constructor(readonly client: SyncClient) {}

	private run() {
		if (navigator.onLine === false) return;
		void this.client.run();
	}

	start() {
		this.run();
		window.addEventListener('online', this.online);
		document.addEventListener('visibilitychange', this.visible);
		this.interval = setInterval(this.visible, INTERVAL_MS);
	}

	/** Call after a local change. */
	schedule() {
		clearTimeout(this.debounce);
		this.debounce = setTimeout(() => this.run(), DEBOUNCE_MS);
	}

	stop() {
		clearTimeout(this.debounce);
		clearInterval(this.interval);
		window.removeEventListener('online', this.online);
		document.removeEventListener('visibilitychange', this.visible);
		this.client.stop();
	}
}
