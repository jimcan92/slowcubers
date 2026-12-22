import { defaultSessionId, type SlowCubersDb, type StoredSolve } from '#lib/timer/db.ts';

/** Solve sync with the server. Logged-in only; never throws into the UI. */

export const BATCH = 100;
export const MIN_BACKOFF_MS = 5_000;
export const MAX_BACKOFF_MS = 5 * 60_000;
export const DEBOUNCE_MS = 2_000;
export const INTERVAL_MS = 60_000;
const PULL_LIMIT = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
	return `slowcubers:pull-cursor:${userId}`;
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

	constructor(opts: SyncOptions) {
		this.opts = opts;
		this.fetch = opts.fetch ?? ((...args) => fetch(...args));
		this.now = opts.now ?? Date.now;
	}

	private setStatus(s: SyncStatus) {
		if (this.status === s) return;
		this.status = s;
		this.opts.onStatus?.(s);
	}

	private async request(path: string, init?: RequestInit): Promise<unknown> {
		const res = await this.fetch(path, {
			...init,
			credentials: 'same-origin',
			headers: init?.body ? { 'content-type': 'application/json' } : undefined
		});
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
		return res.json();
	}

	private post(path: string, body: unknown) {
		return this.request(path, { method: 'POST', body: JSON.stringify(body) });
	}

	/** Push then pull. Safe to call often: overlapping calls share one run, backoff is respected. */
	run(): Promise<void> {
		if (this.status === 'stopped' || this.now() < this.nextAllowedAt) return Promise.resolve();
		this.running ??= this.cycle().finally(() => (this.running = undefined));
		return this.running;
	}

	stop() {
		this.setStatus('stopped');
	}

	private async cycle() {
		this.setStatus('syncing');
		try {
			await this.push();
			await this.pull();
			this.backoffMs = 0;
			this.nextAllowedAt = 0;
			this.setStatus('idle');
		} catch (e) {
			if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
				this.setStatus('stopped');
				return;
			}
			this.backoffMs = Math.min(MAX_BACKOFF_MS, Math.max(MIN_BACKOFF_MS, this.backoffMs * 2));
			const wait = Math.max(this.backoffMs, e instanceof HttpError ? e.retryAfterMs : 0);
			this.nextAllowedAt = this.now() + Math.min(MAX_BACKOFF_MS, wait);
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
				if (!was || row.syncedAt !== null || row.deleted !== was.deleted || !sameResult(row, was))
					return;
				Object.assign(row, changes);
			});
	}

	private readCursor(): Cursor {
		try {
			const raw = this.opts.storage?.getItem(cursorKey(this.opts.userId));
			const c = raw ? (JSON.parse(raw) as Cursor) : null;
			if (c && Number.isFinite(c.since) && Number.isFinite(c.afterId)) return c;
		} catch {
			// start over
		}
		return { since: 0, afterId: 0 };
	}

	async pull(): Promise<number> {
		let cursor = this.readCursor();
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
			this.opts.storage?.setItem(cursorKey(this.opts.userId), JSON.stringify(cursor));
			if (!res.next) break;
		}
		if (changed) this.opts.onChange?.();
		return changed;
	}

	/** Insert solves from other devices; never overwrite local unsynced edits or deletes. */
	async merge(solves: PulledSolve[]): Promise<number> {
		const { db } = this.opts;
		let changed = 0;
		await db.transaction('rw', db.solves, db.sessions, async () => {
			for (const s of solves) {
				const local = await db.solves.get(s.clientId);
				if (local) {
					if (local.syncedAt === null || local.deleted) continue;
					if (sameResult(local, s)) {
						if (!local.serverKnown) await db.solves.update(s.clientId, { serverKnown: true });
						continue;
					}
					await db.solves.update(s.clientId, {
						timeMs: s.timeMs,
						penalty: s.penalty,
						syncedAt: s.syncedAt,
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

/** Runs a SyncClient on start, when back online, after local changes (debounced) and every minute. */
export class SyncScheduler {
	private debounce: ReturnType<typeof setTimeout> | undefined;
	private interval: ReturnType<typeof setInterval> | undefined;
	private readonly online = () => this.client.run();

	constructor(readonly client: SyncClient) {}

	start() {
		this.client.run();
		window.addEventListener('online', this.online);
		this.interval = setInterval(() => {
			if (document.visibilityState !== 'hidden') this.client.run();
		}, INTERVAL_MS);
	}

	/** Call after a local change. */
	schedule() {
		clearTimeout(this.debounce);
		this.debounce = setTimeout(() => this.client.run(), DEBOUNCE_MS);
	}

	stop() {
		clearTimeout(this.debounce);
		clearInterval(this.interval);
		window.removeEventListener('online', this.online);
		this.client.stop();
	}
}
