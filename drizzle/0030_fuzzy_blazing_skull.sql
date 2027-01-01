ALTER TABLE "purchase_grn_lines" ADD COLUMN "batch_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_grn_lines" ADD COLUMN "expiry_date" text DEFAULT '' NOT NULL;