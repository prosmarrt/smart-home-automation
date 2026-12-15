/*
# Technician labour cost per quotation

## 1. Plain English Explanation
Stores ProSmart's own technician labour cost for each quotation: how many days
the crew is on site and the daily rate of each technician. This is an internal
figure. It is never printed on a quotation, a client PDF or any client-facing
document, and nothing in this table is read by the quotation or PDF code.

Kept in the database (not in the browser) so the figures load on any device and
for any signed-in user of the app.

## 2. New Tables
### quotation_labour
- `quotation_id` (uuid, primary key, references quotations on delete cascade)
- `days` (numeric, not null, default 0): days on site for that job
- `technicians` (jsonb, not null, default []): [{ "name": "...", "rate": 700 }]
- `updated_at` (timestamptz, not null, default now())
- `updated_by` (uuid): the user who last saved the figures

## 3. Security Changes
- RLS enabled
- Any authenticated user can read and write these figures (they are shared
  company data, like the quotations themselves)
- Anon access is not granted
*/

CREATE TABLE IF NOT EXISTS public.quotation_labour (
  quotation_id UUID PRIMARY KEY REFERENCES public.quotations(id) ON DELETE CASCADE,
  days NUMERIC NOT NULL DEFAULT 0 CHECK (days >= 0),
  technicians JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID
);

COMMENT ON TABLE public.quotation_labour IS
  'Internal technician labour cost per quotation. Never shown on quotations, PDFs or client documents.';

ALTER TABLE public.quotation_labour ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read quotation labour" ON public.quotation_labour;
CREATE POLICY "Authenticated users can read quotation labour"
  ON public.quotation_labour FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert quotation labour" ON public.quotation_labour;
CREATE POLICY "Authenticated users can insert quotation labour"
  ON public.quotation_labour FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update quotation labour" ON public.quotation_labour;
CREATE POLICY "Authenticated users can update quotation labour"
  ON public.quotation_labour FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can delete quotation labour" ON public.quotation_labour;
CREATE POLICY "Authenticated users can delete quotation labour"
  ON public.quotation_labour FOR DELETE
  TO authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public.touch_quotation_labour_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS quotation_labour_updated_at ON public.quotation_labour;
CREATE TRIGGER quotation_labour_updated_at
  BEFORE UPDATE ON public.quotation_labour
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_quotation_labour_updated_at();
