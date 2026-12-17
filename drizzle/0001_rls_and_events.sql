-- All queries go through the SvelteKit server. RLS on with no policies blocks the
-- Supabase anon/authenticated roles from reading anything directly.
DO $$
DECLARE t record;
BEGIN
	FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
		EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
	END LOOP;
END $$;
--> statement-breakpoint
INSERT INTO "events" ("id", "name", "has_inspection", "timed", "ranked", "sort_order") VALUES
	('333', '3x3x3 Cube', true, true, true, 1),
	('222', '2x2x2 Cube', true, true, true, 2),
	('444', '4x4x4 Cube', true, true, true, 3),
	('555', '5x5x5 Cube', true, true, true, 4),
	('666', '6x6x6 Cube', true, true, true, 5),
	('777', '7x7x7 Cube', true, true, true, 6),
	('333bf', '3x3x3 Blindfolded', false, true, true, 7),
	('333fm', '3x3x3 Fewest Moves', false, false, false, 8),
	('333oh', '3x3x3 One-Handed', true, true, true, 9),
	('clock', 'Clock', true, true, true, 10),
	('minx', 'Megaminx', true, true, true, 11),
	('pyram', 'Pyraminx', true, true, true, 12),
	('skewb', 'Skewb', true, true, true, 13),
	('sq1', 'Square-1', true, true, true, 14),
	('444bf', '4x4x4 Blindfolded', false, true, true, 15),
	('555bf', '5x5x5 Blindfolded', false, true, true, 16),
	('333mbf', '3x3x3 Multi-Blind', false, true, false, 17)
ON CONFLICT ("id") DO NOTHING;
