CREATE TABLE "event_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"calendar_id" text,
	"created_by" text,
	"updated_by" text,
	"use_count" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_templates" ADD CONSTRAINT "event_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_templates" ADD CONSTRAINT "event_templates_calendar_id_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendars"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_templates" ADD CONSTRAINT "event_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_templates" ADD CONSTRAINT "event_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eventTemplates_organizationId_name_idx" ON "event_templates" USING btree ("organization_id",lower("name"));--> statement-breakpoint
CREATE INDEX "eventTemplates_calendarId_idx" ON "event_templates" USING btree ("calendar_id");--> statement-breakpoint
-- "Acesso total" keeps meaning every permission: whoever held all the previous
-- ones also gets the new "template" actions.
UPDATE "member_access"
SET "permissions" = "permissions" || '{"template":["create","update","delete"]}'::jsonb
WHERE "permissions" @> '{"organization":["update"],"member":["update","delete"],"invitation":["create","cancel"],"calendar":["create","update","delete"],"event":["update","delete"],"audit":["read"]}'::jsonb;
