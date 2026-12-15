-- Technician labour cost per quotation (internal, never client-facing).
-- Safe to run more than once. No DROP statements.
-- Run in the SQL Editor of the project the app uses: fnwmoexeuhghbjedboyz
-- (the URL in .github/workflows/deploy.yml and in the live app bundle).

-- ── 1. Am I in the right project? ───────────────────────────────────────────
-- quotations_exists_here must come back true. If it is false, this is a
-- different Supabase project than the one the app runs on: do not continue.
SELECT current_database()                    AS database_name,
       to_regclass('public.quotations') IS NOT NULL AS quotations_exists_here;

-- ── 2. The labour table ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.quotation_labour (
  quotation_id UUID PRIMARY KEY,
  days NUMERIC NOT NULL DEFAULT 0 CHECK (days >= 0),
  technicians JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID
);

COMMENT ON TABLE public.quotation_labour IS
  'Internal technician labour cost per quotation. Never shown on quotations, PDFs or client documents.';

-- ── 3. Foreign key to quotations, only where quotations is present ──────────
DO $$
BEGIN
  IF to_regclass('public.quotations') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'quotation_labour_quotation_id_fkey'
     )
  THEN
    BEGIN
      ALTER TABLE public.quotation_labour
        ADD CONSTRAINT quotation_labour_quotation_id_fkey
        FOREIGN KEY (quotation_id) REFERENCES public.quotations(id) ON DELETE CASCADE;
    EXCEPTION WHEN others THEN
      RAISE NOTICE 'Foreign key skipped: %', SQLERRM;
    END;
  END IF;
END $$;

-- ── 4. Row level security: any signed-in user reads and writes ──────────────
ALTER TABLE public.quotation_labour ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'quotation_labour'
      AND policyname = 'Authenticated users can read quotation labour'
  ) THEN
    CREATE POLICY "Authenticated users can read quotation labour"
      ON public.quotation_labour FOR SELECT TO authenticated USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'quotation_labour'
      AND policyname = 'Authenticated users can insert quotation labour'
  ) THEN
    CREATE POLICY "Authenticated users can insert quotation labour"
      ON public.quotation_labour FOR INSERT TO authenticated WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'quotation_labour'
      AND policyname = 'Authenticated users can update quotation labour'
  ) THEN
    CREATE POLICY "Authenticated users can update quotation labour"
      ON public.quotation_labour FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'quotation_labour'
      AND policyname = 'Authenticated users can delete quotation labour'
  ) THEN
    CREATE POLICY "Authenticated users can delete quotation labour"
      ON public.quotation_labour FOR DELETE TO authenticated USING (true);
  END IF;
END $$;

-- ── 5. Keep updated_at current ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.touch_quotation_labour_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'quotation_labour_updated_at'
      AND tgrelid = 'public.quotation_labour'::regclass
  ) THEN
    CREATE TRIGGER quotation_labour_updated_at
      BEFORE UPDATE ON public.quotation_labour
      FOR EACH ROW
      EXECUTE FUNCTION public.touch_quotation_labour_updated_at();
  END IF;
END $$;

-- ── 6. Check ────────────────────────────────────────────────────────────────
-- Should return one row with the four policies and no error.
SELECT policyname FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'quotation_labour'
ORDER BY policyname;
