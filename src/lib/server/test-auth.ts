import { z } from 'zod';
import { getAuth } from './auth.ts';
import { getDb, schema } from './db/index.ts';
import { getFeatures } from './features.ts';

export const testLoginBody = z.object({
	email: z.email().max(200),
	name: z.string().trim().min(1).max(100),
	handle: z
		.string()
		.regex(/^[a-z0-9_]{3,20}$/)
		.optional(),
	displayName: z.string().trim().min(1).max(40).optional(),
	ageBracket: z.enum(['13_17', '18_plus']).default('18_plus'),
	role: z.enum(['member', 'mod', 'admin']).default('member')
});

export type TestLoginInput = z.infer<typeof testLoginBody>;

/** True only with TEST_AUTH=1 on a PGlite database (never production Postgres). */
export const testAuthEnabled = () => getFeatures().testAuth;

async function sign(value: string, secret: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
	return `${value}.${Buffer.from(sig).toString('base64')}`;
}

export interface TestLoginResult {
	userId: string;
	cookie: { name: string; value: string; maxAge: number; secure: boolean };
}

/**
 * Creates (or reuses) a user by email, optionally its profile, and a Better Auth session.
 * Returns the session cookie exactly as Better Auth signs it (value not URI-encoded).
 */
export async function testLogin(input: TestLoginInput): Promise<TestLoginResult> {
	const auth = await getAuth();
	const db = await getDb();
	if (!auth || !db) throw new Error('test login needs a database');
	const ctx = await auth.$context;

	const existing = await ctx.internalAdapter.findUserByEmail(input.email);
	const user =
		existing?.user ??
		(await ctx.internalAdapter.createUser(
			{ email: input.email, name: input.name, emailVerified: true },
			{ method: 'admin' }
		));

	if (input.handle) {
		const values = {
			userId: user.id,
			handle: input.handle,
			displayName: input.displayName ?? input.name,
			ageBracket: input.ageBracket,
			role: input.role
		};
		await db
			.insert(schema.profiles)
			.values(values)
			.onConflictDoUpdate({
				target: schema.profiles.userId,
				set: {
					handle: values.handle,
					displayName: values.displayName,
					ageBracket: values.ageBracket,
					role: values.role
				}
			});
	}

	const session = await ctx.internalAdapter.createSession(user.id);
	if (!session) throw new Error('could not create session');
	const cookie = ctx.authCookies.sessionToken;
	return {
		userId: user.id,
		cookie: {
			name: cookie.name,
			value: await sign(session.token, ctx.secret),
			maxAge: ctx.sessionConfig.expiresIn,
			secure: !!cookie.attributes.secure
		}
	};
}
