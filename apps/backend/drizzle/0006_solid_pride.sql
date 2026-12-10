CREATE TYPE "public"."whatsapp_conversation_state" AS ENUM('IDLE', 'AWAITING_ACTION', 'AWAITING_REASON', 'AWAITING_LOCATION');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_outbox_type" AS ENUM('TEXT', 'BUTTONS', 'LOCATION_REQUEST');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_task_state" AS ENUM('PENDING', 'RUNNING', 'COMPLETED', 'DEAD');--> statement-breakpoint
CREATE TABLE "whatsapp_conversations" (
	"phone_e164" varchar(16) PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"state" "whatsapp_conversation_state" DEFAULT 'IDLE' NOT NULL,
	"pending_movement" "attendance_movement_type",
	"pending_reason" varchar(500),
	"request_nonce" uuid,
	"request_message_id" varchar(180),
	"expires_at" timestamp (3) with time zone NOT NULL,
	"last_inbound_at" timestamp (3) with time zone NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_conversations_phone_format" CHECK ("whatsapp_conversations"."phone_e164" ~ '^\+[1-9][0-9]{7,14}$'),
	CONSTRAINT "whatsapp_conversations_version_nonnegative" CHECK ("whatsapp_conversations"."version" >= 0),
	CONSTRAINT "whatsapp_conversations_pending_consistency" CHECK (("whatsapp_conversations"."state" in ('IDLE','AWAITING_ACTION') and "whatsapp_conversations"."pending_movement" is null and "whatsapp_conversations"."pending_reason" is null) or ("whatsapp_conversations"."state" = 'AWAITING_REASON' and "whatsapp_conversations"."pending_movement" = 'TEMPORARY_EXIT' and "whatsapp_conversations"."pending_reason" is null) or ("whatsapp_conversations"."state" = 'AWAITING_LOCATION' and "whatsapp_conversations"."pending_movement" is not null))
);
--> statement-breakpoint
CREATE TABLE "whatsapp_inbox" (
	"message_id" varchar(180) PRIMARY KEY NOT NULL,
	"sender_phone" varchar(16) NOT NULL,
	"message_at" timestamp (3) with time zone NOT NULL,
	"received_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"message_type" varchar(32) NOT NULL,
	"normalized_payload" jsonb NOT NULL,
	"state" "whatsapp_task_state" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp (3) with time zone,
	"completed_at" timestamp (3) with time zone,
	"error_code" varchar(80),
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_inbox_phone_format" CHECK ("whatsapp_inbox"."sender_phone" ~ '^\+[1-9][0-9]{7,14}$'),
	CONSTRAINT "whatsapp_inbox_type_supported" CHECK ("whatsapp_inbox"."message_type" in ('TEXT','BUTTON','LOCATION','UNKNOWN')),
	CONSTRAINT "whatsapp_inbox_attempts_nonnegative" CHECK ("whatsapp_inbox"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "whatsapp_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dedup_key" varchar(220) NOT NULL,
	"recipient_phone" varchar(16) NOT NULL,
	"message_type" "whatsapp_outbox_type" NOT NULL,
	"payload" jsonb NOT NULL,
	"state" "whatsapp_task_state" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp (3) with time zone,
	"provider_message_id" varchar(180),
	"sent_at" timestamp (3) with time zone,
	"last_error_code" varchar(80),
	"delivery_status" varchar(32),
	"delivery_updated_at" timestamp (3) with time zone,
	"provider_error_code" varchar(80),
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_outbox_phone_format" CHECK ("whatsapp_outbox"."recipient_phone" ~ '^\+[1-9][0-9]{7,14}$'),
	CONSTRAINT "whatsapp_outbox_attempts_nonnegative" CHECK ("whatsapp_outbox"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "jobs" DROP CONSTRAINT "jobs_kind_supported";--> statement-breakpoint
ALTER TABLE "whatsapp_conversations" ADD CONSTRAINT "whatsapp_conversations_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "whatsapp_conversations_employee_idx" ON "whatsapp_conversations" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "whatsapp_conversations_expiry_idx" ON "whatsapp_conversations" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "whatsapp_inbox_due_idx" ON "whatsapp_inbox" USING btree ("state","next_attempt_at");--> statement-breakpoint
CREATE INDEX "whatsapp_inbox_sender_time_idx" ON "whatsapp_inbox" USING btree ("sender_phone","message_at");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_outbox_dedup_unique" ON "whatsapp_outbox" USING btree ("dedup_key");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_outbox_provider_message_unique" ON "whatsapp_outbox" USING btree ("provider_message_id");--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_due_idx" ON "whatsapp_outbox" USING btree ("state","next_attempt_at");--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_kind_supported" CHECK ("jobs"."kind" in ('DAILY_CHECKPOINT', 'EMPLOYEE_REACTIVATION', 'ATTENDANCE_AUTO_CLOSE', 'WHATSAPP_INBOX', 'WHATSAPP_OUTBOX'));--> statement-breakpoint
GRANT USAGE ON TYPE whatsapp_conversation_state, whatsapp_outbox_type, whatsapp_task_state TO checador_runtime;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON whatsapp_conversations, whatsapp_inbox, whatsapp_outbox TO checador_runtime;--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON whatsapp_conversations, whatsapp_inbox, whatsapp_outbox FROM checador_runtime;--> statement-breakpoint
GRANT USAGE ON TYPE whatsapp_conversation_state, whatsapp_outbox_type, whatsapp_task_state TO checador_migrator;--> statement-breakpoint
GRANT ALL PRIVILEGES ON whatsapp_conversations, whatsapp_inbox, whatsapp_outbox TO checador_migrator;--> statement-breakpoint
ALTER TYPE whatsapp_conversation_state OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE whatsapp_outbox_type OWNER TO checador_owner;--> statement-breakpoint
ALTER TYPE whatsapp_task_state OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE whatsapp_conversations OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE whatsapp_inbox OWNER TO checador_owner;--> statement-breakpoint
ALTER TABLE whatsapp_outbox OWNER TO checador_owner;
