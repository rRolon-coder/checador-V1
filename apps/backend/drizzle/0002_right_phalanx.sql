DROP INDEX "signing_key_lifecycle_key_recorded_idx";--> statement-breakpoint
ALTER TABLE "signing_key_lifecycle_events" ADD COLUMN "sequence" bigserial NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "signing_key_lifecycle_sequence_unique" ON "signing_key_lifecycle_events" USING btree ("sequence");--> statement-breakpoint
CREATE INDEX "signing_key_lifecycle_key_recorded_idx" ON "signing_key_lifecycle_events" USING btree ("key_id","sequence");