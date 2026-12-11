ALTER TABLE "employee_phone_versions" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_schedule_assignments" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_status_versions" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_zone_assignment_events" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_versions" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "settings_versions" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_settings_versions" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "zone_versions" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "employee_schedule_effective_unique" ON "employee_schedule_assignments" USING btree ("employee_id","effective_from_date");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_status_effective_unique" ON "employee_status_versions" USING btree ("employee_id","effective_from");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_zone_effective_unique" ON "employee_zone_assignment_events" USING btree ("employee_id","zone_id","effective_from");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_version_effective_unique" ON "schedule_versions" USING btree ("schedule_id","effective_from_date");--> statement-breakpoint
CREATE UNIQUE INDEX "settings_version_effective_unique" ON "settings_versions" USING btree ("effective_from_date");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_settings_effective_unique" ON "whatsapp_settings_versions" USING btree ("effective_from");--> statement-breakpoint
CREATE UNIQUE INDEX "zone_version_effective_unique" ON "zone_versions" USING btree ("zone_id","effective_from");--> statement-breakpoint
CREATE TRIGGER employee_status_versions_no_update_or_delete BEFORE UPDATE OR DELETE ON employee_status_versions FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER employee_status_versions_no_truncate BEFORE TRUNCATE ON employee_status_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER employee_phone_versions_no_update_or_delete BEFORE UPDATE OR DELETE ON employee_phone_versions FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER employee_phone_versions_no_truncate BEFORE TRUNCATE ON employee_phone_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER schedule_versions_no_update_or_delete BEFORE UPDATE OR DELETE ON schedule_versions FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER schedule_versions_no_truncate BEFORE TRUNCATE ON schedule_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER schedule_version_days_no_update_or_delete BEFORE UPDATE OR DELETE ON schedule_version_days FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER schedule_version_days_no_truncate BEFORE TRUNCATE ON schedule_version_days FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER employee_schedule_assignments_no_update_or_delete BEFORE UPDATE OR DELETE ON employee_schedule_assignments FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER employee_schedule_assignments_no_truncate BEFORE TRUNCATE ON employee_schedule_assignments FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER zone_versions_no_update_or_delete BEFORE UPDATE OR DELETE ON zone_versions FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER zone_versions_no_truncate BEFORE TRUNCATE ON zone_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER employee_zone_assignments_no_update_or_delete BEFORE UPDATE OR DELETE ON employee_zone_assignment_events FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER employee_zone_assignments_no_truncate BEFORE TRUNCATE ON employee_zone_assignment_events FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER settings_versions_no_update_or_delete BEFORE UPDATE OR DELETE ON settings_versions FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER settings_versions_no_truncate BEFORE TRUNCATE ON settings_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER whatsapp_settings_versions_no_update_or_delete BEFORE UPDATE OR DELETE ON whatsapp_settings_versions FOR EACH ROW EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
CREATE TRIGGER whatsapp_settings_versions_no_truncate BEFORE TRUNCATE ON whatsapp_settings_versions FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();--> statement-breakpoint
GRANT USAGE ON TYPE employee_status, phone_binding_action, schedule_assignment_action, zone_assignment_action TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON employees TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON active_phone_bindings TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT ON schedules, zones, employee_status_versions, employee_phone_versions, schedule_versions, schedule_version_days, employee_schedule_assignments, zone_versions, employee_zone_assignment_events, settings_versions, whatsapp_settings_versions TO checador_runtime;--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON schedules, zones, employee_status_versions, employee_phone_versions, schedule_versions, schedule_version_days, employee_schedule_assignments, zone_versions, employee_zone_assignment_events, settings_versions, whatsapp_settings_versions FROM checador_runtime;--> statement-breakpoint
GRANT USAGE ON TYPE employee_status, phone_binding_action, schedule_assignment_action, zone_assignment_action TO checador_migrator;--> statement-breakpoint
GRANT ALL PRIVILEGES ON employees, active_phone_bindings, schedules, schedule_versions, schedule_version_days, employee_schedule_assignments, zones, zone_versions, employee_zone_assignment_events, employee_status_versions, employee_phone_versions, settings_versions, whatsapp_settings_versions TO checador_migrator;--> statement-breakpoint
ALTER TYPE employee_status OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE phone_binding_action OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE schedule_assignment_action OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE zone_assignment_action OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE employees OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE active_phone_bindings OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE employee_status_versions OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE employee_phone_versions OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE schedules OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE schedule_versions OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE schedule_version_days OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE employee_schedule_assignments OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE zones OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE zone_versions OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE employee_zone_assignment_events OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE settings_versions OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE whatsapp_settings_versions OWNER TO checador_owner;
