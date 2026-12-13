ALTER TABLE "memberships" ADD COLUMN "clerk_org_membership_id" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "clerk_org_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_clerk_org_membership_idx" ON "memberships" USING btree ("clerk_org_membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tenants_clerk_org_idx" ON "tenants" USING btree ("clerk_org_id");