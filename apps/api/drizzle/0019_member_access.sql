CREATE TABLE "member_access" (
	"member_id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"permissions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"calendars_restricted" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_calendar_access" (
	"member_id" text NOT NULL,
	"calendar_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"level" text NOT NULL,
	CONSTRAINT "member_calendar_access_member_id_calendar_id_pk" PRIMARY KEY("member_id","calendar_id"),
	CONSTRAINT "member_calendar_access_level_known" CHECK ("member_calendar_access"."level" in ('write', 'read'))
);
--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "access_preset" text DEFAULT 'basic' NOT NULL;
--> statement-breakpoint
ALTER TABLE "member_access" ADD CONSTRAINT "member_access_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "member_access" ADD CONSTRAINT "member_access_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "member_calendar_access" ADD CONSTRAINT "member_calendar_access_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "member_calendar_access" ADD CONSTRAINT "member_calendar_access_calendar_id_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendars"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "member_calendar_access" ADD CONSTRAINT "member_calendar_access_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "memberAccess_organizationId_idx" ON "member_access" USING btree ("organization_id");
--> statement-breakpoint
CREATE INDEX "memberCalendarAccess_calendarId_idx" ON "member_calendar_access" USING btree ("calendar_id");
--> statement-breakpoint
CREATE INDEX "memberCalendarAccess_organizationId_idx" ON "member_calendar_access" USING btree ("organization_id");
--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_access_preset_known" CHECK ("invitations"."access_preset" in ('basic', 'full'));
--> statement-breakpoint
CREATE FUNCTION "mc_has_owner_role"(role_value text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
	SELECT 'owner' = ANY (ARRAY(SELECT btrim(part) FROM unnest(string_to_array(role_value, ',')) AS part))
$$;
--> statement-breakpoint
-- What the old roles gave one `members.role` value (comma-separated keys), the
-- way the app resolved it: permissions are the union of the roles' permissions
-- (unknown keys and the retired `ac` resource dropped); calendars are
-- unrestricted when any existing role is unrestricted or manages calendars,
-- otherwise restricted to the best level per calendar across the roles. A role
-- key that no longer exists grants nothing.
CREATE FUNCTION "mc_resolve_member_access"(org text, role_value text)
RETURNS TABLE (permissions jsonb, restricted boolean, levels jsonb)
LANGUAGE plpgsql AS $$
DECLARE
	catalog constant jsonb := '{"organization":["update"],"member":["update","delete"],"invitation":["create","cancel"],"calendar":["create","update","delete"],"event":["update","delete"],"audit":["read"]}'::jsonb;
	role_key text;
	role_row RECORD;
	parsed jsonb;
	resource text;
	stored jsonb;
	role_perms jsonb;
	allowed jsonb;
	merged jsonb := '{}'::jsonb;
	merged_actions jsonb;
	is_full boolean := false;
	grant_levels jsonb := '{}'::jsonb;
	grant_row RECORD;
	grant_level text;
	existing_level text;
BEGIN
	FOR role_key IN
		SELECT btrim(part) FROM unnest(string_to_array(role_value, ',')) AS part WHERE btrim(part) <> ''
	LOOP
		SELECT r."id", r."permission" INTO role_row
		FROM "organization_roles" r
		WHERE r."organization_id" = org AND r."role" = role_key;
		IF NOT FOUND THEN
			CONTINUE;
		END IF;

		-- `permission` is JSON stored as text: a malformed one grants nothing.
		BEGIN
			parsed := role_row."permission"::jsonb;
		EXCEPTION WHEN others THEN
			parsed := '{}'::jsonb;
		END;
		IF jsonb_typeof(parsed) <> 'object' THEN
			parsed := '{}'::jsonb;
		END IF;

		role_perms := '{}'::jsonb;
		FOR resource IN SELECT jsonb_object_keys(catalog) LOOP
			stored := parsed -> resource;
			IF stored IS NOT NULL AND jsonb_typeof(stored) = 'array' THEN
				SELECT COALESCE(jsonb_agg(a.action ORDER BY a.ord), '[]'::jsonb) INTO allowed
				FROM jsonb_array_elements_text(catalog -> resource) WITH ORDINALITY AS a(action, ord)
				WHERE stored ? a.action;
				IF jsonb_array_length(allowed) > 0 THEN
					role_perms := role_perms || jsonb_build_object(resource, allowed);
				END IF;
			END IF;
		END LOOP;

		FOR resource IN SELECT jsonb_object_keys(role_perms) LOOP
			SELECT COALESCE(jsonb_agg(a.action ORDER BY a.ord), '[]'::jsonb) INTO merged_actions
			FROM jsonb_array_elements_text(catalog -> resource) WITH ORDINALITY AS a(action, ord)
			WHERE COALESCE((merged -> resource) ? a.action, false)
				OR COALESCE((role_perms -> resource) ? a.action, false);
			merged := merged || jsonb_build_object(resource, merged_actions);
		END LOOP;

		IF jsonb_array_length(COALESCE(role_perms -> 'calendar', '[]'::jsonb)) > 0
			OR NOT EXISTS (
				SELECT 1 FROM "role_calendar_restrictions" x WHERE x."role_id" = role_row."id"
			)
		THEN
			is_full := true;
		ELSE
			-- The joins keep a stale row of another space (or of a calendar that
			-- is not shared) from granting anything; holidays are capped at read.
			FOR grant_row IN
				SELECT a."calendar_id", a."level", c."kind"
				FROM "role_calendar_access" a
				INNER JOIN "calendars" c ON c."id" = a."calendar_id"
				WHERE a."role_id" = role_row."id"
					AND a."organization_id" = org
					AND c."organization_id" = org
					AND c."visibility" = 'space'
					AND a."level" IN ('write', 'read')
			LOOP
				grant_level := CASE WHEN grant_row."kind" = 'holidays' THEN 'read' ELSE grant_row."level" END;
				existing_level := grant_levels ->> grant_row."calendar_id";
				IF existing_level IS NULL OR (existing_level = 'read' AND grant_level = 'write') THEN
					grant_levels := grant_levels || jsonb_build_object(grant_row."calendar_id", grant_level);
				END IF;
			END LOOP;
		END IF;
	END LOOP;

	RETURN QUERY SELECT
		merged,
		NOT is_full,
		CASE WHEN is_full THEN '{}'::jsonb ELSE grant_levels END;
END
$$;
--> statement-breakpoint
-- Every non-owner member keeps exactly what their roles gave them. Basic
-- access (nothing, every calendar) needs no row.
WITH "resolved" AS MATERIALIZED (
	SELECT m."id" AS member_id, m."organization_id", r."permissions", r."restricted", r."levels"
	FROM "members" m
	CROSS JOIN LATERAL "mc_resolve_member_access"(m."organization_id", m."role") r
	WHERE NOT "mc_has_owner_role"(m."role")
),
"inserted_access" AS (
	INSERT INTO "member_access" ("member_id", "organization_id", "permissions", "calendars_restricted")
	SELECT member_id, "organization_id", "permissions", "restricted"
	FROM "resolved"
	WHERE "permissions" <> '{}'::jsonb OR "restricted"
	RETURNING 1
)
INSERT INTO "member_calendar_access" ("member_id", "calendar_id", "organization_id", "level")
SELECT "resolved".member_id, e.key, "resolved"."organization_id", e.value #>> '{}'
FROM "resolved"
CROSS JOIN LATERAL jsonb_each("resolved"."levels") AS e
WHERE "resolved"."restricted";
--> statement-breakpoint
-- Pending invitations carry a preset: "full" only when their role gave every
-- permission and every calendar, otherwise "basic".
DO $$
DECLARE
	invitation_row RECORD;
	resolved RECORD;
BEGIN
	FOR invitation_row IN
		SELECT "id", "organization_id", "role" FROM "invitations" WHERE "status" = 'pending'
	LOOP
		SELECT * INTO resolved
		FROM "mc_resolve_member_access"(invitation_row."organization_id", COALESCE(invitation_row."role", ''));
		UPDATE "invitations"
		SET "access_preset" = CASE
				WHEN NOT "mc_has_owner_role"(COALESCE(invitation_row."role", ''))
					AND NOT resolved."restricted"
					AND resolved."permissions" @> '{"organization":["update"],"member":["update","delete"],"invitation":["create","cancel"],"calendar":["create","update","delete"],"event":["update","delete"],"audit":["read"]}'::jsonb
				THEN 'full'
				ELSE 'basic'
			END,
			"role" = 'member'
		WHERE "id" = invitation_row."id";
	END LOOP;
END $$;
--> statement-breakpoint
-- The owner stays the only fixed position; everyone else is plain "member".
UPDATE "members" SET "role" = 'owner' WHERE "mc_has_owner_role"("role") AND "role" <> 'owner';--> statement-breakpoint
UPDATE "members" SET "role" = 'member' WHERE NOT "mc_has_owner_role"("role") AND "role" <> 'member';
--> statement-breakpoint
DROP FUNCTION "mc_resolve_member_access"(text, text);--> statement-breakpoint
DROP FUNCTION "mc_has_owner_role"(text);
--> statement-breakpoint
ALTER TABLE "organization_roles" DISABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "role_calendar_access" DISABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "role_calendar_restrictions" DISABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP TABLE "organization_roles" CASCADE;
--> statement-breakpoint
DROP TABLE "role_calendar_access" CASCADE;
--> statement-breakpoint
DROP TABLE "role_calendar_restrictions" CASCADE;
