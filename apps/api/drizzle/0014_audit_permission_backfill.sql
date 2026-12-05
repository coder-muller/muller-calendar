-- Administrators keep holding the whole catalog: add "Ver auditoria".
-- `permission` is JSON stored as text, so each row is parsed on its own and a
-- malformed one is skipped instead of failing the whole migration.
DO $$
DECLARE
	role_row RECORD;
	parsed jsonb;
BEGIN
	FOR role_row IN
		SELECT "id", "permission" FROM "organization_roles" WHERE "role" = 'admin'
	LOOP
		BEGIN
			parsed := role_row."permission"::jsonb;
		EXCEPTION WHEN others THEN
			CONTINUE;
		END;
		IF jsonb_typeof(parsed) = 'object' AND NOT (parsed ? 'audit') THEN
			UPDATE "organization_roles"
			SET "permission" = (parsed || '{"audit":["read"]}'::jsonb)::text,
				"updated_at" = now()
			WHERE "id" = role_row."id";
		END IF;
	END LOOP;
END $$;
