CREATE TABLE "role_calendar_access" (
	"role_id" text NOT NULL,
	"calendar_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"level" text NOT NULL,
	CONSTRAINT "role_calendar_access_role_id_calendar_id_pk" PRIMARY KEY("role_id","calendar_id"),
	CONSTRAINT "role_calendar_access_level_known" CHECK ("role_calendar_access"."level" in ('write', 'read'))
);
--> statement-breakpoint
CREATE TABLE "role_calendar_restrictions" (
	"role_id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "role_calendar_access" ADD CONSTRAINT "role_calendar_access_role_id_organization_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."organization_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_calendar_access" ADD CONSTRAINT "role_calendar_access_calendar_id_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendars"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_calendar_access" ADD CONSTRAINT "role_calendar_access_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_calendar_restrictions" ADD CONSTRAINT "role_calendar_restrictions_role_id_organization_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."organization_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_calendar_restrictions" ADD CONSTRAINT "role_calendar_restrictions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "roleCalendarAccess_calendarId_idx" ON "role_calendar_access" USING btree ("calendar_id");--> statement-breakpoint
CREATE INDEX "roleCalendarAccess_organizationId_idx" ON "role_calendar_access" USING btree ("organization_id");