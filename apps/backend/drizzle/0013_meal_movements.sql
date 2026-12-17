ALTER TYPE "public"."attendance_movement_type" ADD VALUE 'MEAL_START' BEFORE 'CHECK_OUT';--> statement-breakpoint
ALTER TYPE "public"."attendance_movement_type" ADD VALUE 'MEAL_END' BEFORE 'CHECK_OUT';--> statement-breakpoint
ALTER TYPE "public"."attendance_operational_state" ADD VALUE 'ON_MEAL';