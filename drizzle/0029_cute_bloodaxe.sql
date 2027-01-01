ALTER TABLE "items" ADD COLUMN "tracks_batch" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_bill_lines" ADD COLUMN "batch_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_bill_lines" ADD COLUMN "expiry_date" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN "batch_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN "expiry_date" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "batch_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "expiry_date" text DEFAULT '' NOT NULL;