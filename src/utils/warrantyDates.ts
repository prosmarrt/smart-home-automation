/**
 * Warranty dates on a quotation.
 *
 * The warranty runs for 18 months from the day after the installation: the installation is
 * finished the day it is recorded, and the client's cover starts the next morning. The two dates
 * are stored on the quotation (warranty_start_date, warranty_end_date) rather than only computed
 * for display, so the invoice that gets frozen carries the dates the client was promised and he
 * can override either one by hand.
 */

export const WARRANTY_MONTHS = 18;

/** What the Convert guard says when there is no installation date to start the warranty from. */
export const INSTALLATION_DATE_REQUIRED =
  'Set the installation date first (Overview tab, Installation & Warranty). The 18-month warranty starts the day after it, and once the invoice is frozen the date cannot be edited.';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function utc(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** A real yyyy-mm-dd date, not the empty string an untouched date input reports. */
export function isIsoDate(value: string | null | undefined): value is string {
  return typeof value === 'string' && ISO_DATE.test(value.trim());
}

/** The date `days` later, as yyyy-mm-dd. */
export function addDays(date: string, days: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/**
 * The date `months` later, as yyyy-mm-dd. The day is clamped to the month's length the way the
 * database clamps it (31 Jan + 1 month is 28 Feb, not 3 Mar), so the app and the trigger agree.
 */
export function addMonths(date: string, months: number): string {
  const d = utc(date);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + months;
  const target = new Date(Date.UTC(year, month, 1));
  const day = Math.min(d.getUTCDate(), daysInMonth(target.getUTCFullYear(), target.getUTCMonth()));
  return iso(new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), day)));
}

/** The warranty an installation date implies: it starts the next day and runs 18 months. */
export function warrantyFromInstallation(
  installationDate: string | null | undefined,
): { start: string; end: string } | null {
  if (!isIsoDate(installationDate)) return null;
  const start = addDays(installationDate.trim(), 1);
  return { start, end: addMonths(start, WARRANTY_MONTHS) };
}

/**
 * The installation date a conversion should use: what he has just typed into the form, or what the
 * saved row already carries. This is the value the Convert guard has to judge, because a date he
 * has typed is a date he has set, whether or not it has been saved yet.
 */
export function installationDateFor(
  stored: string | null | undefined,
  typed: string | null | undefined,
): string | null {
  if (isIsoDate(typed)) return typed.trim();
  if (isIsoDate(stored)) return stored.trim();
  return null;
}

/** Whether the form holds anything the row does not, so a save has something to write. */
export function warrantyNeedsSave(
  quotation: { warranty_start_date: string | null; warranty_end_date: string | null },
  form: { warranty_start_date: string; warranty_end_date: string },
): boolean {
  return (
    (form.warranty_start_date || null) !== (quotation.warranty_start_date || null) ||
    (form.warranty_end_date || null) !== (quotation.warranty_end_date || null)
  );
}
