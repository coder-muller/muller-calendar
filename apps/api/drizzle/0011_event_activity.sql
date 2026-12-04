CREATE TABLE "event_activity" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"event_id" text NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"scope" text,
	"occurrence" timestamp with time zone,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_activity_action_known" CHECK ("event_activity"."action" in ('created', 'updated', 'deleted', 'restored')),
	CONSTRAINT "event_activity_scope_known" CHECK ("event_activity"."scope" is null or "event_activity"."scope" in ('this', 'following', 'all'))
);
--> statement-breakpoint
ALTER TABLE "event_activity" ADD CONSTRAINT "event_activity_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_activity" ADD CONSTRAINT "event_activity_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eventActivity_eventId_createdAt_idx" ON "event_activity" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "eventActivity_organizationId_idx" ON "event_activity" USING btree ("organization_id");