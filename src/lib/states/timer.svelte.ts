import {
	SlowCubersDb,
	createSession,
	defaultSessionId,
	deleteSolve,
	ensureDefaultSession,
	listSessions,
	listSolves,
	migrateLegacy,
	renameSession,
	restoreSolve,
	saveSolve,
	updateSolve,
	type StoredSession,
	type StoredSolve
} from '#lib/timer/db.ts';
import { SyncClient, SyncScheduler, type SyncStatus } from '#lib/sync/client.ts';
import { importSolves, type ParsedImport } from '#lib/timer/import.ts';
import { isEventId, type EventId } from '#lib/timer/events.ts';
import type { Penalty, SolveResult } from '#lib/timer/machine.ts';
import { resultOf, sessionStats } from '#lib/timer/stats.ts';

export interface TimerSettings {
	/** Show the solves panel beside the timer (desktop only; phones never keep it open). */
	panel: boolean;
	inspection: boolean;
	sound: boolean;
	preview: boolean;
	/** Show a placeholder instead of the running time. */
	hideTime: boolean;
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
		timerSize: size(saved.timerSize, d.timerSize),
		scrambleSize: size(saved.scrambleSize, d.scrambleSize),
		holdMs: HOLD_CHOICES.find((h) => h === saved.holdMs) ?? d.holdMs
	};
}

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

export class TimerState {
	eventId = $state<EventId>('333');
	sessionId = $state(defaultSessionId('333'));
	sessions = $state<StoredSession[]>([]);
	/** Current session's solves, oldest first. */
	solves = $state.raw<StoredSolve[]>([]);
	settings = $state<TimerSettings>({ ...DEFAULT_SETTINGS });
	loaded = $state(false);
	/** Server sync state; `off` when logged out. */
	syncStatus = $state<SyncStatus | 'off'>('off');

	readonly results = $derived(this.solves.map(resultOf));
	readonly stats = $derived(sessionStats(this.results));
	readonly last = $derived(this.solves.at(-1));

	private db: SlowCubersDb | undefined;
	private loading: Promise<void> | undefined;
	private sync: SyncScheduler | undefined;
	private syncUser: string | null = null;

	constructor(
		private makeDb: () => SlowCubersDb = () => new SlowCubersDb(),
		private syncFetch?: typeof fetch
	) {}

	/** Turn server sync on for a logged-in member (with a profile), off for `null`. */
	async setAccount(userId: string | null) {
		if (userId === this.syncUser) return;
		this.syncUser = userId;
		this.sync?.stop();
		this.sync = undefined;
		this.syncStatus = 'off';
		if (!userId) return;
		await this.init();
		if (this.syncUser !== userId) return;
		const client = new SyncClient({
			db: this.store,
			userId,
			fetch: this.syncFetch,
			storage: localStorage,
			onStatus: (s) => (this.syncStatus = s),
			onChange: () => this.reload()
		});
		this.syncStatus = client.status;
		this.sync = new SyncScheduler(client);
		this.sync.start();
	}

	/** Re-read sessions and solves after another device's solves arrive. */
	private async reload() {
		this.sessions = await listSessions(this.store, this.eventId);
		this.solves = await listSolves(this.store, this.eventId, this.sessionId);
	}

	private changed() {
		this.sync?.schedule();
	}

	/** Open the database, migrate old data and load the saved event/session. Safe to call twice. */
	init(): Promise<void> {
		this.loading ??= this.load();
		return this.loading;
	}

	private async load() {
		this.settings = readSettings(readJson<TimerSettings>(SETTINGS_KEY));
		this.db = this.makeDb();
		try {
			await migrateLegacy(this.db, localStorage);
		} catch {
			// Old data stays in localStorage and is retried next load.
		}
		const current = readJson<{ eventId: string; sessionId: string }>(CURRENT_KEY);
		const eventId = current.eventId && isEventId(current.eventId) ? current.eventId : '333';
		await this.selectEvent(eventId, current.sessionId);
		this.loaded = true;
	}

	private get store(): SlowCubersDb {
		if (!this.db) throw new Error('TimerState.init() was not called');
		return this.db;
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

	async selectEvent(eventId: EventId, sessionId?: string) {
		await ensureDefaultSession(this.store, eventId);
		const sessions = await listSessions(this.store, eventId);
		const pick = sessions.find((s) => s.id === sessionId) ?? sessions[0];
		this.eventId = eventId;
		this.sessions = sessions;
		await this.selectSession(pick.id);
	}

	async selectSession(sessionId: string) {
		this.sessionId = sessionId;
		this.solves = await listSolves(this.store, this.eventId, sessionId);
		this.remember();
	}

	async newSession(name: string) {
		const s = await createSession(this.store, this.eventId, name);
		this.sessions = [...this.sessions, s];
		await this.selectSession(s.id);
	}

	async renameSession(id: string, name: string) {
		await renameSession(this.store, id, name);
		this.sessions = await listSessions(this.store, this.eventId);
	}

	async addSolve(result: SolveResult, scramble: string, source: StoredSolve['source'] = 'timer') {
		const solve = await saveSolve(this.store, {
			eventId: this.eventId,
			sessionId: this.sessionId,
			timeMs: result.timeMs,
			penalty: result.penalty,
			inspectionMs: result.inspectionMs,
			scramble,
			source
		});
		this.solves = [...this.solves, solve];
		this.changed();
		return solve;
	}

	private replace(solve: StoredSolve | undefined) {
		if (!solve) return;
		this.solves = this.solves.map((s) => (s.clientId === solve.clientId ? solve : s));
	}

	async setPenalty(clientId: string, penalty: Penalty) {
		this.replace(await updateSolve(this.store, clientId, { penalty }));
		this.changed();
	}

	/** Editing the time itself marks the solve as manual. */
	async editTime(clientId: string, timeMs: number) {
		this.replace(
			await updateSolve(this.store, clientId, { timeMs: Math.round(timeMs), source: 'manual' })
		);
		this.changed();
	}

	/** Add solves from a csTimer or Twisty Timer export, then show where they went. */
	async importFile(parsed: ParsedImport) {
		const result = await importSolves(this.store, parsed);
		if (result.added) {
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

	async remove(clientId: string) {
		await deleteSolve(this.store, clientId);
		this.solves = this.solves.filter((s) => s.clientId !== clientId);
		this.changed();
	}

	async restore(clientId: string) {
		await restoreSolve(this.store, clientId);
		this.solves = await listSolves(this.store, this.eventId, this.sessionId);
		this.changed();
	}
}

export const timer = new TimerState();
