CREATE TABLE "push_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"attendance_day_id" uuid,
	"notification_type" text NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"browser_hash" text NOT NULL,
	"endpoint_hash" text NOT NULL,
	"endpoint" text,
	"p256dh" text,
	"auth" text,
	"device_label" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_success_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revocation_reason" text,
	CONSTRAINT "push_subscriptions_endpoint_hash_unique" UNIQUE("endpoint_hash")
);
--> statement-breakpoint
ALTER TABLE "jobs" DROP CONSTRAINT "jobs_kind_supported";--> statement-breakpoint
ALTER TABLE "push_deliveries" ADD CONSTRAINT "push_deliveries_subscription_id_push_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."push_subscriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_deliveries" ADD CONSTRAINT "push_deliveries_attendance_day_id_attendance_days_id_fk" FOREIGN KEY ("attendance_day_id") REFERENCES "public"."attendance_days"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "push_once" ON "push_deliveries" USING btree ("subscription_id","attendance_day_id","notification_type");--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_kind_supported" CHECK ("jobs"."kind" in ('DAILY_CHECKPOINT', 'EMPLOYEE_REACTIVATION', 'ATTENDANCE_AUTO_CLOSE','PUSH_REMINDER','PUSH_DELIVERY'));
--> statement-breakpoint
ALTER TABLE push_deliveries ADD CONSTRAINT push_status_check CHECK (status IN ('PENDING','PROCESSING','ACCEPTED','RETRY','FAILED','EXPIRED','CANCELLED'));
--> statement-breakpoint
CREATE UNIQUE INDEX push_browser_active ON push_subscriptions(browser_hash) WHERE enabled;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE ON push_subscriptions,push_deliveries TO checador_runtime;
--> statement-breakpoint
GRANT ALL ON push_subscriptions,push_deliveries TO checador_migrator;
--> statement-breakpoint
ALTER TABLE push_subscriptions OWNER TO checador_owner;
--> statement-breakpoint
ALTER TABLE push_deliveries OWNER TO checador_owner;
--> statement-breakpoint
CREATE FUNCTION revoke_changed_push() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE uid uuid;
BEGIN
 IF TG_TABLE_NAME='employees' THEN uid:=OLD.user_id;
 ELSE uid:=NEW.id;
 END IF;
 UPDATE push_subscriptions SET enabled=false,revoked_at=now(),updated_at=now(),revocation_reason='ACCOUNT_CHANGED',endpoint=null,p256dh=null,auth=null WHERE enabled AND user_id=uid;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER push_user_changed AFTER UPDATE ON users FOR EACH ROW WHEN (NOT NEW.enabled OR NEW.must_change_password) EXECUTE FUNCTION revoke_changed_push();
--> statement-breakpoint
CREATE TRIGGER push_employee_changed AFTER UPDATE ON employees FOR EACH ROW WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id) EXECUTE FUNCTION revoke_changed_push();
