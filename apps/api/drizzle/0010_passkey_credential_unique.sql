DROP INDEX "passkeys_credentialID_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "passkeys_credentialID_idx" ON "passkeys" USING btree ("credential_id");