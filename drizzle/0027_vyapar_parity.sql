CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"account_number" text DEFAULT '' NOT NULL,
	"ifsc" text DEFAULT '' NOT NULL,
	"upi_id" text DEFAULT '' NOT NULL,
	"opening_balance" text DEFAULT '0.00' NOT NULL,
	"opening_date" text NOT NULL,
	"opening_ledger_entry_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cash_bank_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"entry_number" text NOT NULL,
	"kind" text NOT NULL,
	"entry_date" text NOT NULL,
	"from_account_id" uuid NOT NULL,
	"to_account_id" uuid NOT NULL,
	"loan_account_id" uuid,
	"amount" text NOT NULL,
	"interest_amount" text DEFAULT '0.00' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"narration" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'posted' NOT NULL,
	"ledger_entry_id" uuid NOT NULL,
	"cancel_ledger_entry_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_settings" (
	"company_id" uuid PRIMARY KEY NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loan_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"lender" text DEFAULT '' NOT NULL,
	"account_number" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"interest_rate" text DEFAULT '' NOT NULL,
	"term_months" integer,
	"opening_balance" text NOT NULL,
	"opening_date" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "expense_number" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "items" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "status" text DEFAULT 'posted' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "cancel_ledger_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "sale_rate_inclusive" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "wholesale_rate" text DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "wholesale_min_quantity" text DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "sale_discount_percent" text DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "location" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD COLUMN "account_group" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "is_walk_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "party_group" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "whatsapp_number" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "gst_type" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "cheque_status" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "cheque_cleared_date" text;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "cheque_account_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "cheque_ledger_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_bill_lines" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_bill_lines" ADD COLUMN "free_quantity" text DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "due_date" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD COLUMN "discount_percent" text DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD COLUMN "gst_rate" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_document_lines" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_documents" ADD COLUMN "due_date" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN "free_quantity" text DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "payments" jsonb;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "terms" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_ledger_account_id_ledger_accounts_id_fk" FOREIGN KEY ("ledger_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_opening_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("opening_ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_from_account_id_ledger_accounts_id_fk" FOREIGN KEY ("from_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_to_account_id_ledger_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_loan_account_id_loan_accounts_id_fk" FOREIGN KEY ("loan_account_id") REFERENCES "public"."loan_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_bank_entries" ADD CONSTRAINT "cash_bank_entries_cancel_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("cancel_ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_accounts" ADD CONSTRAINT "loan_accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_accounts" ADD CONSTRAINT "loan_accounts_ledger_account_id_ledger_accounts_id_fk" FOREIGN KEY ("ledger_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_accounts_company_ledger_idx" ON "bank_accounts" USING btree ("company_id","ledger_account_id");--> statement-breakpoint
CREATE INDEX "cash_bank_entries_company_date_idx" ON "cash_bank_entries" USING btree ("company_id","entry_date");--> statement-breakpoint
CREATE INDEX "cash_bank_entries_company_loan_idx" ON "cash_bank_entries" USING btree ("company_id","loan_account_id");--> statement-breakpoint
CREATE INDEX "loan_accounts_company_idx" ON "loan_accounts" USING btree ("company_id");--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_cancel_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("cancel_ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_cheque_account_id_ledger_accounts_id_fk" FOREIGN KEY ("cheque_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_cheque_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("cheque_ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;