/*
# The invoice-number guard fires only on real invoices

## What this does
Replaces public.quotation_requires_invoice_number() with the version that is
already running in the live project (fnwmoexeuhghbjedboyz). The guard now
checks is_invoice as well as status, so it only raises for a quotation that is
actually marked as an invoice.

## Why
Recording a payment on a quotation that is not marked as an invoice moved its
status to Partially Paid or Fully Paid. The old guard (00076) looked only at the
status, so that save failed with "An invoiced quotation needs an invoice
number" and the app showed "Failed to update payment". Deleting a payment had
the same problem, because it moves the status back.

Non-invoice quotations are now free to record and remove payments; a quotation
with is_invoice = true still cannot be saved as Invoiced, Partially Paid or
Fully Paid without a number.

## Safety
CREATE OR REPLACE only. The trigger from 00076 is left as it is. Safe to run
more than once, and running it after 00076 is what keeps a rebuilt database in
step with the live one.
*/

CREATE OR REPLACE FUNCTION public.quotation_requires_invoice_number()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $q$
begin if coalesce(new.is_invoice,false) and new.status in ('Invoiced','Partially Paid','Fully Paid') and (new.invoice_number is null or new.invoice_number = '') then raise exception 'An invoiced quotation needs an invoice number'; end if; return new; end;
$q$;
