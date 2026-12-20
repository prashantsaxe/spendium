ALTER TABLE "statements" ADD COLUMN "file_hash" text;--> statement-breakpoint
CREATE UNIQUE INDEX "statements_user_id_file_hash_idx" ON "statements" USING btree ("user_id","file_hash") WHERE "file_hash" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "fingerprint" text;--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_user_id_fingerprint_idx" ON "transactions" USING btree ("user_id","fingerprint") WHERE "fingerprint" IS NOT NULL;
