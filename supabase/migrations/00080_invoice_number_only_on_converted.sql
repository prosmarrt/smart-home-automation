/*
# An invoice number only ever lands on a converted invoice

## What this does
Replaces public.quotation_requires_invoice_number() with a version that keeps
the 00079 rule and adds one more: an invoice number may only appear on a row
that is Invoiced at the moment the number is written.

## Why
Migration 00076 backfilled numbers onto every quotation in status Invoiced,
Partially Paid or Fully Paid. That is how AG-20261211-2 (Eng. Ayman Hammady),
a Partially Paid deposit with no conversion, was given INV-2026-0030. A number
means the quotation was converted and handed to the client, so a number must
never be created on a row that is not Invoiced.

## Rules now enforced by the trigger
1. Unchanged from 00079: a quotation marked is_invoice cannot be saved as
   Invoiced, Partially Paid or Fully Paid without a number.
2. New: a number cannot be written onto a row whose status is not Invoiced.
   A bulk backfill or any stray update that tries it now fails instead of
   silently numbering a Partially Paid row.
   The check looks at the moment the number appears, so an existing numbered
   invoice can still have its status changed later (for example Invoiced to
   Partially Paid from the status menu) exactly as it could before.

## Safety
CREATE OR REPLACE only, no data change, no DROP. Safe to run more than once,
and running it after 00079 is what keeps a rebuilt database in step with the
live one. It was run on the live project (fnwmoexeuhghbjedboyz) on 2026-12-20.
*/

CREATE OR REPLACE FUNCTION public.quotation_requires_invoice_number()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $q$
begin
  -- An invoiced quotation must carry a number (unchanged from 00079).
  if coalesce(new.is_invoice,false)
     and new.status in ('Invoiced','Partially Paid','Fully Paid')
     and coalesce(new.invoice_number,'') = '' then
    raise exception 'An invoiced quotation needs an invoice number';
  end if;

  -- A number may only appear on a row that is Invoiced when it is written.
  if coalesce(new.invoice_number,'') <> ''
     and (tg_op = 'INSERT' or coalesce(old.invoice_number,'') = '')
     and new.status <> 'Invoiced' then
    raise exception 'An invoice number can only be given to a converted invoice';
  end if;

  return new;
end;
$q$;
