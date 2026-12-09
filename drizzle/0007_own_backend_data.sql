CREATE TABLE "notebook_directory" (
	"notebook_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_directory" (
	"notebook_id" uuid NOT NULL,
	"email" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_directory_notebook_email_uq" UNIQUE("notebook_id","email")
);
--> statement-breakpoint
ALTER TABLE "backend_connections" ADD COLUMN "secrets" text;--> statement-breakpoint
ALTER TABLE "backend_connections" ADD COLUMN "data_status" text DEFAULT 'platform' NOT NULL;--> statement-breakpoint
ALTER TABLE "backend_connections" ADD COLUMN "data_error" text;--> statement-breakpoint
ALTER TABLE "backend_connections" ADD COLUMN "data_status_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notebook_directory" ADD CONSTRAINT "notebook_directory_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_directory" ADD CONSTRAINT "share_directory_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notebook_directory_owner_idx" ON "notebook_directory" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "share_directory_email_idx" ON "share_directory" USING btree ("email");--> statement-breakpoint
CREATE INDEX "share_directory_owner_idx" ON "share_directory" USING btree ("owner_id");