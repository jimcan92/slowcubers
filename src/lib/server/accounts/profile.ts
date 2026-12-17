import { and, eq } from 'drizzle-orm';
import { countryName } from '#lib/geo/countries.ts';
import { schema, type Db } from '../db/index.ts';
import { placeChain, publicPlaceLabel } from '../places.ts';
import { currentPbs } from '../solves.ts';
import { wcaAttribution, wcaPersonUrl } from '../wca/format.ts';
import {
	activeLinkFor,
	latestExportDate,
	officialPerson,
	type OfficialResult
} from '../wca/links.ts';

export interface PublicPb {
	eventId: string;
	eventName: string;
	single: number | null;
	ao5: number | null;
	ao12: number | null;
}

export interface PublicProfile {
	handle: string;
	displayName: string;
	initials: string;
	minor: boolean;
	place: string | null;
	school: string | null;
	pbs: PublicPb[];
	wca: PublicWca | null;
}

/** Official WCA data on a profile; null when nothing is linked or the member hides it. */
export interface PublicWca {
	wcaId: string;
	url: string;
	ph: boolean;
	results: OfficialResult[];
	attribution: string | null;
}

async function publicWca(db: Db, userId: string, hidden: boolean): Promise<PublicWca | null> {
	if (hidden) return null;
	const link = await activeLinkFor(db, userId);
	if (!link) return null;
	const official = await officialPerson(db, link.wcaId);
	const results = official && !official.missingSince ? official.results : [];
	const exportDate = results.length > 0 ? await latestExportDate(db) : null;
	return {
		wcaId: link.wcaId,
		url: wcaPersonUrl(link.wcaId),
		ph: official?.countryId === 'Philippines',
		results,
		attribution: exportDate ? wcaAttribution(exportDate) : null
	};
}

export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
	return (
		letters
			.map((p) => Array.from(p)[0] ?? '')
			.join('')
			.toUpperCase() || '?'
	);
}

const HIDDEN = new Set(['banned', 'deleted']);

/** Public view of a profile, or null when it doesn't exist or must look like it doesn't. */
export async function loadPublicProfile(db: Db, handle: string): Promise<PublicProfile | null> {
	const [p] = await db
		.select()
		.from(schema.profiles)
		.where(eq(schema.profiles.handle, handle.toLowerCase()));
	if (!p || HIDDEN.has(p.status)) return null;
	const minor = p.ageBracket === '13_17';

	const events = await db
		.select({ id: schema.events.id, name: schema.events.name, sort: schema.events.sortOrder })
		.from(schema.events);
	const byEvent = new Map<string, PublicPb & { sort: number }>();
	for (const row of await currentPbs(db, p.userId)) {
		const ev = events.find((e) => e.id === row.eventId);
		if (!ev) continue;
		const entry = byEvent.get(ev.id) ?? {
			eventId: ev.id,
			eventName: ev.name,
			single: null,
			ao5: null,
			ao12: null,
			sort: ev.sort
		};
		entry[row.kind] = row.valueMs;
		byEvent.set(ev.id, entry);
	}
	const pbs = [...byEvent.values()]
		.sort((a, b) => a.sort - b.sort)
		.map((pb) => ({
			eventId: pb.eventId,
			eventName: pb.eventName,
			single: pb.single,
			ao5: pb.ao5,
			ao12: pb.ao12
		}));

	let school: string | null = null;
	if (p.showSchool && p.schoolId) {
		let allowed = !minor;
		if (minor) {
			const [consent] = await db
				.select({ id: schema.consents.id })
				.from(schema.consents)
				.where(
					and(eq(schema.consents.userId, p.userId), eq(schema.consents.kind, 'school_guardian'))
				)
				.limit(1);
			allowed = !!consent;
		}
		if (allowed) {
			const [s] = await db
				.select({ name: schema.schools.name, status: schema.schools.status })
				.from(schema.schools)
				.where(eq(schema.schools.id, p.schoolId));
			if (s?.status === 'approved') school = s.name;
		}
	}

	return {
		handle: p.handle,
		displayName: p.displayName,
		initials: initials(p.displayName),
		minor,
		place:
			p.countryCode === 'PH'
				? publicPlaceLabel(await placeChain(db, p.psgcCode))
				: countryName(p.countryCode),
		school,
		pbs,
		wca: await publicWca(db, p.userId, p.hideWcaId)
	};
}
