CREATE TABLE IF NOT EXISTS "item_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL REFERENCES "public"."companies"("id"),
	"item_id" uuid NOT NULL REFERENCES "public"."items"("id"),
	"imei1" text NOT NULL,
	"imei2" text DEFAULT '' NOT NULL,
	"godown_name" text,
	"purchase_bill_id" uuid,
	"sales_invoice_id" uuid,
	"status" text DEFAULT 'in_stock' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "item_units_company_imei1_idx" ON "item_units" USING btree ("company_id","imei1");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "item_units_company_imei2_idx" ON "item_units" USING btree ("company_id","imei2") WHERE "item_units"."imei2" <> '';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "item_units_company_item_idx" ON "item_units" USING btree ("company_id","item_id");--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "tracks_imei" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN IF NOT EXISTS "imeis" jsonb;--> statement-breakpoint
ALTER TABLE "purchase_bill_lines" ADD COLUMN IF NOT EXISTS "imeis" jsonb;
