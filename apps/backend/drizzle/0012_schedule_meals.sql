ALTER TABLE "schedule_version_days" ADD COLUMN "meal_start_time" time(0);--> statement-breakpoint
ALTER TABLE "schedule_version_days" ADD COLUMN "meal_end_time" time(0);--> statement-breakpoint
ALTER TABLE "settings_versions" ADD COLUMN "weekly_ordinary_limit_minutes" integer;--> statement-breakpoint
ALTER TABLE "settings_versions" ADD COLUMN "meal_return_tolerance_minutes" integer;
--> statement-breakpoint
ALTER TABLE schedule_version_days ADD CONSTRAINT valid_meal CHECK (
 (meal_start_time IS NULL AND meal_end_time IS NULL) OR
 (is_workday AND meal_start_time IS NOT NULL AND meal_end_time IS NOT NULL AND start_time < meal_start_time AND meal_start_time < meal_end_time AND meal_end_time < end_time));
--> statement-breakpoint
ALTER TABLE settings_versions ADD CONSTRAINT valid_week_limits CHECK (weekly_ordinary_limit_minutes BETWEEN 1 AND 10080 AND meal_return_tolerance_minutes BETWEEN 0 AND 1440);
