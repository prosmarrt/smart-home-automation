/**
 * Every date the app prints goes through here.
 *
 * A date the client reads has to be the date that was stored. Two things used to go wrong: a value
 * that was empty, partial or in another shape was handed straight to `new Date()`, and the result
 * was printed as if it were real. `new Date()` answers an unusable value with an Invalid Date, and a
 * year it read as a small number with a date around 1901/1902, which then went onto a document.
 *
 * Here an implausible date is refused instead: only 1970..2100 is printed, and a missing or
 * unreadable date prints as the caller's fallback ("-" on paper, "" in a field) rather than as an
 * invented year.
 */

const EARLIEST_PRINTED_YEAR = 1970;
const LATEST_PRINTED_YEAR = 2100;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[T ]/;

function plausible(date: Date): Date | null {
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  return year >= EARLIEST_PRINTED_YEAR && year <= LATEST_PRINTED_YEAR ? date : null;
}

/**
 * The calendar date a stored value stands for, or null when it is missing, unreadable or
 * implausible. A date-only string is read as a calendar date (never shifted by a timezone), a
 * date-time string by its own date part, and a number only as epoch milliseconds.
 */
export function parseCalendarDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return plausible(value);

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    return plausible(new Date(value));
  }

  const text = value.trim();
  if (!text) return null;

  const parts = ISO_DATE.exec(text) ?? ISO_DATETIME.exec(text);
  if (!parts) return null;

  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  // A day that rolled over (2026-02-31 becoming 3 March) was never a real date.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return plausible(date);
}

/** Whether this value is a date the app will print or store. */
export function isPrintableDate(value: string | number | Date | null | undefined): boolean {
  return parseCalendarDate(value) !== null;
}

export type DateStyle = 'short' | 'long' | 'numeric';

/**
 * The date as it is printed: "24 Dec 2026" (short, the PDFs), "December 24, 2026" (long, the
 * quotation screen) or "24/12/2026" (numeric, exports and receipts). A missing or implausible value
 * returns the fallback.
 */
export function formatDate(
  value: string | number | Date | null | undefined,
  style: DateStyle = 'short',
  fallback = '-',
): string {
  const date = parseCalendarDate(value);
  if (!date) return fallback;

  const options: Intl.DateTimeFormatOptions =
    style === 'long'
      ? { year: 'numeric', month: 'long', day: 'numeric' }
      : style === 'numeric'
        ? { year: 'numeric', month: 'numeric', day: 'numeric' }
        : { day: '2-digit', month: 'short', year: 'numeric' };

  return date.toLocaleDateString(style === 'long' ? 'en-US' : 'en-GB', { ...options, timeZone: 'UTC' });
}
