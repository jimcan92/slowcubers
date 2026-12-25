import {
	cleanComment,
	clearSession,
	createSession,
	defaultSessionId,
	deleteSession,
	deleteSolve,
	ensureDefaultSession,
	listOtherSolves,
	listSessions,
	listSolves,
	mergeSession,
	migrateLegacy,
	moveSolves,
	renameSession,
	restoreSolve,
	restoreSolves,
	saveSolve,
	showSessions,
	updateSolve,
	type SlowCubersDb,
	type StoredSession,
	type StoredSolve
} from '#lib/timer/db.ts';
import { SyncClient, SyncScheduler, type SyncStatus } from '#lib/sync/client.ts';
import { claimSolves, openMemberDb, openSharedDb } from '#lib/timer/accounts.ts';
import { csTimerFile } from '#lib/timer/export.ts';
import { importSolves, type ParsedImport } from '#lib/timer/import.ts';
import { isEventId, type EventId } from '#lib/timer/events.ts';
import type { Penalty, SolveResult } from '#lib/timer/machine.ts';
import {
	eventPbs,
	eventStats,
	newestAo100Mark,
	recordsBeaten,
	recordsBySession,
	resultOf,
	sessionStats
} from '#lib/timer/stats.ts';

export interface TimerSettings {
	/** Show the solves panel beside the timer (desktop only; phones never keep it open). */
	panel: boolean;
	inspection: boolean;
	sound: boolean;
	preview: boolean;
	/** Show a placeholder instead of the running time. */
	hideTime: boolean;
	/** Times come from another timer: a field to type them in takes the place of this one. */
	typing: boolean;
	/** Keep the screen on in the whole app, not only during a solve. */
	keepAwake: boolean;
	timerSize: Size;
	scrambleSize: Size;
	/** How long to hold before the timer is ready, in ms. */
	holdMs: number;
}

export const SIZES = ['s', 'm', 'l', 'xl'] as const;
export type Size = (typeof SIZES)[number];
export const HOLD_CHOICES = [0, 300, 550, 1000] as const;

export const DEFAULT_SETTINGS: TimerSettings = {
	panel: true,
	inspection: true,
	sound: true,
	preview: true,
	hideTime: false,
	typing: false,
	keepAwake: false,
	timerSize: 'm',
	scrambleSize: 'm',
	holdMs: 300
};

/** Saved settings over the defaults; anything unknown falls back. */
export function readSettings(saved: Partial<TimerSettings>): TimerSettings {
	const d = DEFAULT_SETTINGS;
	const flag = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
	const size = (v: unknown, or: Size) => SIZES.find((s) => s === v) ?? or;
	return {
		panel: flag(saved.panel, d.panel),
		inspection: flag(saved.inspection, d.inspection),
		sound: flag(saved.sound, d.sound),
		preview: flag(saved.preview, d.preview),
		hideTime: flag(saved.hideTime, d.hideTime),
		typing: flag(saved.typing, d.typing),
		keepAwake: flag(saved.keepAwake, d.keepAwake),
		timerSize: size(saved.timerSize, d.timerSize),
		scrambleSize: size(saved.scrambleSize, d.scrambleSize),
		holdMs: HOLD_CHOICES.find((h) => h === saved.holdMs) ?? d.holdMs
	};
}

/** How long Undo is offered after a change of many solves. */
export const UNDO_MS = 10_000;
/**
 * A deleted session is sent after that: the server takes only so many new solves an hour, so a large
 * one would need long to get back there.
 */
const AFTER_UNDO = UNDO_MS + 1000;

/** Takes a change back, also after a switch to another account. */
export type Undo = () => Promise<void>;

const SETTINGS_KEY = 'slowcubers:timer-settings';
const CURRENT_KEY = 'slowcubers:timer-current';

function readJson<T>(key: string): Partial<T> {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as Partial<T>) : {};
	} catch {
		return {};
	}
}

/** Whose solves are shown, and the database they are in. */
interface Account {
	userId: string | null;
	db: SlowCubersDb;
	loading: Promise<void>;
}

export class TimerState {
	eventId = $state<EventId>('333');
	sessionId = $state(defaultSessionId('333'));
	sessions = $state<StoredSession[]>([]);
	/** Current session's solves, oldest first. */
	solves = $state.raw<StoredSolve[]>([]);
	settings = $state<TimerSettings>({ ...DEFAULT_SETTINGS });
	loaded = $state(false);
	/** Solves finished since the page was opened, in any session. Not those imported or synced. */
	finished = $state(0);
	/** Server sync state; `off` when logged out. */
	syncStatus = $state<SyncStatus | 'off'>('off');
	/** Another tab changed the solves of this account: `refresh()` shows them (see +layout.svelte). */
	stale = $state(false);

	readonly results = $derived(this.solves.map(resultOf));
	readonly stats = $derived(sessionStats(this.results));
	readonly last = $derived(this.solves.at(-1));

	/** Solves of the event's other sessions; undefined while loading, null when that failed. */
	others = $state.raw<StoredSolve[] | null>();
	/** Each load of `others` has a number, so only the latest one counts. */
	private othersRun = 0;
	private othersSettled = 0;
	private readonly otherRecords = $derived(this.others && recordsBySession(this.others));
	private readonly madeAt = (index: number) => this.solves[index].createdAt;
	/** Solves here that set a PB: a record over all sessions of the event. Undefined until known. */
	readonly pbs = $derived.by(() => {
		if (this.others === undefined) return undefined;
		return this.otherRecords ? eventPbs(this.stats.pbs, this.otherRecords, this.madeAt) : [];
	});
	/** Whether the last solve set the best Ao100. Only worked out where it is shown. */
	readonly ao100Mark = $derived(
		this.last && newestAo100Mark(this.stats, this.others, this.last.createdAt)
	);
	/** Records that the last solve beat; undefined until known. */
	readonly beaten = $derived.by(() => {
		if (this.others === undefined || !this.last) return undefined;
		const beaten = recordsBeaten(
			this.stats.pbs,
			this.otherRecords ?? [],
			this.madeAt,
			this.solves.length - 1
		);
		// Without the other sessions, nobody can say that it is more than a session best.
		return this.others ? beaten : { pbs: [], session: [...beaten.pbs, ...beaten.session] };
	});
	/** Every session of the event together, in the order made. Only worked out where it is shown. */
	readonly allSolves = $derived.by(() => {
		// A solve that just moved may be in both lists until `others` is read again.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const here = new Set(this.solves.map((s) => s.clientId));
		return [...(this.others ?? []).filter((s) => !here.has(s.clientId)), ...this.solves].sort(
			(a, b) => a.createdAt - b.createdAt
		);
	});
	readonly allStats = $derived(eventStats(this.allSolves));

	private account: Account | undefined;
	private sync: SyncScheduler | undefined;
	/** To the other tabs: whose solves or sessions changed. */
	private tabs: BroadcastChannel | undefined;
	/** Changes of the lists on screen, to notice those made while reading. */
	private edits = 0;
	/** Where each solve was deleted: Undo may come after a switch to another account. */
	// Never shown, so it needs no reactivity.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	private deletedIn = new Map<string, Account>();

	constructor(
		private openDb: (userId: string | null) => SlowCubersDb = (id) =>
			id ? openMemberDb(id) : openSharedDb(),
		private syncFetch?: typeof fetch
	) {}

	/**
	 * Show the solves of a member (logged in with a profile), or the logged-out ones for `null`.
	 * What is on screen goes at once; from here on, everything is saved for the new account.
	 */
	async setAccount(userId: string | null): Promise<void> {
		if (this.account?.userId === userId) return this.account.loading;
		this.listen();
		this.stale = false;
		this.sync?.stop();
		this.sync = undefined;
		this.syncStatus = 'off';
		this.loaded = false;
		this.forgetOthers();
		this.solves = [];
		this.sessions = [];
		this.sessionId = defaultSessionId(this.eventId);
		const account: Account = { userId, db: this.openDb(userId), loading: Promise.resolve() };
		this.account = account;
		account.loading = this.load(account);
		return account.loading;
	}

	/** Resolves when the solves of the current account are loaded. */
	async init(): Promise<void> {
		await this.current.loading;
	}

	/** Whether the current account has a solve in this browser from before `time`. */
	async hasSolvesBefore(time: number): Promise<boolean> {
		const { db, loading } = this.current;
		await loading;
		return !!(await db.solves.where('createdAt').below(time).first());
	}

	private async load(account: Account) {
		this.settings = readSettings(readJson<TimerSettings>(SETTINGS_KEY));
		const { userId, db } = account;
		const shared = userId ? this.openDb(null) : db;
		try {
			await migrateLegacy(shared, localStorage);
		} catch {
			// Old data stays in localStorage and is retried next load.
		}
		let claimed = true;
		if (userId) {
			try {
				await claimSolves(shared, db, userId);
			} catch {
				// The solves stay where they are and are retried next load.
				claimed = false;
			} finally {
				shared.close();
			}
		}
		if (account !== this.account) return;
		const saved = readJson<{ eventId: string; sessionId: string }>(CURRENT_KEY);
		const eventId = saved.eventId && isEventId(saved.eventId) ? saved.eventId : '333';
		await this.selectEvent(eventId, saved.sessionId);
		if (account !== this.account) return;
		this.loaded = true;
		if (!userId) return;
		if (claimed) this.startSync(account, userId);
		// Pulling first would hide edits that still wait in the shared database.
		else this.syncStatus = 'paused';
	}

	private startSync({ db }: Account, userId: string) {
		const client = new SyncClient({
			db,
			userId,
			fetch: this.syncFetch,
			storage: localStorage,
			onStatus: (s) => (this.syncStatus = s),
			onChange: () => {
				// The tabs share the place up to which was pulled, so the others never get these.
				this.tellTabs();
				return this.reload();
			}
		});
		this.syncStatus = client.status;
		this.sync = new SyncScheduler(client);
		this.sync.start();
	}

	/** Not in the constructor: that also runs on the server. */
	private listen() {
		if (this.tabs || typeof BroadcastChannel === 'undefined') return;
		this.tabs = new BroadcastChannel('slowcubers:solves');
		this.tabs.onmessage = (e: MessageEvent<string | null>) => {
			if (this.account?.userId === e.data) this.stale = true;
		};
	}

	private tellTabs() {
		this.tabs?.postMessage(this.current.userId);
	}

	/** Show what another tab changed. */
	async refresh() {
		this.stale = false;
		await this.current.loading;
		await this.reload();
	}

	/** Re-read sessions and solves, unless the user went elsewhere meanwhile. */
	private async reload(): Promise<void> {
		const { current: account, eventId, sessionId, edits } = this;
		const sessions = await listSessions(account.db, eventId);
		const solves = await listSolves(account.db, eventId, sessionId);
		if (account !== this.account || eventId !== this.eventId || sessionId !== this.sessionId)
			return;
		// A solve saved here while reading may be missing in what was read.
		if (edits !== this.edits) return this.reload();
		// Another tab deleted it or merged it away: the newest one that is left.
		if (sessions.length && !sessions.some((s) => s.id === sessionId))
			return this.selectEvent(eventId, sessions.at(-1)?.id);
		this.sessions = sessions;
		this.solves = solves;
		void this.loadOthers();
	}

	private forgetOthers() {
		this.othersRun++;
		this.others = undefined;
	}

	/** Not awaited by callers: the session is shown and solves are saved without it. */
	private async loadOthers() {
		const run = ++this.othersRun;
		let solves: StoredSolve[] | null = null;
		try {
			solves = await listOtherSolves(this.current.db, this.eventId, this.sessionId);
		} catch {
			// Then no PBs, only session bests, until the next switch or sync.
		}
		if (run !== this.othersRun) return;
		this.others = solves;
		this.othersSettled = run;
	}

	/** Show a saved change of one solve, whichever session it is in. */
	private patch(clientId: string, change: (list: StoredSolve[]) => StoredSolve[]) {
		this.edits++;
		if (this.solves.some((s) => s.clientId === clientId)) {
			this.solves = change(this.solves);
			return;
		}
		if (this.others) this.others = change(this.others);
		// A load on its way may have been read just before the change.
		if (this.othersSettled !== this.othersRun) void this.loadOthers();
	}

	private changed(syncIn?: number) {
		this.tellTabs();
		this.sync?.schedule(syncIn);
	}

	/**
	 * Methods read this once, before their first `await`, so a switch of account in between cannot
	 * send a change to the wrong database.
	 */
	private get current(): Account {
		if (!this.account) throw new Error('TimerState.setAccount() was not called');
		return this.account;
	}

	private remember() {
		localStorage.setItem(
			CURRENT_KEY,
			JSON.stringify({ eventId: this.eventId, sessionId: this.sessionId })
		);
	}

	saveSettings(patch: Partial<TimerSettings>) {
		this.settings = { ...this.settings, ...patch };
		localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
	}

	/** An unknown session (say, another account's) falls back to the first one. */
	async selectEvent(eventId: EventId, sessionId?: string) {
		const account = this.current;
		await ensureDefaultSession(account.db, eventId);
		const sessions = await listSessions(account.db, eventId);
		if (account !== this.account) return;
		const pick = sessions.find((s) => s.id === sessionId) ?? sessions[0];
		this.eventId = eventId;
		this.sessions = sessions;
		await this.selectSession(pick.id);
	}

	async selectSession(sessionId: string) {
		const account = this.current;
		this.sessionId = sessionId;
		this.forgetOthers();
		const solves = await listSolves(account.db, this.eventId, sessionId);
		if (account !== this.account) return;
		this.solves = solves;
		void this.loadOthers();
		this.remember();
	}

	async newSession(name: string) {
		const account = this.current;
		const s = await createSession(account.db, this.eventId, name);
		if (account !== this.account) return;
		this.tellTabs();
		this.sessions = [...this.sessions, s];
		await this.selectSession(s.id);
	}

	async renameSession(id: string, name: string) {
		const account = this.current;
		await renameSession(account.db, id, name);
		const sessions = await listSessions(account.db, this.eventId);
		if (account !== this.account) return;
		this.tellTabs();
		this.sessions = sessions;
	}

	/** Deletes the solves of the session. */
	async clearSession(id: string): Promise<Undo> {
		const { current: account, eventId } = this;
		const ids = await clearSession(account.db, { id, eventId });
		await this.showBulk(account, eventId, id, id, AFTER_UNDO);
		return this.undo(account, eventId, id, id, (db) => restoreSolves(db, ids));
	}

	/** Deletes the session with its solves, then opens the newest other one. */
	async deleteSession(id: string): Promise<Undo> {
		const { current: account, eventId } = this;
		const next = this.sessions.findLast((s) => s.id !== id)?.id ?? defaultSessionId(eventId);
		const ids = await deleteSession(account.db, { id, eventId });
		await this.showBulk(account, eventId, id, next, AFTER_UNDO);
		return this.undo(
			account,
			eventId,
			id,
			next,
			async (db) => (await restoreSolves(db, ids)) + (await showSessions(db, [id]))
		);
	}

	/** Moves all solves to session `into` and opens that. The default session stays, empty. */
	async mergeSession(id: string, into: string): Promise<Undo> {
		const { current: account, eventId } = this;
		const ids = await mergeSession(account.db, { id, eventId }, into);
		await this.showBulk(account, eventId, id, into);
		return this.undo(account, eventId, id, into, (db) => moveSolves(db, ids, into, id));
	}

	/** Moves one solve; the open session stays open. */
	async moveSolve({ clientId, sessionId: from }: StoredSolve, to: string): Promise<Undo> {
		const { current: account, eventId, sessionId: open } = this;
		await moveSolves(account.db, [clientId], from, to);
		await this.showBulk(account, eventId, open, open);
		return this.undo(account, eventId, open, open, (db) => moveSolves(db, [clientId], to, from));
	}

	/** Shows a change of many solves; who is in session `from` goes to `to`. */
	private async showBulk(
		account: Account,
		eventId: EventId,
		from: string,
		to: string,
		syncIn?: number
	) {
		if (account !== this.account) return;
		this.edits++;
		if (from !== to && eventId === this.eventId && from === this.sessionId)
			await this.selectEvent(eventId, to);
		else await this.reload();
		if (account === this.account) this.changed(syncIn);
	}

	/** `back` returns how much it found to restore. */
	private undo(
		account: Account,
		eventId: EventId,
		from: string,
		to: string,
		back: (db: SlowCubersDb) => Promise<number>
	): Undo {
		return async () => {
			const now = this.current;
			// Not there any more: a login moved it to the member's database.
			if (!(await back(account.db)) && now !== account) {
				await now.loading;
				await back(now.db);
			}
			await this.showBulk(now, eventId, to, from);
		};
	}

	async addSolve(result: SolveResult, scramble: string, source: StoredSolve['source'] = 'timer') {
		const { current: account, eventId, sessionId, loaded } = this;
		if (!loaded) await ensureDefaultSession(account.db, eventId);
		const solve = await saveSolve(account.db, {
			eventId,
			sessionId,
			timeMs: result.timeMs,
			penalty: result.penalty,
			inspectionMs: result.inspectionMs,
			scramble,
			source
		});
		this.finished++;
		if (!loaded) {
			// The list being loaded may have been read just before this solve.
			await account.loading.catch(() => {});
			if (account === this.account) await this.reload();
		} else if (account === this.account && sessionId === this.sessionId) {
			this.edits++;
			// A reload may have read it already.
			if (!this.solves.some((s) => s.clientId === solve.clientId))
				this.solves = [...this.solves, solve];
		} else if (account === this.account && eventId === this.eventId) {
			// Another session was opened while this was saving.
			void this.loadOthers();
		}
		this.changed();
		return solve;
	}

	private async update(clientId: string, changes: Parameters<typeof updateSolve>[2]) {
		const account = this.current;
		const solve = await updateSolve(account.db, clientId, changes);
		if (account !== this.account || !solve) return;
		this.patch(clientId, (list) => list.map((s) => (s.clientId === clientId ? solve : s)));
		this.changed();
	}

	async setPenalty(clientId: string, penalty: Penalty) {
		await this.update(clientId, { penalty });
	}

	/** Editing the time itself marks the solve as manual. */
	async editTime(clientId: string, timeMs: number) {
		await this.update(clientId, { timeMs: Math.round(timeMs), source: 'manual' });
	}

	/** An empty text removes it. */
	async setComment(clientId: string, text: string) {
		await this.update(clientId, { comment: cleanComment(text) });
	}

	/** Add solves from a csTimer or Twisty Timer export, then show where they went. */
	async importFile(parsed: ParsedImport) {
		const account = this.current;
		const result = await importSolves(account.db, parsed);
		if (result.added && account === this.account) {
			const here = parsed.sessions.filter((s) => s.eventId === this.eventId);
			const largest = (list: ParsedImport['sessions']) =>
				list.toSorted((a, b) => b.solves.length - a.solves.length)[0];
			// Stay on the current event when the file has it.
			const target = largest(here.length ? here : parsed.sessions);
			if (target) await this.selectEvent(target.eventId, target.id);
			this.changed();
		}
		return result;
	}

	/** Every solve of the current account as a csTimer file, and how many those are. */
	async exportFile(): Promise<{ text: string; count: number }> {
		const account = this.current;
		const { db, loading } = account;
		// A login moves solves to another database meanwhile.
		await loading.catch(() => {});
		const [solves, sessions] = await db.transaction('r', db.solves, db.sessions, () =>
			Promise.all([db.solves.toArray(), db.sessions.toArray()])
		);
		if (account !== this.account) return this.exportFile();
		const shown = solves.filter((s) => !s.deleted && db.shows(s) && isEventId(s.eventId));
		return {
			text: csTimerFile(
				shown,
				sessions.filter((s) => db.shows(s))
			),
			count: shown.length
		};
	}

	async remove(clientId: string) {
		const account = this.current;
		this.deletedIn.set(clientId, account);
		await deleteSolve(account.db, clientId);
		if (account !== this.account) return;
		this.patch(clientId, (list) => list.filter((s) => s.clientId !== clientId));
		this.changed();
	}

	async restore(clientId: string) {
		const account = this.current;
		const { db } = this.deletedIn.get(clientId) ?? account;
		// Not there any more: a login moved it to the member's database.
		if (!(await restoreSolve(db, clientId))) await restoreSolve(account.db, clientId);
		if (account !== this.account) return;
		await this.reload();
		this.changed();
	}
}

export const timer = new TimerState();
