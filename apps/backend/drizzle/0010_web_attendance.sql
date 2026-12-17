ALTER TABLE "attendance_movements" ADD COLUMN "actor_user_id" uuid;--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD COLUMN "accuracy_meters" varchar(50);--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD COLUMN "request_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD CONSTRAINT "attendance_movements_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;