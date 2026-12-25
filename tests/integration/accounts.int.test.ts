import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { GET as placesGET } from '../../src/routes/api/places/+server.ts';
import {
	actions as welcomeActions,
	load as welcomeLoad
} from '../../src/routes/welcome/+page.server.ts';
import { load as profileLoad } from '../../src/routes/u/[handle]/+page.server.ts';
import {
	actions as profileActions,
	load as editProfileLoad
} from '../../src/routes/me/profile/+page.server.ts';
import {
	actions as privacyActions,
	load as privacyLoad
} from '../../src/routes/me/privacy/+page.server.ts';
import {
	actions as themeActions,
	load as themeLoad
} from '../../src/routes/me/theme/+page.server.ts';
import {
	actions as loginActions,
	load as loginPageLoad
} from '../../src/routes/me/login/+page.server.ts';
import { GET as settingsGET } from '../../src/routes/me/settings/+server.ts';
import { loadPublicProfile } from '../../src/lib/server/accounts/profile.ts';
import {
	countWhere,
	event,
	formRequest,
	freshDb,
	localsFor,
	login,
	restoreEnv,
	run
} from './helpers.ts';

let db: Db;

beforeEach(async () => {
	db = await freshDb();
});

afterAll(restoreEnv);

const CEBU_PROVINCE = '072200000';
const CEBU_CITY = '072217000';
const CENTRAL_VISAYAS = '070000000';

describe('places', () => {
	it('are seeded by the migrations', async () => {
		expect(await db.$count(schema.places)).toBe(1732);
		const [city] = await db
			.select()
			.from(schema.places)
			.where(eq(schema.places.psgcCode, CEBU_CITY));
		expect(city).toMatchObject({ name: 'City of Cebu', level: 'city', parentCode: CEBU_PROVINCE });
		const [prov] = await db
			.select()
			.from(schema.places)
			.where(eq(schema.places.psgcCode, CEBU_PROVINCE));
		expect(prov).toMatchObject({ name: 'Cebu', level: 'province', parentCode: CENTRAL_VISAYAS });
	});

	it('GET /api/places lists regions and children', async () => {
		const regions = await run(placesGET, event(new Request('http://x/api/places?level=region')));
		expect(regions.kind).toBe('response');
		const r = (regions as { response: Response }).response;
		expect(r.headers.get('cache-control')).toContain('public');
		expect((await r.json()).places).toHaveLength(17);

		const kids = await run(
			placesGET,
			event(new Request(`http://x/api/places?parent=${CEBU_PROVINCE}`))
		);
		const body = await (kids as { response: Response }).response.json();
		expect(body.places.map((p: { code: string }) => p.code)).toContain(CEBU_CITY);

		const bad = await run(placesGET, event(new Request('http://x/api/places?parent=abc')));
		expect((bad as { response: Response }).response.status).toBe(400);
	});
});

const onboard = (locals: App.Locals, data: Record<string, string>) =>
	run(welcomeActions.default, event(formRequest('http://x/welcome', data), locals));

const valid = {
	handle: 'Ana_Cubes',
	displayName: 'Ana',
	ageBracket: '18_plus',
	country: 'PH',
	region: CENTRAL_VISAYAS,
	province: CEBU_PROVINCE,
	city: CEBU_CITY,
	privacy: 'on'
};

describe('onboarding /welcome', () => {
	it('creates the profile and privacy consent, then goes home', async () => {
		const { userId, locals } = await login({ email: 'ana@test.invalid' });
		const out = await onboard(locals, valid);
		expect(out).toEqual({ kind: 'redirect', status: 303, location: '/' });
		const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
		expect(p).toMatchObject({
			handle: 'ana_cubes',
			ageBracket: '18_plus',
			countryCode: 'PH',
			psgcCode: CEBU_CITY
		});
		const consents = await db
			.select()
			.from(schema.consents)
			.where(eq(schema.consents.userId, userId));
		expect(consents.map((c) => c.kind)).toEqual(['privacy']);
	});

	it('records the kids notice for 13-17 and requires it', async () => {
		const { userId, locals } = await login({ email: 'kid@test.invalid' });
		const missing = await onboard(locals, { ...valid, handle: 'kid1', ageBracket: '13_17' });
		expect(missing.kind).toBe('fail');
		expect((missing as { data: { errors: object } }).data.errors).toHaveProperty('kidsNotice');

		const ok = await onboard(locals, {
			...valid,
			handle: 'kid1',
			ageBracket: '13_17',
			kidsNotice: 'on'
		});
		expect(ok.kind).toBe('redirect');
		const kinds = (
			await db.select().from(schema.consents).where(eq(schema.consents.userId, userId))
		).map((c) => c.kind);
		expect(kinds.sort()).toEqual(['kids_notice', 'privacy']);
	});

	it('rejects a duplicate handle with 409', async () => {
		const a = await login({ email: 'a@test.invalid' });
		await onboard(a.locals, valid);
		const b = await login({ email: 'b@test.invalid' });
		const out = await onboard(b.locals, { ...valid, handle: 'ana_cubes' });
		expect(out.kind).toBe('fail');
		expect((out as { status: number }).status).toBe(409);
		expect(await countWhere(db, 'profiles', 'user_id', b.userId)).toBe(0);
	});

	it('validates handle, words, places and consent', async () => {
		const { locals } = await login({ email: 'v@test.invalid' });
		const cases: [Record<string, string>, string][] = [
			[{ handle: 'ab' }, 'handle'],
			[{ handle: 'admin' }, 'handle'],
			[{ handle: 'fuck_cubes' }, 'handle'],
			[{ displayName: 'x' }, 'displayName'],
			[{ city: '012801000' }, 'city'],
			[{ region: '' }, 'region'],
			[{ privacy: '' }, 'privacy'],
			[{ country: 'XX' }, 'country']
		];
		for (const [patch, field] of cases) {
			const out = await onboard(locals, { ...valid, ...patch });
			expect(out.kind, JSON.stringify(patch)).toBe('fail');
			expect((out as { data: { errors: object } }).data.errors, field).toHaveProperty(field);
		}
	});

	it('accepts NCR cities directly under the region and non-PH countries', async () => {
		const ncr = await login({ email: 'ncr@test.invalid' });
		const [manila] = await db
			.select()
			.from(schema.places)
			.where(and(eq(schema.places.parentCode, '130000000'), eq(schema.places.level, 'city')))
			.limit(1);
		const out = await onboard(ncr.locals, {
			...valid,
			handle: 'ncr_cuber',
			region: '130000000',
			province: '',
			city: manila.psgcCode
		});
		expect(out.kind).toBe('redirect');

		const abroad = await login({ email: 'jp@test.invalid' });
		const out2 = await onboard(abroad.locals, {
			handle: 'jp_cuber',
			displayName: 'Kenji',
			ageBracket: '18_plus',
			country: 'JP',
			privacy: 'on'
		});
		expect(out2.kind).toBe('redirect');
		const [p] = await db
			.select()
			.from(schema.profiles)
			.where(eq(schema.profiles.userId, abroad.userId));
		expect(p.psgcCode).toBeNull();
	});

	it('under 13: deletes the user and keeps nothing', async () => {
		const { userId, locals } = await login({ email: 'young@test.invalid' });
		const e = event(formRequest('http://x/welcome', { ageBracket: 'under_13' }), locals);
		const out = await run(welcomeActions.default, e);
		expect(out).toEqual({ kind: 'redirect', status: 303, location: '/?notice=under13' });
		expect(e.cookies.deleted.length).toBeGreaterThan(0);
		for (const [table, col] of [
			['user', 'id'],
			['account', 'user_id'],
			['session', 'user_id'],
			['profiles', 'user_id'],
			['consents', 'user_id'],
			['audit_log', 'actor_id']
		]) {
			expect(await countWhere(db, table, col, userId), table).toBe(0);
		}
		expect(await db.$count(schema.user, eq(schema.user.email, 'young@test.invalid'))).toBe(0);
	});

	it('redirects onboarded users away from /welcome', async () => {
		const { locals } = await login({ email: 'done@test.invalid', handle: 'done_user' });
		const out = await run(welcomeLoad, event(new Request('http://x/welcome'), locals));
		expect(out).toEqual({ kind: 'redirect', status: 303, location: '/' });
	});
});

describe('public profile /u/[handle]', () => {
	async function school(name: string) {
		const [s] = await db
			.insert(schema.schools)
			.values({ name, psgcCode: CEBU_CITY, status: 'approved' })
			.returning();
		return s.id;
	}

	it('shows display name, place and PBs; 404 when missing, banned or deleted', async () => {
		const { userId } = await login({
			email: 'p@test.invalid',
			handle: 'pub_user',
			displayName: 'Pub'
		});
		await db
			.update(schema.profiles)
			.set({ psgcCode: CEBU_CITY })
			.where(eq(schema.profiles.userId, userId));
		const out = await run(
			profileLoad,
			event(new Request('http://x/u/pub_user'), undefined, {
				params: { handle: 'pub_user' }
			})
		);
		expect(out.kind).toBe('data');
		const profile = (out as { data: { profile: Record<string, unknown> } }).data.profile;
		expect(profile).toMatchObject({
			displayName: 'Pub',
			handle: 'pub_user',
			place: 'City of Cebu, Cebu'
		});

		const missing = await run(
			profileLoad,
			event(new Request('http://x/u/nobody'), undefined, { params: { handle: 'nobody' } })
		);
		expect(missing).toEqual({ kind: 'error', status: 404 });

		for (const status of ['banned', 'deleted'] as const) {
			await db.update(schema.profiles).set({ status }).where(eq(schema.profiles.userId, userId));
			const hidden = await run(
				profileLoad,
				event(new Request('http://x/u/pub_user'), undefined, { params: { handle: 'pub_user' } })
			);
			expect(hidden, status).toEqual({ kind: 'error', status: 404 });
		}
	});

	it('shows a school only when opted in, and for minors only with guardian consent', async () => {
		const sid = await school('Cebu Cubing High');
		const adult = await login({ email: 'ad@test.invalid', handle: 'adult_one' });
		await db
			.update(schema.profiles)
			.set({ schoolId: sid })
			.where(eq(schema.profiles.userId, adult.userId));
		expect((await loadPublicProfile(db, 'adult_one'))!.school).toBeNull();
		await db
			.update(schema.profiles)
			.set({ showSchool: true })
			.where(eq(schema.profiles.userId, adult.userId));
		expect((await loadPublicProfile(db, 'adult_one'))!.school).toBe('Cebu Cubing High');

		const kid = await login({ email: 'k@test.invalid', handle: 'kid_one', ageBracket: '13_17' });
		await db
			.update(schema.profiles)
			.set({ schoolId: sid, showSchool: true })
			.where(eq(schema.profiles.userId, kid.userId));
		const k1 = (await loadPublicProfile(db, 'kid_one'))!;
		expect(k1.school).toBeNull();
		// Nothing in the public data tells the age bracket.
		expect(Object.keys(k1).sort()).toEqual(
			['displayName', 'handle', 'initials', 'pbs', 'place', 'school', 'wca'].sort()
		);
		expect(k1.wca).toBeNull();
		await db
			.insert(schema.consents)
			.values({ userId: kid.userId, kind: 'school_guardian', version: 'x' });
		expect((await loadPublicProfile(db, 'kid_one'))!.school).toBe('Cebu Cubing High');
	});
});

describe('account pages', () => {
	const settingsActions = { ...profileActions, ...privacyActions, ...themeActions };
	const act = (
		name: keyof typeof settingsActions,
		locals: App.Locals,
		data: Record<string, string>
	) => run(settingsActions[name], event(formRequest(`http://x/me/${name}?/${name}`, data), locals));

	it('load only what they show, and only for a login with a profile', async () => {
		const { locals } = await login({ email: 'l@test.invalid', handle: 'loader' });
		const incomplete = await login({ email: 'nop@test.invalid' });
		const nobody = { user: null, session: null, profile: null };
		for (const [name, load, keys, ofProfile] of [
			[
				'profile',
				editProfileLoad,
				['countries', 'place', 'profile'],
				['countryCode', 'displayName', 'handle']
			],
			['privacy', privacyLoad, ['profile'], ['hideWcaId', 'minor', 'showSchool']],
			['theme', themeLoad, ['profile'], ['theme']],
			[
				'login',
				loginPageLoad,
				['accounts', 'fresh', 'freshUntil', 'profile', 'providers'],
				['notice']
			]
		] as const) {
			const visit = (who: App.Locals) => run(load, event(new Request(`http://x/me/${name}`), who));
			const out = await visit(locals);
			const data = (out as { data: { profile: object } }).data;
			expect(Object.keys(data).sort(), name).toEqual(keys);
			expect(Object.keys(data.profile).sort(), name).toEqual(ofProfile);
			expect(await visit(nobody)).toMatchObject({ kind: 'redirect', location: '/login' });
			expect(await visit(incomplete.locals)).toMatchObject({
				kind: 'redirect',
				location: '/welcome'
			});
		}
	});

	it('/me/settings leads to the cards on /more, with its query', async () => {
		const out = await run(settingsGET, event(new Request('http://x/me/settings?a=1')));
		expect(out).toEqual({ kind: 'redirect', status: 307, location: '/more?a=1' });
	});

	it('dismisses the notice about the Facebook link', async () => {
		const { userId, locals } = await login({ email: 'fb@test.invalid', handle: 'fb_notice' });
		const mine = eq(schema.profiles.userId, userId);
		await db.update(schema.profiles).set({ notice: 'fb_removed' }).where(mine);
		const out = await run(
			loginActions.dismissNotice,
			event(formRequest('http://x/me/login?/dismissNotice', {}), locals)
		);
		expect(out.kind).toBe('data');
		const [p] = await db.select().from(schema.profiles).where(mine);
		expect(p.notice).toBeNull();
	});

	it('persists privacy toggles, theme and profile edits', async () => {
		const { userId, locals } = await login({ email: 's@test.invalid', handle: 'set_user' });
		expect((await act('privacy', locals, { showSchool: 'on', hideWcaId: 'on' })).kind).toBe('data');
		expect((await act('theme', locals, { theme: 'slowcubers-dark' })).kind).toBe('data');
		expect((await act('theme', locals, { theme: 'evil<script>' })).kind).toBe('fail');
		expect(
			(
				await act('profile', locals, {
					displayName: 'New Name',
					country: 'PH',
					region: CENTRAL_VISAYAS,
					province: CEBU_PROVINCE
				})
			).kind
		).toBe('data');
		const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
		expect(p).toMatchObject({
			showSchool: true,
			hideWcaId: true,
			theme: 'slowcubers-dark',
			displayName: 'New Name',
			psgcCode: CEBU_PROVINCE
		});
		await act('privacy', locals, {});
		const [p2] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
		expect(p2.showSchool).toBe(false);
	});

	it('requires the guardian box for minors showing a school', async () => {
		const { userId, locals } = await login({
			email: 'm@test.invalid',
			handle: 'minor_set',
			ageBracket: '13_17'
		});
		const out = await act('privacy', locals, { showSchool: 'on' });
		expect(out.kind).toBe('fail');
		await act('privacy', locals, { showSchool: 'on', guardian: 'on' });
		expect(
			await db.$count(
				schema.consents,
				and(eq(schema.consents.userId, userId), eq(schema.consents.kind, 'school_guardian'))
			)
		).toBe(1);
	});

	it('logs out of all devices', async () => {
		const a = await login({ email: 'r@test.invalid', handle: 'revoker' });
		const b = await login({ email: 'r@test.invalid' });
		expect(await countWhere(db, 'session', 'user_id', a.userId)).toBe(2);
		const e = event(formRequest('http://x/me/login?/revokeAll', {}), a.locals);
		const out = await run(loginActions.revokeAll, e);
		expect(out.kind).toBe('redirect');
		expect(await countWhere(db, 'session', 'user_id', a.userId)).toBe(0);
		expect((await localsFor(b.cookieHeader)).user).toBeNull();
		expect(await countWhere(db, 'audit_log', 'actor_id', a.userId)).toBe(1);
		expect(e.cookies.deleted.length).toBeGreaterThan(0);
	});
});
