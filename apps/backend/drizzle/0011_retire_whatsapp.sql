LOCK TABLE whatsapp_inbox, whatsapp_outbox, whatsapp_conversations, jobs IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT FROM whatsapp_inbox WHERE state <> 'COMPLETED')
 OR EXISTS (SELECT FROM whatsapp_outbox WHERE state IN ('PENDING','RUNNING'))
 OR EXISTS (SELECT FROM jobs WHERE kind LIKE 'WHATSAPP%')
 THEN RAISE EXCEPTION 'Revisar mensajes o tareas de WhatsApp antes del retiro'; END IF;
END $$;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON whatsapp_settings_versions FROM checador_runtime;
--> statement-breakpoint
DROP TABLE "whatsapp_conversations";--> statement-breakpoint
DROP TABLE "whatsapp_inbox";--> statement-breakpoint
DROP TABLE "whatsapp_outbox";--> statement-breakpoint
ALTER TABLE "jobs" DROP CONSTRAINT "jobs_kind_supported";--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_kind_supported" CHECK ("jobs"."kind" in ('DAILY_CHECKPOINT', 'EMPLOYEE_REACTIVATION', 'ATTENDANCE_AUTO_CLOSE'));--> statement-breakpoint
DROP TYPE "public"."whatsapp_conversation_state";--> statement-breakpoint
DROP TYPE "public"."whatsapp_outbox_type";--> statement-breakpoint
DROP TYPE "public"."whatsapp_task_state";