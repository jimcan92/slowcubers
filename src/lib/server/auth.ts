import { betterAuth } from 'better-auth';
import { eq } from 'drizzle-orm';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import type { RequestEvent } from '@sveltejs/kit';
import { getRequestEvent } from '$app/server';
import { env } from './env.ts';
import { getDb, schema, type Db } from './db/index.ts';
import { audit, clientIp, hashIp } from './audit.ts';

const DEV_SECRET = 'slowcubers-dev-secret-not-for-production-0123456789';

/** Session lifetime and the window for "fresh login" checks (seconds). */
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
export const FRESH_AGE = 60 * 10;

export function authOrigin(): string | undefined {
	return env.ORIGIN || env.BETTER_AUTH_URL || undefined;
}

function authSecret(): string {
	if (env.BETTER_AUTH_SECRET) return env.BETTER_AUTH_SECRET;
	if (process.env.NODE_ENV === 'production') {
		throw new Error('BETTER_AUTH_SECRET must be set in production when DATABASE_URL is set');
	}
	return DEV_SECRET;
}

/** getRequestEvent() throws outside a request (jobs, tests); the cookie plugin then skips. */
function currentEvent(): RequestEvent {
	try {
		return getRequestEvent();
	} catch {
		return undefined as unknown as RequestEvent;
	}
}

function createAuth(db: Db) {
	const origin = authOrigin();
	const secure = !!origin?.startsWith('https://');

	const google =
		env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
			? {
					clientId: env.GOOGLE_CLIENT_ID,
					clientSecret: env.GOOGLE_CLIENT_SECRET,
					scope: ['openid', 'email', 'profile'],
					disableDefaultScope: true,
					mapProfileToUser: () => ({ image: undefined })
				}
			: undefined;

	const facebook =
		env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET
			? {
					clientId: env.FACEBOOK_CLIENT_ID,
					clientSecret: env.FACEBOOK_CLIENT_SECRET,
					scope: ['public_profile', 'email'],
					disableDefaultScope: true,
					mapProfileToUser: (profile: { id?: string; sub?: string; email?: string | null }) =>
						profile.email
							? { image: undefined }
							: {
									image: undefined,
									email: `fb-${profile.id ?? profile.sub}@users.noreply.invalid`,
									emailVerified: false
								}
				}
			: undefined;

	return betterAuth({
		appName: 'SlowCubers',
		baseURL: origin,
		secret: authSecret(),
		trustedOrigins: origin ? [origin] : undefined,
		database: drizzleAdapter(db, { provider: 'pg', schema }),
		emailAndPassword: { enabled: false },
		socialProviders: {
			...(google ? { google } : {}),
			...(facebook ? { facebook } : {})
		},
		account: {
			encryptOAuthTokens: true,
			accountLinking: {
				enabled: true,
				disableImplicitLinking: true,
				allowDifferentEmails: true,
				allowUnlinkingAll: false,
				trustedProviders: []
			}
		},
		session: {
			expiresIn: SESSION_MAX_AGE,
			updateAge: 60 * 60 * 24,
			freshAge: FRESH_AGE
		},
		rateLimit: {
			enabled: true,
			window: 60,
			max: 10,
			storage: 'memory',
			// Session reads are not login attempts; the client polls them.
			customRules: { '/get-session': false }
		},
		advanced: {
			useSecureCookies: secure,
			defaultCookieAttributes: { sameSite: 'lax', httpOnly: true, secure },
			ipAddress: { ipAddressHeaders: ['cf-connecting-ip', 'x-forwarded-for'] }
		},
		databaseHooks: {
			session: {
				create: {
					// Only the hash is kept. Better Auth sets ipAddress here and nowhere else (a refresh
					// writes expiresAt/updatedAt only); rate limiting reads the request, not this column.
					before: async (session) => ({ data: { ipAddress: hashIp(session.ipAddress) } })
				}
			},
			account: {
				create: {
					after: async (account, ctx) => {
						// A second login method on an existing user is a link (first one is sign-up).
						const rows = await db
							.select({ id: schema.account.id })
							.from(schema.account)
							.where(eq(schema.account.userId, account.userId));
						if (rows.length < 2) return;
						await audit(db, {
							actorId: account.userId,
							action: 'account.link',
							target: account.providerId,
							ip: ctx?.request ? clientIp(ctx.request) : null
						});
					}
				},
				delete: {
					after: async (account, ctx) => {
						if (!account || ctx?.path !== '/unlink-account') return;
						await audit(db, {
							actorId: account.userId,
							action: 'account.unlink',
							target: account.providerId,
							ip: ctx?.request ? clientIp(ctx.request) : null
						});
					}
				}
			}
		},
		plugins: [sveltekitCookies(currentEvent)]
	});
}

export type Auth = ReturnType<typeof createAuth>;

let cached: { db: Db; auth: Auth } | null = null;

/** Better Auth instance, or `null` when no database is configured. */
export async function getAuth(): Promise<Auth | null> {
	const db = await getDb();
	if (!db) return null;
	if (!cached || cached.db !== db) cached = { db, auth: createAuth(db) };
	return cached.auth;
}
