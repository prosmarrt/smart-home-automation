/*
# Invoice numbering: unique, sequential, one way in, and backfilled

Run once in the SQL Editor of the project the app uses (fnwmoexeuhghbjedboyz).
Safe to run more than once. No DROP statements.

Covers every quotation that is or was invoiced: status Invoiced, Partially Paid
or Fully Paid.

What it does, in order:
 1. Copies the current invoice values of every quotation into a backup table.
 2. Reports any duplicate invoice numbers (should be none).
 3. Adds a unique index on invoice_number.
 4. Creates assign_invoice_number(uuid): the only place a number is produced.
    It is serialised per year, so two conversions cannot take the same number,
    and it refuses to run for anyone but the quotation's owner or an admin.
 5. Rewrites convert_to_invoice(uuid) to use it, with the same owner/admin
    check (it previously had none, and was callable with the public key).
 6. Shows the backfill plan: every invoiced / part-paid / fully paid quotation
    with no number, the date it reached that status, and the number it gets.
 7. Applies the backfill.
 8. Shows the invoiced sequence afterwards.
 9. Adds a guard so a quotation cannot be saved as Invoiced, Partially Paid or
    Fully Paid without a number.
*/

-- ── 1. Copy of the current values ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.quotation_invoice_backup_20261215 AS
SELECT id,
       project_code,
       client_name,
       status,
       is_invoice,
       invoice_number,
       created_at,
       NOW() AS backed_up_at
FROM public.quotations;

-- ── 2. Duplicate check ──────────────────────────────────────────────────────
-- Must return no rows. If it does return rows, stop and tell Instinct: the
-- unique index below will not be created until they are resolved.
SELECT invoice_number, COUNT(*) AS copies, STRING_AGG(project_code, ', ') AS projects
FROM public.quotations
WHERE invoice_number IS NOT NULL
GROUP BY invoice_number
HAVING COUNT(*) > 1;

-- ── 3. Unique index ─────────────────────────────────────────────────────────
DO $$
BEGIN
  BEGIN
    CREATE UNIQUE INDEX IF NOT EXISTS quotations_invoice_number_key
      ON public.quotations (invoice_number)
      WHERE invoice_number IS NOT NULL;
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'Duplicate invoice numbers exist, so the unique index was not created. Resolve the rows listed above first.';
  END;
END $$;

-- ── 4. The one place a number is produced ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.assign_invoice_number(p_quotation_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user     UUID := auth.uid();
  v_owner    UUID;
  v_existing TEXT;
  v_year     TEXT;
  v_sequence INTEGER;
  v_number   TEXT;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT user_id, invoice_number INTO v_owner, v_existing
  FROM public.quotations
  WHERE id = p_quotation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  IF v_owner IS DISTINCT FROM v_user
     AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_user AND p.role = 'admin')
  THEN
    RAISE EXCEPTION 'Not allowed to number this quotation';
  END IF;

  -- Already numbered: hand back the number it has.
  IF v_existing IS NOT NULL AND v_existing <> '' THEN
    RETURN v_existing;
  END IF;

  v_year := TO_CHAR(NOW(), 'YYYY');

  -- One numbering at a time per year, so two conversions cannot take the same number.
  PERFORM pg_advisory_xact_lock(hashtext('quotation_invoice_' || v_year));

  SELECT COALESCE(MAX(CAST(SUBSTRING(invoice_number FROM 'INV-' || v_year || '-(.*)') AS INTEGER)), 0) + 1
  INTO v_sequence
  FROM public.quotations
  WHERE invoice_number LIKE 'INV-' || v_year || '-%';

  v_number := 'INV-' || v_year || '-' || LPAD(v_sequence::TEXT, 4, '0');

  -- Numbering marks the quotation as invoiced; it never moves a part-paid or
  -- fully paid quotation back to Invoiced.
  UPDATE public.quotations
  SET invoice_number = v_number,
      is_invoice = TRUE,
      status = CASE WHEN status IN ('Partially Paid', 'Fully Paid') THEN status ELSE 'Invoiced' END,
      updated_at = NOW()
  WHERE id = p_quotation_id;

  RETURN v_number;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_invoice_number(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_invoice_number(UUID) TO authenticated;

-- ── 5. convert_to_invoice: same numbering, and no longer open to anonymous ──
CREATE OR REPLACE FUNCTION public.convert_to_invoice(p_quotation_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining NUMERIC;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT remaining_balance INTO v_remaining
  FROM public.quotations
  WHERE id = p_quotation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Cannot convert to invoice: remaining balance must be zero';
  END IF;

  RETURN public.assign_invoice_number(p_quotation_id);
END;
$$;

REVOKE ALL ON FUNCTION public.convert_to_invoice(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.convert_to_invoice(UUID) TO authenticated;

-- ── 6. Backfill plan ────────────────────────────────────────────────────────
-- Every invoiced, part-paid or fully paid quotation with no number, the date it
-- reached one of those statuses (first such move in the status audit, else the
-- approval date, else the created date), and the number it will get. Numbers
-- continue after the highest number already used in that year.
WITH candidates AS (
  SELECT q.id,
         q.project_code,
         COALESCE(q.client_name, '') AS client_name,
         COALESCE(
           (SELECT MIN(a.created_at)
              FROM public.quotation_status_audit a
             WHERE a.quotation_id = q.id
               AND a.to_status IN ('Invoiced', 'Partially Paid', 'Fully Paid')),
           q.approval_date,
           q.created_at
         ) AS invoiced_at
  FROM public.quotations q
  WHERE q.status IN ('Invoiced', 'Partially Paid', 'Fully Paid')
    AND (q.invoice_number IS NULL OR q.is_invoice = FALSE)
),
numbered AS (
  SELECT c.*,
         EXTRACT(YEAR FROM c.invoiced_at)::INT AS yr,
         ROW_NUMBER() OVER (
           PARTITION BY EXTRACT(YEAR FROM c.invoiced_at)
           ORDER BY c.invoiced_at, c.project_code
         ) AS rn
  FROM candidates c
),
with_max AS (
  SELECT n.*,
         COALESCE((
           SELECT MAX(CAST(SUBSTRING(q2.invoice_number FROM 'INV-' || n.yr || '-(.*)') AS INTEGER))
           FROM public.quotations q2
           WHERE q2.invoice_number LIKE 'INV-' || n.yr || '-%'
         ), 0) AS year_max
  FROM numbered n
)
SELECT project_code,
       client_name,
       invoiced_at,
       'INV-' || yr || '-' || LPAD((year_max + rn)::TEXT, 4, '0') AS new_invoice_number
FROM with_max
ORDER BY yr, rn;

-- ── 7. Apply the backfill ───────────────────────────────────────────────────
WITH candidates AS (
  SELECT q.id,
         q.project_code,
         COALESCE(
           (SELECT MIN(a.created_at)
              FROM public.quotation_status_audit a
             WHERE a.quotation_id = q.id
               AND a.to_status IN ('Invoiced', 'Partially Paid', 'Fully Paid')),
           q.approval_date,
           q.created_at
         ) AS invoiced_at
  FROM public.quotations q
  WHERE q.status IN ('Invoiced', 'Partially Paid', 'Fully Paid')
    AND (q.invoice_number IS NULL OR q.is_invoice = FALSE)
),
numbered AS (
  SELECT c.*,
         EXTRACT(YEAR FROM c.invoiced_at)::INT AS yr,
         ROW_NUMBER() OVER (
           PARTITION BY EXTRACT(YEAR FROM c.invoiced_at)
           ORDER BY c.invoiced_at, c.project_code
         ) AS rn
  FROM candidates c
),
with_max AS (
  SELECT n.*,
         COALESCE((
           SELECT MAX(CAST(SUBSTRING(q2.invoice_number FROM 'INV-' || n.yr || '-(.*)') AS INTEGER))
           FROM public.quotations q2
           WHERE q2.invoice_number LIKE 'INV-' || n.yr || '-%'
         ), 0) AS year_max
  FROM numbered n
),
planned AS (
  SELECT id,
         'INV-' || yr || '-' || LPAD((year_max + rn)::TEXT, 4, '0') AS new_invoice_number
  FROM with_max
)
UPDATE public.quotations q
SET invoice_number = p.new_invoice_number,
    is_invoice = TRUE,
    updated_at = NOW()
FROM planned p
WHERE q.id = p.id;

-- ── 8. The invoiced sequence afterwards ─────────────────────────────────────
SELECT invoice_number, project_code, client_name, status, created_at
FROM public.quotations
WHERE invoice_number IS NOT NULL
ORDER BY invoice_number;

-- ── 9. No invoiced quotation can be saved without a number ──────────────────
CREATE OR REPLACE FUNCTION public.quotation_requires_invoice_number()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('Invoiced', 'Partially Paid', 'Fully Paid')
     AND (NEW.invoice_number IS NULL OR NEW.invoice_number = '')
  THEN
    RAISE EXCEPTION 'An invoiced quotation needs an invoice number (call assign_invoice_number first)';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'quotations_require_invoice_number'
      AND tgrelid = 'public.quotations'::regclass
  ) THEN
    CREATE TRIGGER quotations_require_invoice_number
      BEFORE INSERT OR UPDATE ON public.quotations
      FOR EACH ROW
      EXECUTE FUNCTION public.quotation_requires_invoice_number();
  END IF;
END $$;
