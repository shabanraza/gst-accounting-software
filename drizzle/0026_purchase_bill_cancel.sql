DROP INDEX "purchase_bills_supplier_number_fy_idx";--> statement-breakpoint
ALTER TABLE "purchase_bills" ADD COLUMN "status" text DEFAULT 'posted' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_bills_supplier_number_fy_idx" ON "purchase_bills" USING btree ("company_id","supplier_id","supplier_bill_number","financial_year_start") WHERE "purchase_bills"."status" <> 'cancelled';