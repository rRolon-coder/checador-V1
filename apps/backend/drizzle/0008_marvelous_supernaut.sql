CREATE TABLE "audit_exports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"auditor_id" uuid NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"filters" jsonb NOT NULL,
	"scope" jsonb NOT NULL,
	"sequence_from" bigint,
	"sequence_to" bigint,
	"event_count" bigint,
	"package_hash" text,
	"status" text NOT NULL,
	CONSTRAINT "export_result" CHECK (("audit_exports"."status"='FAILED' and "audit_exports"."package_hash" is null) or
  ("audit_exports"."status"='GENERATED' and "audit_exports"."package_hash" is not null and "audit_exports"."package_hash" ~ '^[0-9a-f]{64}$' and "audit_exports"."event_count" is not null))
);
--> statement-breakpoint
ALTER TABLE "audit_exports" ADD CONSTRAINT "audit_exports_auditor_id_users_id_fk" FOREIGN KEY ("auditor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER exports_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_exports FOR EACH STATEMENT EXECUTE FUNCTION reject_integrity_history_mutation();
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_exports TO checador_runtime;
--> statement-breakpoint
ALTER TABLE audit_exports OWNER TO checador_owner;
