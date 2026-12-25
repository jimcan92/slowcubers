import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	jsonb,
	check,
	date,
	index,
	integer,
	pgEnum,
	pgTable,
	primaryKey,
	smallint,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
	timestamp('updated_at', { withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date());
const ts = (name: string) => timestamp(name, { withTimezone: true });
const bigId = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity();

// ---------------------------------------------------------------- Better Auth core (1.7)

export const user = pgTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: boolean('email_verified').notNull().default(false),
	image: text('image'),
	createdAt: createdAt(),
	updatedAt: updatedAt()
});

export const session = pgTable(
	'session',
	{
		id: text('id').primaryKey(),
		expiresAt: ts('expires_at').notNull(),
		token: text('token').notNull().unique(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' })
	},
	(t) => [index('session_user_id_idx').on(t.userId)]
);

export const account = pgTable(
	'account',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: ts('access_token_expires_at'),
		refreshTokenExpiresAt: ts('refresh_token_expires_at'),
		scope: text('scope'),
		password: text('password'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('account_user_id_idx').on(t.userId),
		uniqueIndex('account_provider_account_uq').on(t.providerId, t.accountId)
	]
);

export const verification = pgTable(
	'verification',
	{
		id: text('id').primaryKey(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: ts('expires_at').notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [index('verification_identifier_idx').on(t.identifier)]
);

// ---------------------------------------------------------------- enums

export const ageBracket = pgEnum('age_bracket', ['13_17', '18_plus']);
export const role = pgEnum('role', ['member', 'mod', 'admin']);
export const profileStatus = pgEnum('profile_status', ['active', 'limited', 'banned', 'deleted']);
export const placeLevel = pgEnum('place_level', ['region', 'province', 'city']);
export const schoolStatus = pgEnum('school_status', ['pending', 'approved', 'rejected']);
export const penalty = pgEnum('penalty', ['none', 'plus2', 'dnf']);
export const solveSource = pgEnum('solve_source', ['timer', 'manual', 'offline']);
export const pbKind = pgEnum('pb_kind', ['single', 'ao5', 'ao12']);
export const pbStatus = pgEnum('pb_status', ['ok', 'pending_video', 'rejected']);
export const proofVerdict = pgEnum('proof_verdict', ['approved', 'rejected']);
export const wcaLinkStatus = pgEnum('wca_link_status', ['active', 'unlinked', 'revoked']);
export const listingStatus = pgEnum('listing_status', [
	'draft',
	'pending',
	'active',
	'sold',
	'expired',
	'hidden'
]);
export const listingCondition = pgEnum('listing_condition', [
	'new',
	'like_new',
	'good',
	'fair',
	'parts'
]);
export const reportTarget = pgEnum('report_target', [
	'solve',
	'pb',
	'profile',
	'listing',
	'rating',
	'wca_link'
]);
export const reportReason = pgEnum('report_reason', [
	'scam',
	'minor_safety',
	'cheating',
	'inappropriate',
	'spam',
	'other'
]);
export const reportStatus = pgEnum('report_status', ['open', 'actioned', 'dismissed']);
export const appealStatus = pgEnum('appeal_status', ['pending', 'upheld', 'overturned']);
export const consentKind = pgEnum('consent_kind', [
	'privacy',
	'kids_notice',
	'school_guardian',
	'store_rules'
]);
export const dataRequestKind = pgEnum('data_request_kind', ['export', 'delete', 'fb_delete']);
export const friendshipStatus = pgEnum('friendship_status', ['pending', 'accepted', 'declined']);
export const friendRequestsFrom = pgEnum('friend_requests_from', ['handle', 'link']);
export const wcaRecordScope = pgEnum('wca_record_scope', ['world', 'asia', 'ph']);
export const wcaResultType = pgEnum('wca_result_type', ['single', 'average']);
export const jobStatus = pgEnum('job_status', ['ok', 'failed', 'skipped']);
export const dataRequestStatus = pgEnum('data_request_status', ['received', 'in_progress', 'done']);

// ---------------------------------------------------------------- places, schools, events

export const places = pgTable(
	'places',
	{
		psgcCode: text('psgc_code').primaryKey(),
		name: text('name').notNull(),
		level: placeLevel('level').notNull(),
		parentCode: text('parent_code')
	},
	(t) => [index('places_parent_idx').on(t.parentCode), index('places_level_idx').on(t.level)]
);

export const schools = pgTable(
	'schools',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		psgcCode: text('psgc_code')
			.notNull()
			.references(() => places.psgcCode),
		status: schoolStatus('status').notNull().default('pending'),
		requestedBy: text('requested_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('schools_place_name_uq').on(t.psgcCode, sql`lower(${t.name})`)]
);

export const events = pgTable('events', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	hasInspection: boolean('has_inspection').notNull().default(true),
	timed: boolean('timed').notNull().default(true),
	ranked: boolean('ranked').notNull().default(true),
	sortOrder: smallint('sort_order').notNull().default(0)
});

// ---------------------------------------------------------------- profiles

export const profiles = pgTable(
	'profiles',
	{
		userId: text('user_id')
			.primaryKey()
			.references(() => user.id, { onDelete: 'cascade' }),
		handle: text('handle').notNull(),
		displayName: text('display_name').notNull(),
		ageBracket: ageBracket('age_bracket').notNull(),
		countryCode: text('country_code').notNull().default('PH'),
		psgcCode: text('psgc_code').references(() => places.psgcCode),
		schoolId: uuid('school_id').references(() => schools.id, { onDelete: 'set null' }),
		showSchool: boolean('show_school').notNull().default(false),
		hideWcaId: boolean('hide_wca_id').notNull().default(false),
		theme: text('theme').notNull().default('system'),
		role: role('role').notNull().default('member'),
		status: profileStatus('status').notNull().default('active'),
		limitedUntil: ts('limited_until'),
		deletedAt: ts('deleted_at'),
		/** What a restore puts back, so deleting does not end a ban. */
		statusBeforeDeletion: profileStatus('status_before_deletion'),
		purgeAfter: ts('purge_after'),
		/** One-off message shown on the next visit, e.g. `fb_removed`. */
		notice: text('notice'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		uniqueIndex('profiles_handle_uq').on(t.handle),
		index('profiles_psgc_idx').on(t.psgcCode),
		index('profiles_school_idx').on(t.schoolId),
		check('profiles_handle_format', sql`${t.handle} ~ '^[a-z0-9_]{3,20}$'`),
		check('profiles_country_code', sql`${t.countryCode} ~ '^[A-Z]{2}$'`)
	]
);

// ---------------------------------------------------------------- timer data

export const scramblePool = pgTable(
	'scramble_pool',
	{
		id: bigId(),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		scramble: text('scramble').notNull(),
		createdAt: createdAt(),
		issuedAt: ts('issued_at'),
		issuedTo: text('issued_to').references(() => user.id, { onDelete: 'set null' })
	},
	(t) => [index('scramble_pool_event_issued_idx').on(t.eventId, t.issuedAt)]
);

export const practiceSessions = pgTable(
	'practice_sessions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		name: text('name').notNull(),
		clientId: text('client_id'),
		createdAt: createdAt()
	},
	(t) => [
		index('practice_sessions_user_idx').on(t.userId, t.eventId),
		uniqueIndex('practice_sessions_user_client_uq').on(t.userId, t.clientId)
	]
);

export const solves = pgTable(
	'solves',
	{
		id: bigId(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		sessionId: uuid('session_id').references(() => practiceSessions.id, { onDelete: 'set null' }),
		timeMs: integer('time_ms').notNull(),
		penalty: penalty('penalty').notNull().default('none'),
		inspectionMs: integer('inspection_ms'),
		scramble: text('scramble').notNull(),
		scrambleToken: text('scramble_token'),
		source: solveSource('source').notNull().default('timer'),
		ranked: boolean('ranked').notNull().default(false),
		flagged: boolean('flagged').notNull().default(false),
		/** Private. '' = the member removed it; null = no device ever sent one. */
		comment: text('comment'),
		createdAt: createdAt(),
		syncedAt: ts('synced_at').notNull().defaultNow(),
		/** The last edit, for the other devices. Apart from `syncedAt`, which counts new solves. */
		changedAt: ts('changed_at'),
		clientId: text('client_id').notNull()
	},
	(t) => [
		uniqueIndex('solves_user_client_uq').on(t.userId, t.clientId),
		index('solves_user_event_created_idx').on(t.userId, t.eventId, t.createdAt),
		index('solves_event_ranked_time_idx').on(t.eventId, t.ranked, t.timeMs),
		// For /admin. Tiny, as solves are added in the order of this time and never change it.
		index('solves_synced_brin').using('brin', t.syncedAt),
		check('solves_time_nonneg', sql`${t.timeMs} >= 0`),
		check('solves_inspection_nonneg', sql`${t.inspectionMs} is null or ${t.inspectionMs} >= 0`)
	]
);

/** Tombstones: tell a member's other devices which solves were deleted. Gone again when a solve is re-sent. */
export const solveDeletions = pgTable(
	'solve_deletions',
	{
		id: bigId(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		clientId: text('client_id').notNull(),
		deletedAt: ts('deleted_at').notNull()
	},
	(t) => [
		uniqueIndex('solve_deletions_user_client_uq').on(t.userId, t.clientId),
		index('solve_deletions_user_deleted_idx').on(t.userId, t.deletedAt, t.id)
	]
).enableRLS();

export const personalBests = pgTable(
	'personal_bests',
	{
		id: bigId(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		kind: pbKind('kind').notNull(),
		valueMs: integer('value_ms').notNull(),
		solveIds: bigint('solve_ids', { mode: 'number' }).array().notNull(),
		achievedAt: ts('achieved_at').notNull(),
		status: pbStatus('status').notNull().default('ok'),
		createdAt: createdAt()
	},
	(t) => [
		index('personal_bests_user_event_idx').on(t.userId, t.eventId, t.kind, t.achievedAt),
		check('personal_bests_value_pos', sql`${t.valueMs} > 0`)
	]
);

/**
 * Best results per event as the member's own timer shows them (averages never cross sessions), so
 * Friends does not go through all solves. Rebuilt with the PBs in solves.ts.
 */
export const memberBests = pgTable(
	'member_bests',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		singleMs: integer('single_ms'),
		singleAt: ts('single_at'),
		ao5Ms: integer('ao5_ms'),
		ao5At: ts('ao5_at'),
		ao12Ms: integer('ao12_ms'),
		ao12At: ts('ao12_at'),
		updatedAt: updatedAt()
	},
	(t) => [primaryKey({ columns: [t.userId, t.eventId] })]
).enableRLS();

export const proofs = pgTable(
	'proofs',
	{
		id: bigId(),
		pbId: bigint('pb_id', { mode: 'number' })
			.notNull()
			.references(() => personalBests.id, { onDelete: 'cascade' }),
		videoUrl: text('video_url').notNull(),
		submittedAt: ts('submitted_at').notNull().defaultNow(),
		reviewedBy: text('reviewed_by').references(() => user.id, { onDelete: 'set null' }),
		reviewedAt: ts('reviewed_at'),
		verdict: proofVerdict('verdict'),
		note: text('note')
	},
	(t) => [index('proofs_pb_idx').on(t.pbId), index('proofs_pending_idx').on(t.verdict)]
);

// ---------------------------------------------------------------- friends

/**
 * One row per pair, the smaller id first. "C" collation: the order JavaScript uses, whatever the
 * database's own is. A declined row stays for a while, so the same sender cannot ask again
 * before.
 */
export const friendships = pgTable(
	'friendships',
	{
		userA: text('user_a')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		userB: text('user_b')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		requester: text('requester')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		status: friendshipStatus('status').notNull().default('pending'),
		requestedAt: ts('requested_at').notNull().defaultNow(),
		respondedAt: ts('responded_at')
	},
	(t) => [
		primaryKey({ columns: [t.userA, t.userB] }),
		index('friendships_user_b_idx').on(t.userB),
		index('friendships_requester_idx').on(t.requester),
		check('friendships_ordered', sql`${t.userA} collate "C" < ${t.userB} collate "C"`),
		check('friendships_requester_in_pair', sql`${t.requester} in (${t.userA}, ${t.userB})`)
	]
).enableRLS();

/**
 * What the sender sees under "Requests sent". Kept apart from `friendships` so a request that was
 * declined or never delivered (blocked, link only) looks the same as one still waiting.
 */
export const friendRequestsSent = pgTable(
	'friend_requests_sent',
	{
		senderId: text('sender_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		targetId: text('target_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ columns: [t.senderId, t.targetId] }),
		index('friend_requests_sent_target_idx').on(t.targetId)
	]
).enableRLS();

export const blocks = pgTable(
	'blocks',
	{
		blockerId: text('blocker_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		blockedId: text('blocked_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ columns: [t.blockerId, t.blockedId] }),
		index('blocks_blocked_idx').on(t.blockedId),
		check('blocks_not_self', sql`${t.blockerId} <> ${t.blockedId}`)
	]
).enableRLS();

/** Made on the first visit to /friends; without a row the defaults of friends.ts apply. */
export const friendSettings = pgTable(
	'friend_settings',
	{
		userId: text('user_id')
			.primaryKey()
			.references(() => user.id, { onDelete: 'cascade' }),
		shareBests: boolean('share_bests').notNull().default(false),
		shareActivity: boolean('share_activity').notNull().default(false),
		shareSolves: boolean('share_solves').notNull().default(false),
		/** 'handle': anyone who knows the handle; 'link': only with the friend link. */
		acceptRequests: friendRequestsFrom('accept_requests').notNull(),
		friendCode: text('friend_code').notNull(),
		/** When the member chose what to share; until then /friends asks after the first friend. */
		sharingChosenAt: ts('sharing_chosen_at'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [uniqueIndex('friend_settings_code_uq').on(t.friendCode)]
).enableRLS();

// ---------------------------------------------------------------- WCA

export const wcaLinks = pgTable(
	'wca_links',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		wcaId: text('wca_id').notNull(),
		wcaUserId: integer('wca_user_id').notNull(),
		status: wcaLinkStatus('status').notNull().default('active'),
		verifiedAt: ts('verified_at').notNull().defaultNow(),
		unlinkedAt: ts('unlinked_at'),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('wca_links_active_wca_id_uq')
			.on(t.wcaId)
			.where(sql`${t.status} = 'active'`),
		uniqueIndex('wca_links_active_user_uq')
			.on(t.userId)
			.where(sql`${t.status} = 'active'`),
		index('wca_links_wca_id_idx').on(t.wcaId),
		check('wca_links_wca_id_format', sql`${t.wcaId} ~ '^[0-9]{4}[A-Z]{4}[0-9]{2}$'`)
	]
);

export const wcaPersons = pgTable('wca_persons', {
	wcaId: text('wca_id').primaryKey(),
	name: text('name').notNull(),
	countryId: text('country_id').notNull(),
	/** From the export's countries file, e.g. `_Asia`. */
	continentId: text('continent_id'),
	exportDate: date('export_date').notNull(),
	missingSince: date('missing_since')
});

export const wcaRanks = pgTable(
	'wca_ranks',
	{
		wcaId: text('wca_id')
			.notNull()
			.references(() => wcaPersons.wcaId, { onDelete: 'cascade' }),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		bestSingle: integer('best_single'),
		bestAverage: integer('best_average'),
		countryRankSingle: integer('country_rank_single'),
		countryRankAverage: integer('country_rank_average'),
		worldRankSingle: integer('world_rank_single'),
		worldRankAverage: integer('world_rank_average'),
		exportDate: date('export_date').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.wcaId, t.eventId] }),
		index('wca_ranks_event_single_idx').on(t.eventId, t.countryRankSingle),
		index('wca_ranks_event_world_single_idx').on(t.eventId, t.worldRankSingle),
		index('wca_ranks_event_world_average_idx').on(t.eventId, t.worldRankAverage)
	]
);

/** Current records from the WCA records API: values only, the holders come from `wca_ranks`. */
export const wcaRecords = pgTable(
	'wca_records',
	{
		scope: wcaRecordScope('scope').notNull(),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		type: wcaResultType('type').notNull(),
		best: integer('best').notNull(),
		updatedAt: updatedAt()
	},
	(t) => [primaryKey({ columns: [t.scope, t.eventId, t.type] })]
).enableRLS();

/** Keyed by the exact result: a new record never shows the old record's video. */
export const wcaRecordVideos = pgTable(
	'wca_record_videos',
	{
		eventId: text('event_id')
			.notNull()
			.references(() => events.id),
		type: wcaResultType('type').notNull(),
		best: integer('best').notNull(),
		youtubeId: text('youtube_id').notNull(),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ columns: [t.eventId, t.type, t.best] }),
		check('wca_record_videos_youtube_id_format', sql`${t.youtubeId} ~ '^[A-Za-z0-9_-]{11}$'`)
	]
).enableRLS();

// ---------------------------------------------------------------- usage counts

/** How many devices did something on a day in Manila (`metric`: see counts.ts). Nothing about who. */
export const dailyCounts = pgTable(
	'daily_counts',
	{
		day: date('day').notNull(),
		metric: text('metric').notNull(),
		count: integer('count').notNull()
	},
	(t) => [primaryKey({ columns: [t.day, t.metric] })]
).enableRLS();

// ---------------------------------------------------------------- store

export const listings = pgTable(
	'listings',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		sellerId: text('seller_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		eventId: text('event_id').references(() => events.id),
		brand: text('brand'),
		model: text('model'),
		condition: listingCondition('condition').notNull(),
		description: text('description'),
		pricePhp: integer('price_php').notNull(),
		psgcCode: text('psgc_code').references(() => places.psgcCode),
		messengerUrl: text('messenger_url').notNull(),
		status: listingStatus('status').notNull().default('draft'),
		expiresAt: ts('expires_at'),
		publishedAt: ts('published_at'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('listings_status_created_idx').on(t.status, t.createdAt),
		index('listings_seller_idx').on(t.sellerId),
		check('listings_price_pos', sql`${t.pricePhp} > 0`)
	]
);

export const listingPhotos = pgTable(
	'listing_photos',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		listingId: uuid('listing_id')
			.notNull()
			.references(() => listings.id, { onDelete: 'cascade' }),
		path: text('path').notNull(),
		position: smallint('position').notNull(),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('listing_photos_listing_position_uq').on(t.listingId, t.position),
		check('listing_photos_position_range', sql`${t.position} between 0 and 3`)
	]
);

export const transactions = pgTable(
	'transactions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		listingId: uuid('listing_id')
			.notNull()
			.references(() => listings.id, { onDelete: 'cascade' }),
		buyerId: text('buyer_id').references(() => user.id, { onDelete: 'set null' }),
		sellerConfirmedAt: ts('seller_confirmed_at'),
		buyerConfirmedAt: ts('buyer_confirmed_at'),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('transactions_listing_buyer_uq').on(t.listingId, t.buyerId)]
);

export const sellerRatings = pgTable(
	'seller_ratings',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		transactionId: uuid('transaction_id')
			.notNull()
			.references(() => transactions.id, { onDelete: 'cascade' }),
		raterId: text('rater_id').references(() => user.id, { onDelete: 'set null' }),
		sellerId: text('seller_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		stars: smallint('stars').notNull(),
		comment: text('comment'),
		hidden: boolean('hidden').notNull().default(false),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('seller_ratings_transaction_uq').on(t.transactionId),
		index('seller_ratings_seller_idx').on(t.sellerId),
		check('seller_ratings_stars_range', sql`${t.stars} between 1 and 5`)
	]
);

// ---------------------------------------------------------------- moderation

export const reports = pgTable(
	'reports',
	{
		id: bigId(),
		targetType: reportTarget('target_type').notNull(),
		targetId: text('target_id').notNull(),
		reporterId: text('reporter_id').references(() => user.id, { onDelete: 'set null' }),
		reason: reportReason('reason').notNull(),
		note: text('note'),
		status: reportStatus('status').notNull().default('open'),
		handledBy: text('handled_by'),
		handledAt: ts('handled_at'),
		createdAt: createdAt()
	},
	(t) => [
		index('reports_status_created_idx').on(t.status, t.createdAt),
		index('reports_target_idx').on(t.targetType, t.targetId),
		uniqueIndex('reports_target_reporter_uq').on(t.targetType, t.targetId, t.reporterId)
	]
);

/** Kept after account purge (user ids only, no FK) as abuse records. */
export const modActions = pgTable(
	'mod_actions',
	{
		id: bigId(),
		modId: text('mod_id').notNull(),
		targetType: text('target_type').notNull(),
		targetId: text('target_id').notNull(),
		targetUserId: text('target_user_id'),
		action: text('action').notNull(),
		reason: text('reason').notNull(),
		expiresAt: ts('expires_at'),
		createdAt: createdAt()
	},
	(t) => [
		index('mod_actions_target_idx').on(t.targetType, t.targetId),
		index('mod_actions_target_user_idx').on(t.targetUserId)
	]
);

export const appeals = pgTable(
	'appeals',
	{
		id: bigId(),
		modActionId: bigint('mod_action_id', { mode: 'number' })
			.notNull()
			.references(() => modActions.id, { onDelete: 'cascade' }),
		userId: text('user_id').notNull(),
		message: text('message').notNull(),
		status: appealStatus('status').notNull().default('pending'),
		decidedBy: text('decided_by'),
		decidedAt: ts('decided_at'),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('appeals_mod_action_uq').on(t.modActionId),
		index('appeals_status_idx').on(t.status)
	]
);

// ---------------------------------------------------------------- privacy

export const consents = pgTable(
	'consents',
	{
		id: bigId(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		kind: consentKind('kind').notNull(),
		version: text('version').notNull(),
		acceptedAt: ts('accepted_at').notNull().defaultNow()
	},
	(t) => [uniqueIndex('consents_user_kind_version_uq').on(t.userId, t.kind, t.version)]
);

/** Outlives the user (deletion status page), so no FK on user_id. */
export const dataRequests = pgTable(
	'data_requests',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id'),
		fbUserId: text('fb_user_id'),
		kind: dataRequestKind('kind').notNull(),
		confirmationCode: text('confirmation_code').notNull(),
		status: dataRequestStatus('status').notNull().default('received'),
		createdAt: createdAt(),
		doneAt: ts('done_at')
	},
	(t) => [
		uniqueIndex('data_requests_code_uq').on(t.confirmationCode),
		index('data_requests_user_idx').on(t.userId),
		check('data_requests_subject', sql`${t.userId} is not null or ${t.fbUserId} is not null`)
	]
);

export const auditLog = pgTable(
	'audit_log',
	{
		id: bigId(),
		actorId: text('actor_id'),
		action: text('action').notNull(),
		target: text('target'),
		ipHash: text('ip_hash'),
		createdAt: createdAt()
	},
	(t) => [index('audit_log_created_idx').on(t.createdAt)]
);

// ---------------------------------------------------------------- jobs

/** One row per scheduled job run; the last 50 per job are kept. */
export const jobRuns = pgTable(
	'job_runs',
	{
		id: bigId(),
		name: text('name').notNull(),
		startedAt: ts('started_at').notNull(),
		finishedAt: ts('finished_at').notNull().defaultNow(),
		status: jobStatus('status').notNull(),
		detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({})
	},
	(t) => [index('job_runs_name_started_idx').on(t.name, t.startedAt)]
);

export type User = typeof user.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type SolveRow = typeof solves.$inferSelect;
