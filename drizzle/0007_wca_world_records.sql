CREATE TYPE "public"."wca_record_scope" AS ENUM('world', 'asia', 'ph');--> statement-breakpoint
CREATE TYPE "public"."wca_result_type" AS ENUM('single', 'average');--> statement-breakpoint
CREATE TABLE "wca_record_videos" (
	"event_id" text NOT NULL,
	"type" "wca_result_type" NOT NULL,
	"best" integer NOT NULL,
	"youtube_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wca_record_videos_event_id_type_best_pk" PRIMARY KEY("event_id","type","best"),
	CONSTRAINT "wca_record_videos_youtube_id_format" CHECK ("wca_record_videos"."youtube_id" ~ '^[A-Za-z0-9_-]{11}$')
);
--> statement-breakpoint
ALTER TABLE "wca_record_videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "wca_records" (
	"scope" "wca_record_scope" NOT NULL,
	"event_id" text NOT NULL,
	"type" "wca_result_type" NOT NULL,
	"best" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wca_records_scope_event_id_type_pk" PRIMARY KEY("scope","event_id","type")
);
--> statement-breakpoint
ALTER TABLE "wca_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "wca_persons" ADD COLUMN "continent_id" text;--> statement-breakpoint
ALTER TABLE "wca_ranks" ADD COLUMN "world_rank_single" integer;--> statement-breakpoint
ALTER TABLE "wca_ranks" ADD COLUMN "world_rank_average" integer;--> statement-breakpoint
ALTER TABLE "wca_record_videos" ADD CONSTRAINT "wca_record_videos_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wca_records" ADD CONSTRAINT "wca_records_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wca_ranks_event_world_single_idx" ON "wca_ranks" USING btree ("event_id","world_rank_single");--> statement-breakpoint
CREATE INDEX "wca_ranks_event_world_average_idx" ON "wca_ranks" USING btree ("event_id","world_rank_average");