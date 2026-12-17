export type PlaceLevel = 'region' | 'province' | 'city';

export interface Place {
	code: string;
	name: string;
	level: PlaceLevel;
	parent: string | null;
}

/** Codes chosen in the region → province → city pickers (province is empty for NCR cities). */
export interface PlaceSelection {
	region: string | null;
	province: string | null;
	city: string | null;
}

export async function fetchChildren(
	parent: string,
	fetcher: typeof fetch = fetch
): Promise<Place[]> {
	const res = await fetcher(`/api/places?parent=${encodeURIComponent(parent)}`);
	if (!res.ok) throw new Error(`places ${res.status}`);
	return ((await res.json()) as { places: Place[] }).places;
}
