/*
# The warranty starts the day after installation, fills only what is empty, and no invoice freezes without a date

## What this does
1. calculate_warranty_dates() starts the warranty the day after the installation
   (installation_date + 1 day) and ends it 18 months after that start. Before, it started the
   warranty on the installation date itself.
2. It fills a warranty date only when that date is empty. A start or end he typed is never
   replaced, so an override survives every later save.
3. A row with no installation date still clears both warranty dates.
4. convert_to_invoice() refuses to number a quotation that carries no installation date. The
   rule the app shows is now a database rule as well: no invoice is frozen without a real
   installation date.

## Why
On 23 Dec 2026 the quotation page refused to convert AG-20261211-2 with "set the installation
date first" while the date was visible on the screen. The date had been typed into the Overview
form and never saved, so the row had none; the app's Convert guard read the row. The app now
saves what the screen holds before it converts (that is the frontend half of this fix), and this
migration makes the database agree with the screen about the warranty: it derives the dates from
the installation date, it keeps a date he typed, and it refuses a conversion with no date even
if a future screen forgets to ask.

## What is left alone
Rows that already carry a warranty start keep it. Nothing is backfilled and no existing value is
recomputed: an invoice already issued keeps the dates it was issued with.

## Safety
CREATE OR REPLACE FUNCTION only, no data change. Safe to run more than once.
*/

CREATE OR REPLACE FUNCTION public.calculate_warranty_dates()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $q$
BEGIN
  IF NEW.installation_date IS NULL THEN
    NEW.warranty_start_date := NULL;
    NEW.warranty_end_date := NULL;
  ELSE
    IF NEW.warranty_start_date IS NULL THEN
      NEW.warranty_start_date := (NEW.installation_date + INTERVAL '1 day')::date;
    END IF;

    IF NEW.warranty_end_date IS NULL THEN
      NEW.warranty_end_date := (NEW.warranty_start_date + INTERVAL '18 months')::date;
    END IF;
  END IF;

  -- Auto-calculate remaining balance
  NEW.remaining_balance := NEW.total_amount - NEW.total_paid;

  RETURN NEW;
END;
$q$;

CREATE OR REPLACE FUNCTION public.convert_to_invoice(p_quotation_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining      NUMERIC;
  v_status         TEXT;
  v_installation   DATE;
  v_number         TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT remaining_balance, status, installation_date
  INTO v_remaining, v_status, v_installation
  FROM public.quotations WHERE id = p_quotation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  IF v_installation IS NULL THEN
    RAISE EXCEPTION 'Set the installation date before converting this quotation to an invoice';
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
