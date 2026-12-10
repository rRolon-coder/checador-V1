CREATE TYPE "public"."integrity_actor_type" AS ENUM('SYSTEM', 'USER');--> statement-breakpoint
CREATE TYPE "public"."integrity_source" AS ENUM('SYSTEM', 'ADMIN', 'EMPLOYEE', 'WHATSAPP', 'JOB');--> statement-breakpoint
CREATE TYPE "public"."job_state" AS ENUM('PENDING', 'RUNNING', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."signing_key_lifecycle_action" AS ENUM('ACTIVATE', 'RETIRE', 'REVOKE');--> statement-breakpoint
CREATE TABLE "chain_head" (
	"installation_id" uuid PRIMARY KEY NOT NULL,
	"last_sequence" bigint DEFAULT 0 NOT NULL,
	"last_hash" varchar(64) NOT NULL,
	CONSTRAINT "chain_head_sequence_nonnegative" CHECK ("chain_head"."last_sequence" >= 0),
	CONSTRAINT "chain_head_hash_format" CHECK ("chain_head"."last_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "checkpoints" (
	"sequence" bigint PRIMARY KEY NOT NULL,
	"installation_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	"generated_at" timestamp (3) with time zone NOT NULL,
	"last_event_sequence" bigint NOT NULL,
	"last_event_hash" varchar(64) NOT NULL,
	"previous_checkpoint_hash" varchar(64) NOT NULL,
	"checkpoint_hash" varchar(64) NOT NULL,
	"key_id" varchar(80) NOT NULL,
	"signature" text NOT NULL,
	"canonical_payload" text NOT NULL,
	CONSTRAINT "checkpoints_sequence_positive" CHECK ("checkpoints"."sequence" > 0),
	CONSTRAINT "checkpoints_event_sequence_nonnegative" CHECK ("checkpoints"."last_event_sequence" >= 0),
	CONSTRAINT "checkpoints_last_event_hash_format" CHECK ("checkpoints"."last_event_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "checkpoints_previous_hash_format" CHECK ("checkpoints"."previous_checkpoint_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "checkpoints_hash_format" CHECK ("checkpoints"."checkpoint_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "checkpoints_signature_format" CHECK ("checkpoints"."signature" ~ '^[A-Za-z0-9+/]{86}==$')
);
--> statement-breakpoint
CREATE TABLE "installation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"timezone" varchar(100) NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "installation_singleton_true" CHECK ("installation"."singleton")
);
--> statement-breakpoint
CREATE TABLE "integrity_events" (
	"sequence" bigint PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"installation_id" uuid NOT NULL,
	"event_type" varchar(80) NOT NULL,
	"employee_id" uuid,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"effective_at" timestamp (3) with time zone,
	"actor_type" "integrity_actor_type" NOT NULL,
	"actor_user_id" uuid,
	"source" "integrity_source" NOT NULL,
	"key_id" varchar(80) NOT NULL,
	"previous_hash" varchar(64) NOT NULL,
	"event_hash" varchar(64) NOT NULL,
	"signature" text NOT NULL,
	"canonical_payload" text NOT NULL,
	CONSTRAINT "integrity_events_sequence_positive" CHECK ("integrity_events"."sequence" > 0),
	CONSTRAINT "integrity_events_event_type_format" CHECK ("integrity_events"."event_type" ~ '^[A-Z][A-Z0-9_]{0,79}$'),
	CONSTRAINT "integrity_events_actor_consistency" CHECK (("integrity_events"."actor_type" = 'SYSTEM' AND "integrity_events"."actor_user_id" IS NULL) OR ("integrity_events"."actor_type" = 'USER' AND "integrity_events"."actor_user_id" IS NOT NULL)),
	CONSTRAINT "integrity_events_previous_hash_format" CHECK ("integrity_events"."previous_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "integrity_events_event_hash_format" CHECK ("integrity_events"."event_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "integrity_events_signature_format" CHECK ("integrity_events"."signature" ~ '^[A-Za-z0-9+/]{86}==$')
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(80) NOT NULL,
	"logical_key" varchar(180) NOT NULL,
	"payload" jsonb NOT NULL,
	"run_at" timestamp (3) with time zone NOT NULL,
	"state" "job_state" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp (3) with time zone,
	"completed_at" timestamp (3) with time zone,
	"last_error" varchar(160),
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_kind_supported" CHECK ("jobs"."kind" = 'DAILY_CHECKPOINT'),
	CONSTRAINT "jobs_attempts_nonnegative" CHECK ("jobs"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "signing_key_lifecycle_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_id" varchar(80) NOT NULL,
	"action" "signing_key_lifecycle_action" NOT NULL,
	"recorded_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"reason" text,
	"actor_ref" varchar(160),
	CONSTRAINT "signing_key_lifecycle_revocation_reason" CHECK ("signing_key_lifecycle_events"."action" <> 'REVOKE' OR nullif(trim("signing_key_lifecycle_events"."reason"), '') IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "signing_keys" (
	"key_id" varchar(80) PRIMARY KEY NOT NULL,
	"public_key" text NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"valid_from" timestamp (3) with time zone NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signing_keys_key_id_format" CHECK ("signing_keys"."key_id" ~ '^ed25519:[0-9a-f]{64}$'),
	CONSTRAINT "signing_keys_fingerprint_format" CHECK ("signing_keys"."fingerprint" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "chain_head" ADD CONSTRAINT "chain_head_installation_id_installation_id_fk" FOREIGN KEY ("installation_id") REFERENCES "public"."installation"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_installation_id_installation_id_fk" FOREIGN KEY ("installation_id") REFERENCES "public"."installation"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_key_id_signing_keys_key_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."signing_keys"("key_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_events" ADD CONSTRAINT "integrity_events_installation_id_installation_id_fk" FOREIGN KEY ("installation_id") REFERENCES "public"."installation"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_events" ADD CONSTRAINT "integrity_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_events" ADD CONSTRAINT "integrity_events_key_id_signing_keys_key_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."signing_keys"("key_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_key_lifecycle_events" ADD CONSTRAINT "signing_key_lifecycle_events_key_id_signing_keys_key_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."signing_keys"("key_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "checkpoints_installation_date_unique" ON "checkpoints" USING btree ("installation_id","local_date");--> statement-breakpoint
CREATE UNIQUE INDEX "checkpoints_hash_unique" ON "checkpoints" USING btree ("checkpoint_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "installation_singleton_unique" ON "installation" USING btree ("singleton");--> statement-breakpoint
CREATE UNIQUE INDEX "integrity_events_event_id_unique" ON "integrity_events" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integrity_events_hash_unique" ON "integrity_events" USING btree ("event_hash");--> statement-breakpoint
CREATE INDEX "integrity_events_employee_effective_idx" ON "integrity_events" USING btree ("employee_id","effective_at");--> statement-breakpoint
CREATE INDEX "integrity_events_recorded_idx" ON "integrity_events" USING btree ("recorded_at");--> statement-breakpoint
CREATE INDEX "integrity_events_type_idx" ON "integrity_events" USING btree ("event_type");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_logical_key_unique" ON "jobs" USING btree ("logical_key");--> statement-breakpoint
CREATE INDEX "jobs_due_idx" ON "jobs" USING btree ("state","run_at");--> statement-breakpoint
CREATE INDEX "signing_key_lifecycle_key_recorded_idx" ON "signing_key_lifecycle_events" USING btree ("key_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "signing_keys_fingerprint_unique" ON "signing_keys" USING btree ("fingerprint");--> statement-breakpoint
CREATE FUNCTION reject_integrity_history_mutation() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'integrity history is append-only'
		USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER installation_no_update_or_delete
BEFORE UPDATE OR DELETE ON installation
FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER installation_no_truncate
BEFORE TRUNCATE ON installation
FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER signing_keys_no_update_or_delete
BEFORE UPDATE OR DELETE ON signing_keys
FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER signing_keys_no_truncate
BEFORE TRUNCATE ON signing_keys
FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER signing_key_lifecycle_no_update_or_delete
BEFORE UPDATE OR DELETE ON signing_key_lifecycle_events
FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER signing_key_lifecycle_no_truncate
BEFORE TRUNCATE ON signing_key_lifecycle_events
FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER integrity_events_no_update_or_delete
BEFORE UPDATE OR DELETE ON integrity_events
FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER integrity_events_no_truncate
BEFORE TRUNCATE ON integrity_events
FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER checkpoints_no_update_or_delete
BEFORE UPDATE OR DELETE ON checkpoints
FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER checkpoints_no_truncate
BEFORE TRUNCATE ON checkpoints
FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
GRANT USAGE ON TYPE integrity_actor_type, integrity_source, job_state TO checador_runtime;--> statement-breakpoint
GRANT SELECT ON installation, signing_keys, signing_key_lifecycle_events TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT ON integrity_events, checkpoints TO checador_runtime;--> statement-breakpoint
GRANT SELECT ON chain_head TO checador_runtime;--> statement-breakpoint
GRANT UPDATE (last_sequence, last_hash) ON chain_head TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON jobs TO checador_runtime;--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON installation, signing_keys,
	signing_key_lifecycle_events, integrity_events, checkpoints FROM checador_runtime;--> statement-breakpoint
GRANT USAGE ON TYPE signing_key_lifecycle_action, integrity_actor_type,
	integrity_source, job_state TO checador_migrator;--> statement-breakpoint
GRANT ALL PRIVILEGES ON installation, signing_keys, signing_key_lifecycle_events,
	chain_head, integrity_events, checkpoints, jobs TO checador_migrator;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checador_owner') THEN
		CREATE ROLE checador_owner NOLOGIN;
	END IF;
END;
$$;--> statement-breakpoint
GRANT checador_owner TO checador_migrator, CURRENT_USER;--> statement-breakpoint
REVOKE CREATE ON SCHEMA public FROM PUBLIC;--> statement-breakpoint
ALTER SCHEMA public OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE user_role OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE activity_action OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE rate_limit_scope OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE signing_key_lifecycle_action OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE integrity_actor_type OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE integrity_source OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE job_state OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE users OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE user_roles OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE sessions OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE activity_logs OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE auth_rate_limits OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE installation OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE signing_keys OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE signing_key_lifecycle_events OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE chain_head OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE integrity_events OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE checkpoints OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE jobs OWNER TO checador_owner;--> statement-breakpoint
ALTER FUNCTION enforce_user_role_exclusivity() OWNER TO checador_owner;--> statement-breakpoint
ALTER FUNCTION reject_activity_log_mutation() OWNER TO checador_owner;--> statement-breakpoint
ALTER FUNCTION reject_integrity_history_mutation() OWNER TO checador_owner;
