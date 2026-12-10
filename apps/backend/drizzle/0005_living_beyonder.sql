CREATE TYPE "public"."attendance_classification" AS ENUM('ON_TIME', 'LATE', 'EARLY', 'AFTER_SCHEDULE');--> statement-breakpoint
CREATE TYPE "public"."attendance_day_status" AS ENUM('OPEN', 'COMPLETED', 'INCOMPLETE');--> statement-breakpoint
CREATE TYPE "public"."attendance_movement_type" AS ENUM('CHECK_IN', 'TEMPORARY_EXIT', 'TEMPORARY_RETURN', 'CHECK_OUT');--> statement-breakpoint
CREATE TYPE "public"."attendance_operational_state" AS ENUM('OUTSIDE', 'WORKING', 'ON_PERMISSION');--> statement-breakpoint
CREATE TABLE "attendance_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"schedule_assignment_id" uuid NOT NULL,
	"schedule_assignment_hash" varchar(64) NOT NULL,
	"schedule_version_id" uuid NOT NULL,
	"schedule_version_hash" varchar(64) NOT NULL,
	"settings_version_id" uuid NOT NULL,
	"settings_version_hash" varchar(64) NOT NULL,
	"zone_id" uuid NOT NULL,
	"scheduled_start_at" timestamp (3) with time zone NOT NULL,
	"scheduled_end_at" timestamp (3) with time zone NOT NULL,
	"cutoff_at" timestamp (3) with time zone NOT NULL,
	"status" "attendance_day_status" DEFAULT 'OPEN' NOT NULL,
	"operational_state" "attendance_operational_state" DEFAULT 'OUTSIDE' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"opened_at" timestamp (3) with time zone NOT NULL,
	"closed_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_days_schedule_order" CHECK ("attendance_days"."scheduled_end_at" > "attendance_days"."scheduled_start_at"),
	CONSTRAINT "attendance_days_cutoff_order" CHECK ("attendance_days"."cutoff_at" >= "attendance_days"."scheduled_end_at"),
	CONSTRAINT "attendance_days_revision_nonnegative" CHECK ("attendance_days"."revision" >= 0),
	CONSTRAINT "attendance_days_hashes_format" CHECK ("attendance_days"."schedule_assignment_hash" ~ '^[0-9a-f]{64}$' and "attendance_days"."schedule_version_hash" ~ '^[0-9a-f]{64}$' and "attendance_days"."settings_version_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "attendance_days_closed_consistency" CHECK (("attendance_days"."status" = 'OPEN' and "attendance_days"."closed_at" is null) or ("attendance_days"."status" <> 'OPEN' and "attendance_days"."closed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "attendance_event_refs" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"attendance_day_id" uuid NOT NULL,
	"movement_id" uuid,
	"event_kind" varchar(40) NOT NULL,
	"effective_at" timestamp (3) with time zone NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "attendance_event_refs_kind" CHECK ("attendance_event_refs"."event_kind" in ('MOVEMENT', 'AUTO_CLOSE'))
);
--> statement-breakpoint
CREATE TABLE "attendance_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"attendance_day_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"movement_type" "attendance_movement_type" NOT NULL,
	"effective_at" timestamp (3) with time zone NOT NULL,
	"received_at" timestamp (3) with time zone NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"reason" varchar(500),
	"latitude" numeric(11, 8) NOT NULL,
	"longitude" numeric(12, 8) NOT NULL,
	"distance_meters" numeric(14, 3) NOT NULL,
	"zone_id" uuid NOT NULL,
	"zone_version_id" uuid NOT NULL,
	"zone_version_hash" varchar(64) NOT NULL,
	"zone_assignment_id" uuid NOT NULL,
	"zone_assignment_hash" varchar(64) NOT NULL,
	"employee_status_version_id" uuid NOT NULL,
	"employee_status_version_hash" varchar(64) NOT NULL,
	"classification" "attendance_classification",
	"source" "integrity_source" NOT NULL,
	"idempotency_key" varchar(180),
	CONSTRAINT "attendance_movements_coordinates" CHECK ("attendance_movements"."latitude" between -90 and 90 and "attendance_movements"."longitude" between -180 and 180 and "attendance_movements"."distance_meters" >= 0),
	CONSTRAINT "attendance_movements_hashes_format" CHECK ("attendance_movements"."zone_version_hash" ~ '^[0-9a-f]{64}$' and "attendance_movements"."zone_assignment_hash" ~ '^[0-9a-f]{64}$' and "attendance_movements"."employee_status_version_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "attendance_movements_reason" CHECK ("attendance_movements"."movement_type" <> 'TEMPORARY_EXIT' or nullif(trim("attendance_movements"."reason"), '') is not null)
);
--> statement-breakpoint
ALTER TABLE "jobs" DROP CONSTRAINT "jobs_kind_supported";--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_schedule_assignment_id_employee_schedule_assignments_id_fk" FOREIGN KEY ("schedule_assignment_id") REFERENCES "public"."employee_schedule_assignments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_schedule_version_id_schedule_versions_id_fk" FOREIGN KEY ("schedule_version_id") REFERENCES "public"."schedule_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_settings_version_id_settings_versions_id_fk" FOREIGN KEY ("settings_version_id") REFERENCES "public"."settings_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_event_refs" ADD CONSTRAINT "attendance_event_refs_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_event_refs" ADD CONSTRAINT "attendance_event_refs_attendance_day_id_attendance_days_id_fk" FOREIGN KEY ("attendance_day_id") REFERENCES "public"."attendance_days"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_event_refs" ADD CONSTRAINT "attendance_event_refs_movement_id_attendance_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."attendance_movements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD CONSTRAINT "attendance_movements_attendance_day_id_attendance_days_id_fk" FOREIGN KEY ("attendance_day_id") REFERENCES "public"."attendance_days"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD CONSTRAINT "attendance_movements_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD CONSTRAINT "attendance_movements_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD CONSTRAINT "attendance_movements_zone_version_id_zone_versions_id_fk" FOREIGN KEY ("zone_version_id") REFERENCES "public"."zone_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD CONSTRAINT "attendance_movements_zone_assignment_id_employee_zone_assignment_events_id_fk" FOREIGN KEY ("zone_assignment_id") REFERENCES "public"."employee_zone_assignment_events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_movements" ADD CONSTRAINT "attendance_movements_employee_status_version_id_employee_status_versions_id_fk" FOREIGN KEY ("employee_status_version_id") REFERENCES "public"."employee_status_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_days_employee_date_unique" ON "attendance_days" USING btree ("employee_id","work_date");--> statement-breakpoint
CREATE INDEX "attendance_days_employee_date_idx" ON "attendance_days" USING btree ("employee_id","work_date");--> statement-breakpoint
CREATE INDEX "attendance_days_open_cutoff_idx" ON "attendance_days" USING btree ("status","cutoff_at");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_event_refs_movement_unique" ON "attendance_event_refs" USING btree ("movement_id");--> statement-breakpoint
CREATE INDEX "attendance_event_refs_day_idx" ON "attendance_event_refs" USING btree ("attendance_day_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_movements_event_unique" ON "attendance_movements" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_movements_idempotency_unique" ON "attendance_movements" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "attendance_movements_day_effective_idx" ON "attendance_movements" USING btree ("attendance_day_id","effective_at","recorded_at");--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_kind_supported" CHECK ("jobs"."kind" in ('DAILY_CHECKPOINT', 'EMPLOYEE_REACTIVATION', 'ATTENDANCE_AUTO_CLOSE'));--> statement-breakpoint
CREATE TRIGGER attendance_movements_no_update_or_delete BEFORE UPDATE OR DELETE ON attendance_movements FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER attendance_movements_no_truncate BEFORE TRUNCATE ON attendance_movements FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER attendance_event_refs_no_update_or_delete BEFORE UPDATE OR DELETE ON attendance_event_refs FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER attendance_event_refs_no_truncate BEFORE TRUNCATE ON attendance_event_refs FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
GRANT USAGE ON TYPE attendance_classification, attendance_day_status, attendance_movement_type, attendance_operational_state TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON attendance_days TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT ON attendance_movements, attendance_event_refs TO checador_runtime;--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON attendance_days FROM checador_runtime;--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON attendance_movements, attendance_event_refs FROM checador_runtime;--> statement-breakpoint
GRANT USAGE ON TYPE attendance_classification, attendance_day_status, attendance_movement_type, attendance_operational_state TO checador_migrator;--> statement-breakpoint
GRANT ALL PRIVILEGES ON attendance_days, attendance_movements, attendance_event_refs TO checador_migrator;--> statement-breakpoint
ALTER TYPE attendance_classification OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE attendance_day_status OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE attendance_movement_type OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE attendance_operational_state OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE attendance_days OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE attendance_movements OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE attendance_event_refs OWNER TO checador_owner;
