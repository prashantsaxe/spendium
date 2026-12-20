CREATE TABLE "settlements" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "direction" text DEFAULT 'any' NOT NULL;--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "mode" text DEFAULT 'categorize' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "settlement_id" text;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "settlements_user_id_idx" ON "settlements" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_settlement_id_idx" ON "transactions" USING btree ("settlement_id");