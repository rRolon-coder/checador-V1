CREATE TYPE "public"."activity_action" AS ENUM('BOOTSTRAP_ADMIN_CREATED', 'LOGIN_SUCCEEDED', 'LOGIN_FAILED', 'PASSWORD_CHANGED', 'PASSWORD_RESET', 'USER_CREATED', 'USER_UPDATED', 'USER_DISABLED', 'USER_ENABLED', 'ROLES_CHANGED', 'SESSIONS_REVOKED');--> statement-breakpoint
CREATE TYPE "public"."rate_limit_scope" AS ENUM('ACCOUNT', 'IP');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('ADMIN', 'AUDITOR', 'EMPLOYEE');--> statement-breakpoint
CREATE TABLE "activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" "activity_action" NOT NULL,
	"target_ref" varchar(160),
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_rate_limits" (
	"scope" "rate_limit_scope" NOT NULL,
	"key_hash" varchar(64) NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"blocked_until" timestamp with time zone,
	CONSTRAINT "auth_rate_limits_scope_key_hash_pk" PRIMARY KEY("scope","key_hash"),
	CONSTRAINT "auth_rate_limits_attempts_nonnegative" CHECK ("auth_rate_limits"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" jsonb NOT NULL,
	"expire" timestamp (6) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid NOT NULL,
	"role" "user_role" NOT NULL,
	CONSTRAINT "user_roles_user_id_role_pk" PRIMARY KEY("user_id","role")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" varchar(64) NOT NULL,
	"display_name" varchar(120) NOT NULL,
	"password_hash" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_normalized" CHECK ("users"."username" = lower(trim("users"."username")))
);
--> statement-breakpoint
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_logs_actor_recorded_idx" ON "activity_logs" USING btree ("actor_id","recorded_at");--> statement-breakpoint
CREATE INDEX "activity_logs_target_recorded_idx" ON "activity_logs" USING btree ("target_ref","recorded_at");--> statement-breakpoint
CREATE INDEX "auth_rate_limits_blocked_idx" ON "auth_rate_limits" USING btree ("blocked_until");--> statement-breakpoint
CREATE INDEX "sessions_expire_idx" ON "sessions" USING btree ("expire");--> statement-breakpoint
CREATE INDEX "user_roles_role_idx" ON "user_roles" USING btree ("role","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_unique" ON "users" USING btree ("username");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" (("sess"->>'userId'));--> statement-breakpoint
CREATE FUNCTION enforce_user_role_exclusivity() RETURNS trigger AS $$
BEGIN
	PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 41001));

	IF EXISTS (
		SELECT 1
		FROM user_roles existing
		WHERE existing.user_id = NEW.user_id
			AND existing.role <> NEW.role
			AND (existing.role = 'AUDITOR' OR NEW.role = 'AUDITOR')
	) THEN
		RAISE EXCEPTION 'AUDITOR cannot be combined with other roles'
			USING ERRCODE = '23514';
	END IF;

	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER user_roles_exclusivity
BEFORE INSERT OR UPDATE ON user_roles
FOR EACH ROW EXECUTE FUNCTION enforce_user_role_exclusivity();--> statement-breakpoint
CREATE FUNCTION reject_activity_log_mutation() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'activity_logs is append-only'
		USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER activity_logs_no_update_or_delete
BEFORE UPDATE OR DELETE ON activity_logs
FOR EACH ROW EXECUTE FUNCTION reject_activity_log_mutation();--> statement-breakpoint
CREATE TRIGGER activity_logs_no_truncate
BEFORE TRUNCATE ON activity_logs
FOR EACH STATEMENT EXECUTE FUNCTION reject_activity_log_mutation();--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checador_runtime') THEN
		CREATE ROLE checador_runtime NOLOGIN;
	END IF;

	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checador_migrator') THEN
		CREATE ROLE checador_migrator NOLOGIN;
	END IF;
END;
$$;--> statement-breakpoint
GRANT checador_runtime, checador_migrator TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO checador_runtime;--> statement-breakpoint
GRANT USAGE ON TYPE user_role, activity_action, rate_limit_scope TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON users TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON user_roles TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions, auth_rate_limits TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT ON activity_logs TO checador_runtime;--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON activity_logs FROM checador_runtime;--> statement-breakpoint
GRANT USAGE, CREATE ON SCHEMA public TO checador_migrator;--> statement-breakpoint
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO checador_migrator;--> statement-breakpoint
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO checador_migrator;
