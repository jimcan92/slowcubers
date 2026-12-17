import { fail } from '@sveltejs/kit';
import { clientIp } from '#lib/server/audit.ts';
import { fieldErrors, formToObject } from '#lib/server/accounts/onboarding.ts';
import { clearNotice, linkedAccounts } from '#lib/server/accounts/settings.ts';
import { freshUntil, isFresh } from '#lib/server/session.ts';
import { wcaAttribution, wcaPersonUrl } from '#lib/server/wca/format.ts';
import {
	activeLinkFor,
	disputeFormSchema,
	fileWcaDispute,
	latestExportDate,
	officialPerson,
	setHideWcaId,
	unlinkWca
} from '#lib/server/wca/links.ts';
import { parseResultCode, wcaMember } from '#lib/server/wca/member.ts';
import {
	COOKIE_PATH,
	DISPUTE_COOKIE,
	disputeCookieSchema,
	verifyValue,
	wcaConfig
} from '#lib/server/wca/oauth.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const WCA_NOTICES = ['wca_revoked', 'wca_dispute_upheld', 'wca_dispute_rejected'] as const;

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const { db, user, session, profile } = await wcaMember(locals);
	const link = await activeLinkFor(db, user.id);
	const official = link ? await officialPerson(db, link.wcaId) : null;
	const dispute = verifyValue(DISPUTE_COOKIE, cookies.get(DISPUTE_COOKIE), disputeCookieSchema);
	const exportDate = official ? await latestExportDate(db) : null;
	const notice = (WCA_NOTICES as readonly string[]).includes(profile.notice ?? '')
		? (profile.notice as (typeof WCA_NOTICES)[number])
		: null;

	return {
		configured: !!wcaConfig(),
		result: parseResultCode(url.searchParams.get('result')),
		link: link
			? {
					wcaId: link.wcaId,
					url: wcaPersonUrl(link.wcaId),
					verifiedAt: link.verifiedAt.toISOString()
				}
			: null,
		official: official
			? {
					name: official.name,
					missingSince: official.missingSince,
					results: official.results,
					ph: official.countryId === 'Philippines'
				}
			: null,
		attribution: exportDate ? wcaAttribution(exportDate) : null,
		dispute: dispute && dispute.userId === user.id ? { wcaId: dispute.wcaId } : null,
		hideWcaId: profile.hideWcaId,
		notice,
		fresh: isFresh(session),
		freshUntil: freshUntil(session),
		providers: (await linkedAccounts(db, user.id)).map((a) => a.providerId)
	};
};

const ip = (e: RequestEvent) => clientIp(e.request, e.getClientAddress);

export const actions: Actions = {
	unlink: async (event) => {
		const { db, user, session } = await wcaMember(event.locals);
		if (!isFresh(session)) {
			return fail(403, { action: 'unlink', error: 'Log in again to unlink.', stale: true });
		}
		const form = await event.request.formData();
		if (form.get('confirm') !== 'on') {
			return fail(400, { action: 'unlink', error: 'Tick the box to confirm.', stale: false });
		}
		const result = await unlinkWca(db, user.id, ip(event));
		if (!result.ok) {
			return fail(400, { action: 'unlink', error: 'No WCA ID is linked.', stale: false });
		}
		return { action: 'unlink', unlinked: result.wcaId };
	},

	hide: async (event) => {
		const { db, user } = await wcaMember(event.locals);
		const form = await event.request.formData();
		const hide = form.get('hideWcaId') === 'on';
		await setHideWcaId(db, user.id, hide);
		return { action: 'hide', saved: true };
	},

	dispute: async (event) => {
		const { db, user } = await wcaMember(event.locals);
		const proof = verifyValue(
			DISPUTE_COOKIE,
			event.cookies.get(DISPUTE_COOKIE),
			disputeCookieSchema
		);
		if (!proof || proof.userId !== user.id) {
			return fail(400, {
				action: 'dispute',
				error: 'Log in to WCA again (Claim my WCA ID) before filing a dispute.'
			});
		}
		const values = formToObject(await event.request.formData());
		const parsed = disputeFormSchema.safeParse(values);
		if (!parsed.success) {
			return fail(400, { action: 'dispute', values, errors: fieldErrors(parsed.error) });
		}
		const result = await fileWcaDispute(
			db,
			{ userId: user.id, wcaId: proof.wcaId, wcaUserId: proof.wcaUserId, form: parsed.data },
			ip(event)
		);
		if (!result.ok) {
			const error = {
				rate_limited: 'You can file up to 3 disputes a day. Try again tomorrow.',
				already_filed: 'You already filed a dispute for this WCA ID. A moderator will review it.',
				not_taken: 'This WCA ID is no longer claimed by another account. Try claiming it again.'
			}[result.error];
			if (result.error !== 'rate_limited')
				event.cookies.delete(DISPUTE_COOKIE, { path: COOKIE_PATH });
			return fail(result.error === 'rate_limited' ? 429 : 400, {
				action: 'dispute',
				values,
				error
			});
		}
		event.cookies.delete(DISPUTE_COOKIE, { path: COOKIE_PATH });
		return { action: 'dispute', filed: true };
	},

	dismissNotice: async (event) => {
		const { db, user } = await wcaMember(event.locals);
		await clearNotice(db, user.id);
		return { action: 'dismissNotice' };
	}
};
