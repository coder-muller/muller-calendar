ALTER TABLE "organizations" DROP CONSTRAINT "organizations_slug_unique";--> statement-breakpoint
CREATE INDEX "invitations_lower_email_idx" ON "invitations" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "invitations_inviterId_idx" ON "invitations" USING btree ("inviter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organizationRoles_organizationId_role_uidx" ON "organization_roles" USING btree ("organization_id","role");--> statement-breakpoint
CREATE INDEX "sessions_activeOrganizationId_idx" ON "sessions" USING btree ("active_organization_id");--> statement-breakpoint
CREATE INDEX "send_events_createdAt_idx" ON "send_events" USING btree ("created_at");