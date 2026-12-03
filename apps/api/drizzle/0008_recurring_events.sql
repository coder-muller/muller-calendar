ALTER TABLE "events" ADD COLUMN "recurrence" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "recurrence_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "exdates" timestamp with time zone[] DEFAULT '{}'::timestamptz[] NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "original_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_series_id_events_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_organizationId_startsAt_series_idx" ON "events" USING btree ("organization_id","starts_at") WHERE "events"."recurrence" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "events_seriesId_originalStart_unique" ON "events" USING btree ("series_id","original_start");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_override_pair" CHECK (("events"."series_id" is null) = ("events"."original_start" is null));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_override_has_no_rule" CHECK ("events"."series_id" is null or "events"."recurrence" is null);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_timed_series_has_zone" CHECK ("events"."recurrence" is null or "events"."all_day" or "events"."time_zone" is not null);