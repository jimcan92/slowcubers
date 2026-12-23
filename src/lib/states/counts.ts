import { resolve } from '$app/paths';
import { manilaDay, SOURCES, type Metric, type SourceId } from '#lib/counts.ts';
import { pwa } from './pwa.svelte.ts';
import { ui } from './ui.svelte.ts';

const PREFIX = 'slowcubers:';
const KEY = `${PREFIX}counted`;

/** All that is remembered for the counts: nothing here may tell devices apart. */
interface Counted {
	day: string;
	sent: Metric[];
	waiting: Metric[];
}

function allowed(): boolean {
	const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
	return !nav.globalPrivacyControl && nav.doNotTrack !== '1' && !nav.webdriver;
}

/** Today's; on a new day the device counts as opened again. */
function read(): Counted {
	const day = manilaDay(Date.now());
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Counted | null;
		if (saved?.day === day && Array.isArray(saved.sent) && Array.isArray(saved.waiting)) {
			return saved;
		}
	} catch {
		// Blocked or broken: save() decides whether anything is sent.
	}
	return { day, sent: [], waiting: ['open'] };
}

/** False when the browser cannot remember it, so it would be counted again and again. */
function save(counted: Counted): boolean {
	try {
		localStorage.setItem(KEY, JSON.stringify(counted));
		return true;
	} catch {
		return false;
	}
}

/**
 * Tells the server what this device did today for the first time, so it can add one to the totals
 * of the day. Fails silently.
 */
export class DeviceCounts {
	private on = false;
	private ready = false;
	private startedAt = 0;
	/** Nothing was saved here before this visit. */
	private fresh = false;

	/** Before anything else is saved: whether the device is new shows in what is already there. */
	start() {
		if (this.on || !allowed()) return;
		try {
			this.fresh = !Object.keys(localStorage).some((key) => key.startsWith(PREFIX));
		} catch {
			return;
		}
		this.on = true;
		this.startedAt = Date.now();
		if (this.fresh) this.add('new');
		window.addEventListener('online', () => void this.send());
		// An installed app can stay open for days.
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') void this.send();
		});
	}

	/** Sends from here on. `hasSolvesBefore` waits for the timer, which goes first. */
	async whenReady(hasSolvesBefore: (time: number) => Promise<boolean>) {
		if (!this.on) return;
		// When the solves cannot be read, nobody knows.
		const known = await hasSolvesBefore(this.startedAt).catch(() => true);
		if (known && this.fresh) {
			const counted = read();
			save({ ...counted, waiting: counted.waiting.filter((m) => m !== 'new') });
		}
		this.ready = true;
		await this.send();
	}

	add(metric: Metric) {
		if (!this.on) return;
		this.note(metric);
		void this.send();
	}

	async send() {
		if (!this.ready || ui.focus || navigator.onLine === false || !allowed()) return;
		if (pwa.standalone) this.note('installed');
		const { day, sent, waiting } = read();
		if (!waiting.length) return;
		// Before the answer, so another tab does not send the same.
		if (!save({ day, sent: [...sent, ...waiting], waiting: [] })) return;
		if (await post(waiting)) return;
		const later = read();
		if (later.day !== day) return;
		save({
			day,
			sent: later.sent.filter((m) => !waiting.includes(m)),
			waiting: [...waiting, ...later.waiting]
		});
	}

	private note(metric: Metric) {
		const counted = read();
		if (counted.sent.includes(metric) || counted.waiting.includes(metric)) return;
		save({ ...counted, waiting: [...counted.waiting, metric] });
	}
}

/** False when it is worth another try. */
async function post(events: Metric[]): Promise<boolean> {
	try {
		const res = await fetch(resolve('/api/count'), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ events }),
			// No cookies: the server must not learn who this is.
			credentials: 'omit',
			keepalive: true
		});
		return res.ok || res.status === 400;
	} catch {
		return false;
	}
}

/** The link this URL came from, and the URL without it. */
export function takeSource(url: URL): { metric: `from:${SourceId}`; clean: URL } | null {
	const from = url.searchParams.get('from');
	const source = SOURCES.find((s) => s.id === from);
	if (!source) return null;
	const clean = new URL(url);
	clean.searchParams.delete('from');
	return { metric: `from:${source.id}`, clean };
}

export const deviceCounts = new DeviceCounts();
