-- Data first, so the unique indexes below can be created on existing databases.
-- Duplicate memberships: keep the owner's row, else the oldest.
DELETE FROM "members" WHERE "id" IN (
	SELECT "id" FROM (
		SELECT "id", row_number() OVER (
			PARTITION BY "organization_id", "user_id"
			ORDER BY ("role" LIKE '%owner%') DESC, "created_at", "id"
		) AS "rn" FROM "members"
	) "ranked" WHERE "rn" > 1
);
--> statement-breakpoint
-- Duplicate open invitations: keep the newest, cancel the rest.
UPDATE "invitations" SET "status" = 'canceled' WHERE "id" IN (
	SELECT "id" FROM (
		SELECT "id", row_number() OVER (
			PARTITION BY "organization_id", lower("email")
			ORDER BY "created_at" DESC, "id"
		) AS "rn" FROM "invitations" WHERE "status" = 'pending'
	) "ranked" WHERE "rn" > 1
);
--> statement-breakpoint
-- organization:delete is no longer a grantable permission (deleting a space is
-- owner-only): drop it from stored roles.
UPDATE "organization_roles"
SET "permission" = jsonb_set("permission"::jsonb, '{organization}', ("permission"::jsonb -> 'organization') - 'delete')::text
WHERE jsonb_typeof("permission"::jsonb -> 'organization') = 'array'
	AND ("permission"::jsonb -> 'organization') ? 'delete';
--> statement-breakpoint
CREATE TABLE "send_events" (
	"id" text PRIMARY KEY NOT NULL,
	"bucket" text NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX "send_events_bucket_createdAt_idx" ON "send_events" USING btree ("bucket","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_pending_organizationId_email_uidx" ON "invitations" USING btree ("organization_id",lower("email")) WHERE "invitations"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "members_organizationId_userId_uidx" ON "members" USING btree ("organization_id","user_id");