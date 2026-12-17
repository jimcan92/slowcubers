import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Place, PlaceSelection } from '#lib/geo/places.ts';
import { schema, type Db } from './db/index.ts';

export type { Place, PlaceLevel, PlaceSelection } from '#lib/geo/places.ts';

export const PSGC_RE = /^[0-9]{9,10}$/;

export const placesQuery = z.union([
	z.object({ parent: z.string().regex(PSGC_RE) }),
	z.object({ level: z.literal('region') })
]);

const columns = {
	code: schema.places.psgcCode,
	name: schema.places.name,
	level: schema.places.level,
	parent: schema.places.parentCode
};

export async function listRegions(db: Db): Promise<Place[]> {
	return db
		.select(columns)
		.from(schema.places)
		.where(eq(schema.places.level, 'region'))
		.orderBy(asc(schema.places.psgcCode));
}

export async function listChildren(db: Db, parent: string): Promise<Place[]> {
	return db
		.select(columns)
		.from(schema.places)
		.where(eq(schema.places.parentCode, parent))
		.orderBy(asc(schema.places.name));
}

export async function getPlace(db: Db, code: string): Promise<Place | null> {
	const [row] = await db
		.select(columns)
		.from(schema.places)
		.where(eq(schema.places.psgcCode, code));
	return row ?? null;
}

/** The place and its ancestors, region first. */
export async function placeChain(db: Db, code: string | null): Promise<Place[]> {
	const chain: Place[] = [];
	let next = code;
	for (let i = 0; next && i < 4; i++) {
		const p = await getPlace(db, next);
		if (!p) break;
		chain.unshift(p);
		next = p.parent;
	}
	return chain;
}

/** Public place label: the city (with its province) or the province; never a region alone. */
export function publicPlaceLabel(chain: Place[]): string | null {
	const city = chain.find((p) => p.level === 'city');
	const province = chain.find((p) => p.level === 'province');
	if (city) return province ? `${city.name}, ${province.name}` : city.name;
	return province?.name ?? null;
}

/** Picker state for a stored code: chosen codes plus the option lists below the region. */
export async function pickerState(db: Db, code: string | null) {
	const chain = await placeChain(db, code);
	const selection: PlaceSelection = {
		region: chain.find((p) => p.level === 'region')?.code ?? null,
		province: chain.find((p) => p.level === 'province')?.code ?? null,
		city: chain.find((p) => p.level === 'city')?.code ?? null
	};
	const regions = await listRegions(db);
	const level1 = selection.region ? await listChildren(db, selection.region) : [];
	const level2 = selection.province ? await listChildren(db, selection.province) : [];
	return { regions, selection, level1, level2 };
}
