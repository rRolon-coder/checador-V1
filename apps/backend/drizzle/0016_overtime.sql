ALTER TYPE "public"."attendance_movement_type" ADD VALUE 'OVERTIME_START' BEFORE 'CHECK_OUT';--> statement-breakpoint
CREATE TABLE "employee_overtime_authorization_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"employee_id" uuid NOT NULL,
	"enabled" boolean NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" text NOT NULL,
	CONSTRAINT "employee_overtime_authorization_versions_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "attendance_overtime_periods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"attendance_day_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"start_movement_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"authorized_until" timestamp with time zone NOT NULL,
	"ordinary_cutoff" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"status" text NOT NULL,
	"authorized_minutes" integer NOT NULL,
	"recognized_minutes" integer,
	"permission_minutes" integer,
	"authorization_version_id" uuid NOT NULL,
	"settings_version_id" uuid NOT NULL,
	"rate_version_id" uuid NOT NULL,
	"closing_event_id" uuid,
	CONSTRAINT "attendance_overtime_periods_attendance_day_id_unique" UNIQUE("attendance_day_id"),
	CONSTRAINT "attendance_overtime_periods_start_movement_id_unique" UNIQUE("start_movement_id")
);
--> statement-breakpoint
CREATE TABLE "overtime_rate_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"effective_from_date" date NOT NULL,
	"cents" bigint NOT NULL,
	"nonce" text NOT NULL,
	"commitment" text NOT NULL,
	CONSTRAINT "overtime_rate_versions_event_id_unique" UNIQUE("event_id"),
	CONSTRAINT "overtime_rate_versions_effective_from_date_unique" UNIQUE("effective_from_date")
);
--> statement-breakpoint
ALTER TABLE "employee_overtime_authorization_versions" ADD CONSTRAINT "employee_overtime_authorization_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_overtime_authorization_versions" ADD CONSTRAINT "employee_overtime_authorization_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_overtime_authorization_versions" ADD CONSTRAINT "employee_overtime_authorization_versions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_overtime_periods" ADD CONSTRAINT "attendance_overtime_periods_attendance_day_id_attendance_days_id_fk" FOREIGN KEY ("attendance_day_id") REFERENCES "public"."attendance_days"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_overtime_periods" ADD CONSTRAINT "attendance_overtime_periods_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_overtime_periods" ADD CONSTRAINT "attendance_overtime_periods_start_movement_id_attendance_movements_id_fk" FOREIGN KEY ("start_movement_id") REFERENCES "public"."attendance_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_overtime_periods" ADD CONSTRAINT "attendance_overtime_periods_authorization_version_id_employee_overtime_authorization_versions_id_fk" FOREIGN KEY ("authorization_version_id") REFERENCES "public"."employee_overtime_authorization_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_overtime_periods" ADD CONSTRAINT "attendance_overtime_periods_settings_version_id_settings_versions_id_fk" FOREIGN KEY ("settings_version_id") REFERENCES "public"."settings_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_overtime_periods" ADD CONSTRAINT "attendance_overtime_periods_rate_version_id_overtime_rate_versions_id_fk" FOREIGN KEY ("rate_version_id") REFERENCES "public"."overtime_rate_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_overtime_periods" ADD CONSTRAINT "attendance_overtime_periods_closing_event_id_integrity_events_event_id_fk" FOREIGN KEY ("closing_event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overtime_rate_versions" ADD CONSTRAINT "overtime_rate_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overtime_rate_versions" ADD CONSTRAINT "overtime_rate_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE attendance_overtime_periods ADD CHECK(status IN ('ACTIVE','COMPLETED','AUTO_CLOSED') AND authorized_minutes BETWEEN 1 AND 240 AND authorized_until>started_at AND recognized_minutes BETWEEN 0 AND authorized_minutes);
--> statement-breakpoint
ALTER TABLE overtime_rate_versions ADD CHECK(cents>0);
--> statement-breakpoint
CREATE INDEX overtime_employee ON attendance_overtime_periods(employee_id,started_at);
--> statement-breakpoint
CREATE INDEX overtime_auth_employee ON employee_overtime_authorization_versions(employee_id,effective_from);
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE ON attendance_overtime_periods TO checador_runtime;
--> statement-breakpoint
GRANT ALL ON attendance_overtime_periods TO checador_migrator;
--> statement-breakpoint
ALTER TABLE attendance_overtime_periods OWNER TO checador_owner;
--> statement-breakpoint
GRANT SELECT,INSERT ON overtime_rate_versions TO checador_runtime;
--> statement-breakpoint
GRANT ALL ON overtime_rate_versions TO checador_migrator;
--> statement-breakpoint
CREATE TRIGGER protect_versions BEFORE UPDATE OR DELETE OR TRUNCATE ON overtime_rate_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();
--> statement-breakpoint
ALTER TABLE overtime_rate_versions OWNER TO checador_owner;
--> statement-breakpoint
GRANT SELECT,INSERT ON employee_overtime_authorization_versions TO checador_runtime;
--> statement-breakpoint
GRANT ALL ON employee_overtime_authorization_versions TO checador_migrator;
--> statement-breakpoint
CREATE TRIGGER protect_versions BEFORE UPDATE OR DELETE OR TRUNCATE ON employee_overtime_authorization_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();
--> statement-breakpoint
ALTER TABLE employee_overtime_authorization_versions OWNER TO checador_owner;
