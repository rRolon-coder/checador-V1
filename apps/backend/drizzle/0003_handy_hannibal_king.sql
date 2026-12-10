CREATE TYPE "public"."employee_status" AS ENUM('ACTIVE', 'SUSPENDED', 'INACTIVE');--> statement-breakpoint
CREATE TYPE "public"."phone_binding_action" AS ENUM('BIND', 'UNBIND');--> statement-breakpoint
CREATE TYPE "public"."schedule_assignment_action" AS ENUM('ASSIGN', 'UNASSIGN');--> statement-breakpoint
CREATE TYPE "public"."zone_assignment_action" AS ENUM('GRANT', 'REVOKE');--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'EMPLOYEE_CREATED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'EMPLOYEE_UPDATED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'EMPLOYEE_ACCOUNT_LINKED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'EMPLOYEE_STATUS_CHANGED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'EMPLOYEE_PHONE_CHANGED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'SCHEDULE_CHANGED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'SCHEDULE_ASSIGNED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'ZONE_CHANGED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'ZONE_ASSIGNED';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'SETTINGS_CHANGED';--> statement-breakpoint
CREATE TABLE "active_phone_bindings" (
	"employee_id" uuid PRIMARY KEY NOT NULL,
	"phone_e164" varchar(16) NOT NULL,
	"version_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_phone_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"phone_e164" varchar(16) NOT NULL,
	"action" "phone_binding_action" NOT NULL,
	"effective_from" timestamp (3) with time zone NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "employee_phone_e164_format" CHECK ("employee_phone_versions"."phone_e164" ~ '^\+[1-9][0-9]{7,14}$'),
	CONSTRAINT "employee_phone_hash_format" CHECK ("employee_phone_versions"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "employee_schedule_assignments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"schedule_id" uuid,
	"action" "schedule_assignment_action" NOT NULL,
	"effective_from_date" date NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "employee_schedule_action_target" CHECK (("employee_schedule_assignments"."action" = 'ASSIGN' and "employee_schedule_assignments"."schedule_id" is not null) or ("employee_schedule_assignments"."action" = 'UNASSIGN' and "employee_schedule_assignments"."schedule_id" is null)),
	CONSTRAINT "employee_schedule_hash_format" CHECK ("employee_schedule_assignments"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "employee_status_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"previous_status" "employee_status",
	"status" "employee_status" NOT NULL,
	"reason" text,
	"effective_from" timestamp (3) with time zone NOT NULL,
	"suspension_end_date" date,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "employee_status_hash_format" CHECK ("employee_status_versions"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "employee_status_reason_required" CHECK ("employee_status_versions"."status" <> 'SUSPENDED' OR nullif(trim("employee_status_versions"."reason"), '') is not null),
	CONSTRAINT "employee_status_end_only_suspended" CHECK ("employee_status_versions"."status" = 'SUSPENDED' OR "employee_status_versions"."suspension_end_date" is null)
);
--> statement-breakpoint
CREATE TABLE "employee_zone_assignment_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"zone_id" uuid NOT NULL,
	"action" "zone_assignment_action" NOT NULL,
	"effective_from" timestamp (3) with time zone NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "employee_zone_hash_format" CHECK ("employee_zone_assignment_events"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"employee_number" varchar(40) NOT NULL,
	"full_name" varchar(160) NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_number_not_blank" CHECK (nullif(trim("employees"."employee_number"), '') is not null),
	CONSTRAINT "employees_name_not_blank" CHECK (nullif(trim("employees"."full_name"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "schedule_version_days" (
	"version_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"is_workday" boolean NOT NULL,
	"start_time" time(0),
	"end_time" time(0),
	CONSTRAINT "schedule_version_days_version_id_weekday_pk" PRIMARY KEY("version_id","weekday"),
	CONSTRAINT "schedule_day_weekday_range" CHECK ("schedule_version_days"."weekday" between 1 and 7),
	CONSTRAINT "schedule_day_times" CHECK (("schedule_version_days"."is_workday" and "schedule_version_days"."start_time" is not null and "schedule_version_days"."end_time" is not null and "schedule_version_days"."end_time" > "schedule_version_days"."start_time") or (not "schedule_version_days"."is_workday" and "schedule_version_days"."start_time" is null and "schedule_version_days"."end_time" is null))
);
--> statement-breakpoint
CREATE TABLE "schedule_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"schedule_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"name" varchar(120) NOT NULL,
	"enabled" boolean NOT NULL,
	"effective_from_date" date NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "schedule_version_positive" CHECK ("schedule_versions"."version" > 0),
	CONSTRAINT "schedule_version_hash_format" CHECK ("schedule_versions"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"effective_from_date" date NOT NULL,
	"entry_late_minutes" integer NOT NULL,
	"exit_early_minutes" integer NOT NULL,
	"cutoff_grace_minutes" integer NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "settings_values_range" CHECK ("settings_versions"."entry_late_minutes" between 0 and 1440 and "settings_versions"."exit_early_minutes" between 0 and 1440 and "settings_versions"."cutoff_grace_minutes" between 0 and 1440),
	CONSTRAINT "settings_hash_format" CHECK ("settings_versions"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "whatsapp_settings_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"effective_from" timestamp (3) with time zone NOT NULL,
	"conversation_ttl_seconds" integer NOT NULL,
	"receive_tolerance_seconds" integer NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "whatsapp_settings_values_range" CHECK ("whatsapp_settings_versions"."conversation_ttl_seconds" between 60 and 2592000 and "whatsapp_settings_versions"."receive_tolerance_seconds" between 60 and 2592000),
	CONSTRAINT "whatsapp_settings_hash_format" CHECK ("whatsapp_settings_versions"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "zone_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"zone_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" varchar(500),
	"latitude" numeric(11, 8) NOT NULL,
	"longitude" numeric(12, 8) NOT NULL,
	"radius_meters" numeric(12, 3) NOT NULL,
	"enabled" boolean NOT NULL,
	"effective_from" timestamp (3) with time zone NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"actor_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"canonical_content" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "zone_version_positive" CHECK ("zone_versions"."version" > 0),
	CONSTRAINT "zone_latitude_range" CHECK ("zone_versions"."latitude" between -90 and 90),
	CONSTRAINT "zone_longitude_range" CHECK ("zone_versions"."longitude" between -180 and 180),
	CONSTRAINT "zone_radius_positive" CHECK ("zone_versions"."radius_meters" > 0),
	CONSTRAINT "zone_version_hash_format" CHECK ("zone_versions"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "jobs" DROP CONSTRAINT "jobs_kind_supported";--> statement-breakpoint
ALTER TABLE "active_phone_bindings" ADD CONSTRAINT "active_phone_bindings_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "active_phone_bindings" ADD CONSTRAINT "active_phone_bindings_version_id_employee_phone_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."employee_phone_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_phone_versions" ADD CONSTRAINT "employee_phone_versions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_phone_versions" ADD CONSTRAINT "employee_phone_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_phone_versions" ADD CONSTRAINT "employee_phone_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_schedule_assignments" ADD CONSTRAINT "employee_schedule_assignments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_schedule_assignments" ADD CONSTRAINT "employee_schedule_assignments_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_schedule_assignments" ADD CONSTRAINT "employee_schedule_assignments_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_schedule_assignments" ADD CONSTRAINT "employee_schedule_assignments_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_status_versions" ADD CONSTRAINT "employee_status_versions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_status_versions" ADD CONSTRAINT "employee_status_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_status_versions" ADD CONSTRAINT "employee_status_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_zone_assignment_events" ADD CONSTRAINT "employee_zone_assignment_events_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_zone_assignment_events" ADD CONSTRAINT "employee_zone_assignment_events_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_zone_assignment_events" ADD CONSTRAINT "employee_zone_assignment_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_zone_assignment_events" ADD CONSTRAINT "employee_zone_assignment_events_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_version_days" ADD CONSTRAINT "schedule_version_days_version_id_schedule_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."schedule_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_versions" ADD CONSTRAINT "schedule_versions_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_versions" ADD CONSTRAINT "schedule_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_versions" ADD CONSTRAINT "schedule_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings_versions" ADD CONSTRAINT "settings_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings_versions" ADD CONSTRAINT "settings_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_settings_versions" ADD CONSTRAINT "whatsapp_settings_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_settings_versions" ADD CONSTRAINT "whatsapp_settings_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_versions" ADD CONSTRAINT "zone_versions_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_versions" ADD CONSTRAINT "zone_versions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_versions" ADD CONSTRAINT "zone_versions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "active_phone_number_unique" ON "active_phone_bindings" USING btree ("phone_e164");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_phone_event_unique" ON "employee_phone_versions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "employee_phone_history_idx" ON "employee_phone_versions" USING btree ("employee_id","effective_from","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_schedule_event_unique" ON "employee_schedule_assignments" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "employee_schedule_effective_idx" ON "employee_schedule_assignments" USING btree ("employee_id","effective_from_date","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_status_event_unique" ON "employee_status_versions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "employee_status_effective_idx" ON "employee_status_versions" USING btree ("employee_id","effective_from","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_zone_event_unique" ON "employee_zone_assignment_events" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "employee_zone_effective_idx" ON "employee_zone_assignment_events" USING btree ("employee_id","zone_id","effective_from","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_user_unique" ON "employees" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_number_unique" ON "employees" USING btree ("employee_number");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_version_number_unique" ON "schedule_versions" USING btree ("schedule_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_version_event_unique" ON "schedule_versions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "schedule_version_effective_idx" ON "schedule_versions" USING btree ("schedule_id","effective_from_date","version");--> statement-breakpoint
CREATE UNIQUE INDEX "settings_version_number_unique" ON "settings_versions" USING btree ("version");--> statement-breakpoint
CREATE UNIQUE INDEX "settings_version_event_unique" ON "settings_versions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "settings_version_effective_idx" ON "settings_versions" USING btree ("effective_from_date","version");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_settings_version_number_unique" ON "whatsapp_settings_versions" USING btree ("version");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_settings_version_event_unique" ON "whatsapp_settings_versions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "whatsapp_settings_effective_idx" ON "whatsapp_settings_versions" USING btree ("effective_from","version");--> statement-breakpoint
CREATE UNIQUE INDEX "zone_version_number_unique" ON "zone_versions" USING btree ("zone_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "zone_version_event_unique" ON "zone_versions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "zone_version_effective_idx" ON "zone_versions" USING btree ("zone_id","effective_from","version");--> statement-breakpoint
ALTER TABLE "integrity_events" ADD CONSTRAINT "integrity_events_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_kind_supported" CHECK ("jobs"."kind" in ('DAILY_CHECKPOINT', 'EMPLOYEE_REACTIVATION'));