import { fail } from '@sveltejs/kit';
import { encode } from 'uqr';
import type { z } from 'zod';
import { fieldErrors, formToObject } from '#lib/server/accounts/onboarding.ts';
import { clientIp } from '#lib/server/audit.ts';
import type { Db } from '#lib/server/db/index.ts';
import type { Profile } from '#lib/server/db/schema.ts';
import {
	acceptForm,
	acceptRequest,
	blockMember,
	cancelRequest,
	declineRequest,
	friendSettingsOf,
	friendsMember,
	handleForm,
	listBlocked,
	listFriends,
	listReceived,
	listSent,
	requestFriend,
	resetCode,
	sharingForm,
	unblockMember,
	unfriend,
	updateAccept,
	updateSharing,
	type Outcome
} from '#lib/server/friends.ts';
import { allowAction, allowRequest } from '#lib/server/friend-limits.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/** The QR code as one SVG path in a square of `size`, so the browser needs no QR code library. */
function qrCode(text: string) {
	const { data, size } = encode(text, { border: 4 });
	const path = data
		.flatMap((row, y) =>
			[...row.map(Number).join('').matchAll(/1+/g)].map(
				({ 0: run, index }) => `M${index} ${y}h${run.length}v1h-${run.length}z`
			)
		)
		.join('');
	return { size, path };
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const { db, me } = await friendsMember(locals, url);
	// Together: the database is remote, so each wait in a row delays the page.
	const [settings, received, friends, sent, blocked] = await Promise.all([
		friendSettingsOf(db, me),
		listReceived(db, me.userId),
		listFriends(db, me.userId),
		listSent(db, me.userId),
		listBlocked(db, me.userId)
	]);
	const link = `${url.origin}/friends/add/${settings.friendCode}`;
	return {
		handle: me.handle,
		received,
		friends,
		sent,
		blocked,
		link,
		qr: qrCode(link),
		sharing: {
			bests: settings.shareBests,
			activity: settings.shareActivity,
			solves: settings.shareSolves
		},
		accept: settings.acceptRequests,
		/** Asked once, when the first friend is there and nothing was chosen yet. */
		askSharing: friends.length > 0 && !settings.sharingChosenAt
	};
};

interface Ctx {
	ip: string | null;
}

/** An action for a member: checks who asks, how often, and the form, then answers in one shape. */
function action<S extends z.ZodType>(
	section: string,
	form: S,
	run: (db: Db, me: Profile, input: z.infer<S>, ctx: Ctx) => Promise<Outcome>,
	allow = allowAction
) {
	return async (event: RequestEvent) => {
		const { db, me } = await friendsMember(event.locals, event.url);
		const values = formToObject(await event.request.formData());
		const parsed = form.safeParse(values);
		if (!parsed.success) {
			const [error] = Object.values(fieldErrors(parsed.error));
			return fail(400, { section, error, handle: values.handle });
		}
		const tooMany = allow(me.userId);
		if (tooMany) return fail(429, { section, error: tooMany, handle: values.handle });
		const result = await run(db, me, parsed.data, {
			ip: clientIp(event.request, event.getClientAddress)
		});
		if (!result.ok) {
			return fail(result.status, { section, error: result.error, handle: values.handle });
		}
		return { section, message: result.message };
	};
}

export const actions: Actions = {
	request: action('add', handleForm, requestFriend, allowRequest),
	accept: action('received', handleForm, (db, me, v, ctx) => acceptRequest(db, me, v.handle, ctx)),
	decline: action('received', handleForm, (db, me, v) => declineRequest(db, me, v.handle)),
	cancel: action('sent', handleForm, (db, me, v) => cancelRequest(db, me, v.handle)),
	unfriend: action('friends', handleForm, (db, me, v, ctx) => unfriend(db, me, v.handle, ctx)),
	block: action('friends', handleForm, (db, me, v, ctx) => blockMember(db, me, v.handle, ctx)),
	blockHandle: action('blockHandle', handleForm, (db, me, v, ctx) =>
		blockMember(db, me, v.handle, ctx)
	),
	unblock: action('blocked', handleForm, (db, me, v, ctx) => unblockMember(db, me, v.handle, ctx)),
	sharing: action('sharing', sharingForm, async (db, me, v, ctx) => {
		await updateSharing(db, me, v, ctx);
		return { ok: true, message: 'Saved' };
	}),
	acceptFrom: action('acceptFrom', acceptForm, async (db, me, v, ctx) => {
		await updateAccept(db, me, v.accept, ctx);
		return { ok: true, message: 'Saved' };
	}),
	resetLink: action('link', sharingForm.partial(), async (db, me, _, ctx) => {
		await resetCode(db, me, ctx);
		return { ok: true, message: 'You have a new link. The old one stopped working.' };
	})
};
