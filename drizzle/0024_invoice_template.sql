-- Invoice layout (classic, modern, compact, thermal) a company prints with by default.
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "invoice_template" text DEFAULT 'classic' NOT NULL;
