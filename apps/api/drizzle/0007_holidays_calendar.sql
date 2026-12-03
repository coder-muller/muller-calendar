ALTER TABLE "calendars" ADD COLUMN "kind" text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "holiday_categories" text[];--> statement-breakpoint
CREATE UNIQUE INDEX "calendars_organizationId_holidays_uidx" ON "calendars" USING btree ("organization_id") WHERE "calendars"."kind" = 'holidays';--> statement-breakpoint
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_kind_known" CHECK ("calendars"."kind" in ('standard', 'holidays'));--> statement-breakpoint
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_holiday_categories_match_kind" CHECK (("calendars"."kind" = 'holidays') = ("calendars"."holiday_categories" is not null));--> statement-breakpoint
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_holidays_are_shared" CHECK ("calendars"."kind" <> 'holidays' or "calendars"."visibility" = 'space');