CREATE TABLE "audit_snapshot" (
	"audit_id" text PRIMARY KEY NOT NULL,
	"before" jsonb,
	"after" jsonb
);
--> statement-breakpoint
ALTER TABLE "audit_snapshot" ADD CONSTRAINT "audit_snapshot_audit_id_audit_log_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audit_log"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- lz4 where the server has it; pglz (the default) otherwise.
DO $$ BEGIN
	ALTER TABLE "audit_snapshot" ALTER COLUMN "before" SET COMPRESSION lz4;
	ALTER TABLE "audit_snapshot" ALTER COLUMN "after" SET COMPRESSION lz4;
EXCEPTION WHEN feature_not_supported OR invalid_parameter_value THEN NULL;
END $$;
