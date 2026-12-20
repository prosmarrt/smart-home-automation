/*
# The invoice carries a date: the date the payment is in

## What this does
1. Adds quotations.invoiced_at (date): the date an invoice carries.
2. assign_invoice_number() now stamps it from the latest payment on the quotation
   (the payment that completed the balance), falling back to today when there is none.
   It also always writes status = 'Invoiced' when it numbers a row, because numbering
   is the conversion; before, it kept a Partially Paid status, which the 00080 guard
   now refuses (a number may only appear on a row that is Invoiced).
3. convert_to_invoice() writes the status-audit row that was missing, so every
   conversion is on the record with its date. That also lets the monthly financials
   place an invoice in the month it was actually invoiced.

## Why
The invoice had no date of its own. The PDF printed the date it was printed, so a
reprint of an old invoice carried today's date, and no record of when a quotation
became an invoice existed anywhere.

## Safety
Additive column, CREATE OR REPLACE only, no data change, no backfill. Existing
invoices keep a null invoiced_at until he decides how to fill them.
Safe to run more than once. Run on the live project on 2026-12-21.
*/

ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS invoiced_at DATE;

CREATE OR REPLACE FUNCTION public.assign_invoice_number(p_quotation_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user        UUID := auth.uid();
  v_owner       UUID;
  v_existing    TEXT;
  v_year        TEXT;
  v_sequence    INTEGER;
  v_number      TEXT;
  v_invoiced_on DATE;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT user_id, invoice_number INTO v_owner, v_existing
  FROM public.quotations WHERE id = p_quotation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  IF v_owner IS DISTINCT FROM v_user
     AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_user AND p.role = 'admin')
  THEN
    RAISE EXCEPTION 'Not allowed to number this quotation';
  END IF;

  -- Already numbered: hand back the number it has, and leave its date alone.
  IF v_existing IS NOT NULL AND v_existing <> '' THEN
    RETURN v_existing;
  END IF;

  v_year := TO_CHAR(NOW(), 'YYYY');

  PERFORM pg_advisory_xact_lock(hashtext('quotation_invoice_' || v_year));

  SELECT COALESCE(MAX(CAST(SUBSTRING(invoice_number FROM 'INV-' || v_year || '-(.*)') AS INTEGER)), 0) + 1
  INTO v_sequence
  FROM public.quotations
  WHERE invoice_number LIKE 'INV-' || v_year || '-%';

  v_number := 'INV-' || v_year || '-' || LPAD(v_sequence::TEXT, 4, '0');

  -- The invoice date is the date the payment is in: the latest payment on the quotation,
  -- which is the one that brought the balance to zero. No payment: today.
  SELECT COALESCE(MAX(p.payment_date), CURRENT_DATE) INTO v_invoiced_on
  FROM public.payments p WHERE p.quotation_id = p_quotation_id;

  -- Numbering is the conversion, so the row reads Invoiced whatever it was before.
  UPDATE public.quotations
  SET invoice_number = v_number,
      is_invoice = TRUE,
      status = 'Invoiced',
      invoiced_at = v_invoiced_on,
      updated_at = NOW()
  WHERE id = p_quotation_id;

  RETURN v_number;
END;
$$;

CREATE OR REPLACE FUNCTION public.convert_to_invoice(p_quotation_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining NUMERIC;
  v_status    TEXT;
  v_number    TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT remaining_balance, status INTO v_remaining, v_status
  FROM public.quotations WHERE id = p_quotation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Cannot convert to invoice: remaining balance must be zero';
  END IF;

  v_number := public.assign_invoice_number(p_quotation_id);

  -- The conversion is a status change like any other, and the audit trail is what the
  -- monthly financials read to place an invoice in a month.
  INSERT INTO public.quotation_status_audit (quotation_id, changed_by, from_status, to_status, notes)
  VALUES (p_quotation_id, auth.uid(), v_status, 'Invoiced', 'Converted to invoice ' || v_number);

  RETURN v_number;
END;
$$;
