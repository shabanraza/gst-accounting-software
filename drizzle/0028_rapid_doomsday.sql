CREATE TABLE "voucher_drafts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"company_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"party_name" text DEFAULT '' NOT NULL,
	"total_amount" text DEFAULT '0.00' NOT NULL,
	"form" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "signature_image" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "photo_key" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "wholesale_price" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_bill_lines" ADD COLUMN "unit_factor" text DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_bills" ADD COLUMN "tds_rate" text DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_bills" ADD COLUMN "tds_amount" text DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN "unit_factor" text DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "salesperson" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "tcs_rate" text DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "tcs_amount" text DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "voucher_drafts" ADD CONSTRAINT "voucher_drafts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voucher_drafts_company_kind_idx" ON "voucher_drafts" USING btree ("company_id","kind","updated_at");