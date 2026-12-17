ALTER TABLE "employees" ADD COLUMN "hire_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "social_security_number" varchar(11);--> statement-breakpoint
CREATE UNIQUE INDEX "employees_nss_unique" ON "employees" USING btree ("social_security_number");--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_nss_format" CHECK ("employees"."social_security_number" ~ '^[0-9]{11}$');