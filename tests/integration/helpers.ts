import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { eq, sql } from 'drizzle-orm';
import { getAuth } from '../../src/lib/server/auth.ts';
import { getDb, resetDb, schema, type Db } from '../../src/lib/server/db/index.ts';
import { _resetRateLimits } from '../../src/lib/server/http.ts';
import { testLogin, type TestLoginInput } from '../../src/lib/server/test-auth.ts';

const saved = { ...process.env };

export const FB_SECRET = 'fb-test-secret';

/** Fresh in-memory database with TEST_AUTH on. */
export async function freshDb(extra: Record<string, string> = {}): Promise<Db> {
	process.env = {
		...saved,
		DATABASE_URL: 'pglite:memory',
		TEST_AUTH: '1',
		FACEBOOK_CLIENT_SECRET: FB_SECRET,
		...extra
	};
	delete process.env.ORIGIN;
	delete process.env.DPO_EMAIL;
	await resetDb();
	_resetRateLimits();
	return (await getDb())!;
}

export async function restoreEnv() {
	process.env = saved;
	await resetDb();
}

export interface Login {
	userId: string;
	cookieHeader: string;
	locals: App.Locals;
}

/** Test login, then build `locals` the way hooks.server.ts does. */
export async function login(
	input: Partial<TestLoginInput> & { email: string; name?: string }
): Promise<Login> {
	const { userId, cookie } = await testLogin({
		name: input.name ?? input.email.split('@')[0],
		ageBracket: '18_plus',
		role: 'member',
		...input
	} as TestLoginInput);
	const cookieHeader = `${cookie.name}=${encodeURIComponent(cookie.value)}`;
	return { userId, cookieHeader, locals: await localsFor(cookieHeader) };
}

export async function localsFor(cookieHeader: string): Promise<App.Locals> {
	const auth = (await getAuth())!;
	const db = (await getDb())!;
	const result = await auth.api.getSession({ headers: new Headers({ cookie: cookieHeader }) });
	if (!result) return { user: null, session: null, profile: null };
	const [profile] = await db
		.select()
		.from(schema.profiles)
		.where(eq(schema.profiles.userId, result.user.id));
	return { user: result.user, session: result.session, profile: profile ?? null };
}

export function cookieJar() {
	const deleted: string[] = [];
	return {
		deleted,
		set: () => {},
		get: () => undefined,
		getAll: () => [],
		delete: (name: string) => void deleted.push(name),
		serialize: () => ''
	};
}

export function formRequest(url: string, data: Record<string, string>): Request {
	return new Request(url, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams(data)
	});
}

export function jsonRequest(url: string, body: unknown): Request {
	return new Request(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
}

export function event(
	request: Request,
	locals: App.Locals = { user: null, session: null, profile: null },
	extra: Record<string, unknown> = {}
) {
	const cookies = cookieJar();
	return {
		request,
		url: new URL(request.url),
		locals,
		cookies,
		params: {},
		getClientAddress: () => '203.0.113.7',
		setHeaders: () => {},
		...extra
	};
}

export type Outcome =
	| { kind: 'redirect'; status: number; location: string }
	| { kind: 'fail'; status: number; data: Record<string, unknown> }
	| { kind: 'error'; status: number }
	| { kind: 'data'; data: unknown }
	| { kind: 'response'; response: Response };

/** Runs a load/action/handler and normalises SvelteKit's thrown redirects and errors. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function run(fn: (e: any) => unknown, e: unknown): Promise<Outcome> {
	try {
		const out = await fn(e);
		if (out instanceof Response) return { kind: 'response', response: out };
		if (isActionFailure(out)) {
			return { kind: 'fail', status: out.status, data: out.data as Record<string, unknown> };
		}
		return { kind: 'data', data: out };
	} catch (err) {
		if (isRedirect(err)) return { kind: 'redirect', status: err.status, location: err.location };
		if (isHttpError(err)) return { kind: 'error', status: err.status };
		throw err;
	}
}

export async function countWhere(db: Db, table: string, column: string, value: string) {
	// Table/column names come from the test itself, never from input.
	const res = await db.execute(
		sql.raw(
			`select count(*)::int as n from "${table}" where "${column}" = '${value.replace(/'/g, "''")}'`
		)
	);
	const rows = (Array.isArray(res) ? res : (res as { rows: { n: number }[] }).rows) as {
		n: number;
	}[];
	return Number(rows[0].n);
}

let seq = 0;
export function uuid(): string {
	return crypto.randomUUID();
}

/** Valid client solve, `createdAt` spaced 10 s apart by default. */
export function solve(over: Record<string, unknown> = {}) {
	seq++;
	return {
		clientId: uuid(),
		eventId: '333',
		sessionId: 'session-a',
		timeMs: 10_000 + seq,
		penalty: 'none',
		inspectionMs: 8000,
		scramble: "R U R' U' F2",
		source: 'timer',
		createdAt: Date.now() - 3_600_000 + seq * 10_000,
		...over
	};
}
