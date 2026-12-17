import { getDb } from '#lib/server/db/index.ts';
import { dataRequestStatus, type RequestStatus } from '#lib/server/accounts/facebook.ts';
import { rateLimit } from '#lib/server/http.ts';
import { clientIp } from '#lib/server/audit.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, request, getClientAddress }) => {
	const code = url.searchParams.get('code')?.trim().slice(0, 64) || null;
	if (!code) return { code: null, status: null };
	const limit = rateLimit(`dd-status:${clientIp(request, getClientAddress) ?? 'anon'}`, 30, 60_000);
	const db = await getDb();
	let status: RequestStatus = 'not_found';
	if (db && limit.ok) status = await dataRequestStatus(db, code);
	return { code, status, limited: !limit.ok };
};
