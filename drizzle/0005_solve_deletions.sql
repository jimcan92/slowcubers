CREATE TABLE "solve_deletions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "solve_deletions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"deleted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "solve_deletions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "solve_deletions" ADD CONSTRAINT "solve_deletions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "solve_deletions_user_client_uq" ON "solve_deletions" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "solve_deletions_user_deleted_idx" ON "solve_deletions" USING btree ("user_id","deleted_at","id");