CREATE TYPE "public"."attendance_intervention_action" AS ENUM('JUSTIFY', 'COMPLETE', 'CORRECT', 'INVALIDATE');--> statement-breakpoint
CREATE TYPE "public"."attendance_intervention_scope" AS ENUM('DAY', 'MOVEMENT');--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'ATTENDANCE_INTERVENED';--> statement-breakpoint
CREATE TABLE "attendance_effective_projections" (
	"employee_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"original_day_id" uuid,
	"latest_intervention_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"projection" jsonb NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "attendance_effective_projections_employee_id_work_date_pk" PRIMARY KEY("employee_id","work_date"),
	CONSTRAINT "attendance_effective_revision_positive" CHECK ("attendance_effective_projections"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "attendance_interventions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"attendance_day_id" uuid,
	"target_movement_id" uuid,
	"action" "attendance_intervention_action" NOT NULL,
	"scope" "attendance_intervention_scope" NOT NULL,
	"work_date" date NOT NULL,
	"reason" varchar(1000) NOT NULL,
	"operation_data" jsonb NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "attendance_interventions_reason_required" CHECK (nullif(trim("attendance_interventions"."reason"), '') is not null),
	CONSTRAINT "attendance_interventions_revision_positive" CHECK ("attendance_interventions"."revision" > 0),
	CONSTRAINT "attendance_interventions_target_consistency" CHECK (("attendance_interventions"."scope" = 'DAY' and "attendance_interventions"."target_movement_id" is null) or ("attendance_interventions"."scope" = 'MOVEMENT' and ("attendance_interventions"."action" = 'COMPLETE' or "attendance_interventions"."target_movement_id" is not null)))
);
--> statement-breakpoint
ALTER TABLE "attendance_effective_projections" ADD CONSTRAINT "attendance_effective_projections_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_effective_projections" ADD CONSTRAINT "attendance_effective_projections_original_day_id_attendance_days_id_fk" FOREIGN KEY ("original_day_id") REFERENCES "public"."attendance_days"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_effective_projections" ADD CONSTRAINT "attendance_effective_projections_latest_intervention_id_attendance_interventions_id_fk" FOREIGN KEY ("latest_intervention_id") REFERENCES "public"."attendance_interventions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_interventions" ADD CONSTRAINT "attendance_interventions_event_id_integrity_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."integrity_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_interventions" ADD CONSTRAINT "attendance_interventions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_interventions" ADD CONSTRAINT "attendance_interventions_attendance_day_id_attendance_days_id_fk" FOREIGN KEY ("attendance_day_id") REFERENCES "public"."attendance_days"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_interventions" ADD CONSTRAINT "attendance_interventions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_effective_original_day_unique" ON "attendance_effective_projections" USING btree ("original_day_id");--> statement-breakpoint
CREATE INDEX "attendance_effective_history_idx" ON "attendance_effective_projections" USING btree ("employee_id","work_date");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_interventions_event_unique" ON "attendance_interventions" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_interventions_revision_unique" ON "attendance_interventions" USING btree ("employee_id","work_date","revision");--> statement-breakpoint
CREATE INDEX "attendance_interventions_history_idx" ON "attendance_interventions" USING btree ("employee_id","work_date","revision");--> statement-breakpoint
CREATE INDEX "attendance_interventions_day_idx" ON "attendance_interventions" USING btree ("attendance_day_id");--> statement-breakpoint
CREATE TRIGGER attendance_interventions_no_update_or_delete BEFORE UPDATE OR DELETE ON attendance_interventions FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER attendance_interventions_no_truncate BEFORE TRUNCATE ON attendance_interventions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
GRANT USAGE ON TYPE attendance_intervention_action, attendance_intervention_scope TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT ON attendance_interventions TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON attendance_effective_projections TO checador_runtime;--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON attendance_interventions FROM checador_runtime;--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON attendance_effective_projections FROM checador_runtime;--> statement-breakpoint
GRANT USAGE ON TYPE attendance_intervention_action, attendance_intervention_scope TO checador_migrator;--> statement-breakpoint
GRANT ALL PRIVILEGES ON attendance_interventions, attendance_effective_projections TO checador_migrator;--> statement-breakpoint
ALTER TYPE attendance_intervention_action OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE attendance_intervention_scope OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE attendance_interventions OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE attendance_effective_projections OWNER TO checador_owner;
