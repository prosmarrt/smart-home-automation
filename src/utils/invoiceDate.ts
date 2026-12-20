import type { Payment, Quotation } from '@/types/types';
import { isConvertedInvoice } from '@/types/types';

/**
 * The date an invoice carries.
 *
 * The database stamps invoiced_at at conversion, from the payment that brought the balance to
 * zero. Invoices issued before that column existed have none, so fall back to their latest
 * payment date, then to the date the record was created. Either way the value never changes
 * once the invoice exists, so a reprint prints the same date as the first print.
 */
export function invoiceDateFor(q: Quotation, payments: Payment[]): string | null {
  if (!isConvertedInvoice(q)) return null;
  if (q.invoiced_at) return q.invoiced_at;
  const dates = payments.map((p) => p.payment_date).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : q.created_at;
}
