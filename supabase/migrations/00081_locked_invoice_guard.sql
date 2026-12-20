/*
# A locked invoice cannot be changed from the app, only by an admin

## What this does
Adds a BEFORE UPDATE trigger on public.quotations that refuses a change to an invoiced,
locked quotation (status Invoiced and is_editable = false) unless the caller is an admin.

## Why
The "Reopen invoice (admin)" button is hidden from non-admins in the app, but the action
behind it was a plain table update. RLS lets a row's owner update it, so any user could
have reopened their own invoice, or changed its items, fees, totals or number, through the
API or the browser console. The freeze was a UI promise, not a database one.

## What is guarded on a locked row
Items and rooms, installation / commissioning / visit fees, discount, VAT, the total, the
invoice number, the status, and the edit lock itself (so a non-admin cannot unlock a row and
then edit it). Only an admin can change any of them.

## What is left alone
total_paid, remaining_balance and updated_at, so recording or deleting a payment still works:
calculate_quotation_totals() writes those, and on an invoice it writes status = 'Invoiced'
as well, which is the value it already had, so the guard does not fire.

## Safety
CREATE OR REPLACE plus a guarded CREATE TRIGGER. No data change. Safe to run more than once.
Run on the live project (fnwmoexeuhghbjedboyz) on 2026-12-21.
*/

CREATE OR REPLACE FUNCTION public.quotation_locked_invoice_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $q$
begin
  if old.status = 'Invoiced'
     and old.is_editable = false
     and not public.is_admin(auth.uid())
  then
    if new.devices_data        is distinct from old.devices_data
    or new.rooms_data          is distinct from old.rooms_data
    or new.installation_price  is distinct from old.installation_price
    or new.commissioning_price is distinct from old.commissioning_price
    or new.visit_price         is distinct from old.visit_price
    or new.discount_type       is distinct from old.discount_type
    or new.discount_value      is distinct from old.discount_value
    or new.vat_percentage      is distinct from old.vat_percentage
    or new.total_amount        is distinct from old.total_amount
    or new.invoice_number      is distinct from old.invoice_number
    or new.status              is distinct from old.status
    or new.is_editable         is distinct from old.is_editable
    then
      raise exception 'This invoice is locked. Only an admin can reopen it or change what it says.';
    end if;
  end if;
  return new;
end;
$q$;

DROP TRIGGER IF EXISTS quotations_locked_invoice_guard ON public.quotations;

CREATE TRIGGER quotations_locked_invoice_guard
  BEFORE UPDATE ON public.quotations
  FOR EACH ROW
  EXECUTE FUNCTION public.quotation_locked_invoice_guard();
