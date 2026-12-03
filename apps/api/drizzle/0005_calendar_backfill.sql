-- Every existing space gets the shared calendar new spaces start with.
INSERT INTO "calendars" ("id", "organization_id", "name", "color", "visibility", "created_at", "updated_at")
SELECT gen_random_uuid()::text, o."id", 'Geral', 'blue', 'space', now(), now()
FROM "organizations" o
WHERE NOT EXISTS (
	SELECT 1 FROM "calendars" c
	WHERE c."organization_id" = o."id" AND c."visibility" = 'space'
);--> statement-breakpoint
-- Administrators keep holding the whole catalog: add the calendar and event actions.
UPDATE "organization_roles"
SET "permission" = (
	CASE WHEN jsonb_typeof("permission"::jsonb) = 'object'
		THEN "permission"::jsonb
		ELSE '{}'::jsonb
	END
	|| '{"calendar":["create","update","delete"],"event":["update","delete"]}'::jsonb
)::text,
"updated_at" = now()
WHERE "role" = 'admin';
