import type { Quotation } from '@/types/types';
import { REVENUE_STATUSES } from '@/types/types';
import type { Expense } from '@/db/api';

export interface InvoiceTransition { quotation_id: string; to_status: string; created_at: string }

export interface InvoicedLine {
  month: string; // YYYY-MM
  quotationId: string;
  date: string; // YYYY-MM-DD
  dateSource: string;
  projectCode: string;
  client: string;
  invoiceNumber: string;
  status: string;
  total: number;
  installation: number;
  visit: number;
  paid: number;
  /** Internal technician labour cost for this quotation (never client-facing). */
  labour: number;
}

export interface MonthlyFinancials {
  year: string; // 'all' or '2026'
  months: string[]; // YYYY-MM, ascending, no gaps
  categories: string[];
  expenseByMonth: Record<string, Record<string, number>>;
  expenseTotal: Record<string, number>;
  expenseLines: { month: string; date: string; name: string; category: string; vendor: string; amount: number; notes: string }[];
  invoicedLines: InvoicedLine[];
  invoicedByMonth: Record<string, { count: number; total: number; installation: number; visit: number }>;
  /** Internal technician labour per month, summed over the invoiced quotations of that month. */
  labourByMonth: Record<string, number>;
}

const n = (v: unknown) => Number(v ?? 0) || 0;
const pad = (x: number) => String(x).padStart(2, '0');

/** Local calendar date of a timestamp as YYYY-MM-DD (so 1 a.m. on the 1st in Cairo stays in the new month). */
function localDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}

function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${pad(m)}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

export function buildMonthlyFinancials(args: {
  quotations: Quotation[];
  expenses: Expense[];
  transitions: InvoiceTransition[];
  year: string; // 'all' or a 4-digit year
  /** Quotation id -> internal technician labour cost, from the labour panel. */
  labourByQuotation?: Record<string, number>;
}): MonthlyFinancials {
  const { quotations, expenses, transitions, year, labourByQuotation } = args;
  const inYear = (month: string) => year === 'all' || month.startsWith(year);

  // first time each quotation reached each status
  const first = new Map<string, Map<string, string>>();
  for (const t of transitions) {
    const perQ = first.get(t.quotation_id) ?? new Map<string, string>();
    const prev = perQ.get(t.to_status);
    if (!prev || t.created_at < prev) perQ.set(t.to_status, t.created_at);
    first.set(t.quotation_id, perQ);
  }

  // ── invoiced quotations (same rule as the financial totals: Invoiced + Partially Paid) ──
  const invoicedLines: InvoicedLine[] = [];
  for (const q of quotations) {
    if (!REVENUE_STATUSES.includes(q.status)) continue;
    const t = first.get(q.id);
    let iso: string | null | undefined;
    let source: string;
    if (t?.get('Invoiced')) { iso = t.get('Invoiced'); source = 'Invoiced date'; }
    else if (t?.get('Partially Paid')) { iso = t.get('Partially Paid'); source = 'Partially paid date'; }
    else if (q.approval_date) { iso = q.approval_date; source = 'Approval date (no invoice record)'; }
    else { iso = q.created_at; source = 'Created date (no invoice record)'; }
    const date = localDate(iso as string);
    const month = date.slice(0, 7);
    if (!inYear(month)) continue;
    invoicedLines.push({
      month, quotationId: q.id, date, dateSource: source,
      projectCode: q.project_code ?? '', client: q.client_name ?? '', invoiceNumber: q.invoice_number ?? '',
      status: q.status, total: n(q.total_amount), installation: n(q.installation_price), visit: n(q.visit_price), paid: n(q.total_paid),
      labour: n(labourByQuotation?.[q.id]),
    });
  }
  invoicedLines.sort((a, b) => a.date.localeCompare(b.date) || a.projectCode.localeCompare(b.projectCode));

  const invoicedByMonth: MonthlyFinancials['invoicedByMonth'] = {};
  const labourByMonth: MonthlyFinancials['labourByMonth'] = {};
  for (const l of invoicedLines) {
    const m = (invoicedByMonth[l.month] ??= { count: 0, total: 0, installation: 0, visit: 0 });
    m.count++; m.total += l.total; m.installation += l.installation; m.visit += l.visit;
    if (l.labour) labourByMonth[l.month] = (labourByMonth[l.month] ?? 0) + l.labour;
  }

  // ── expenses ──
  const expenseLines: MonthlyFinancials['expenseLines'] = [];
  const catSet = new Set<string>();
  const expenseByMonth: MonthlyFinancials['expenseByMonth'] = {};
  const expenseTotal: Record<string, number> = {};
  for (const e of expenses) {
    const date = String(e.expense_date ?? '').slice(0, 10);
    if (date.length < 7) continue;
    const month = date.slice(0, 7);
    if (!inYear(month)) continue;
    const category = e.expense_categories?.name ?? 'Uncategorized';
    catSet.add(category);
    const row = (expenseByMonth[month] ??= {});
    row[category] = (row[category] ?? 0) + n(e.amount);
    expenseTotal[month] = (expenseTotal[month] ?? 0) + n(e.amount);
    expenseLines.push({ month, date, name: e.name ?? '', category, vendor: e.vendor ?? '', amount: n(e.amount), notes: e.notes ?? '' });
  }
  expenseLines.sort((a, b) => a.date.localeCompare(b.date));
  const categories = Array.from(catSet).sort((a, b) => a.localeCompare(b));

  // ── months: a full year when one is chosen, otherwise first..last month that has data ──
  let months: string[];
  if (year !== 'all') {
    months = monthRange(`${year}-01`, `${year}-12`);
  } else {
    const keys = [...Object.keys(expenseTotal), ...Object.keys(invoicedByMonth)].sort();
    months = keys.length ? monthRange(keys[0], keys[keys.length - 1]) : [];
  }

  return { year, months, categories, expenseByMonth, expenseTotal, expenseLines, invoicedLines, invoicedByMonth, labourByMonth };
}

/** Years that have any expense or invoiced quotation, newest first (for the year filter). */
export function availableYears(quotations: Quotation[], expenses: Expense[], transitions: InvoiceTransition[]): string[] {
  const all = buildMonthlyFinancials({ quotations, expenses, transitions, year: 'all' });
  return Array.from(new Set(all.months.map((m) => m.slice(0, 4)))).sort().reverse();
}

export async function exportMonthlyFinancialsToExcel(d: MonthlyFinancials) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Record<string, string | number>[], widths: number[]) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No data' }]);
    ws['!cols'] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  const sum = (f: (m: string) => number) => d.months.reduce((s, m) => s + f(m), 0);

  // 1) everything side by side
  const summary: Record<string, string | number>[] = d.months.map((m) => ({
    Month: monthLabel(m),
    'Expenses (EGP)': d.expenseTotal[m] ?? 0,
    'Invoiced Quotations': d.invoicedByMonth[m]?.count ?? 0,
    'Invoiced Total (EGP)': d.invoicedByMonth[m]?.total ?? 0,
    'Installation Fees (EGP)': d.invoicedByMonth[m]?.installation ?? 0,
    'Visit Fees (EGP)': d.invoicedByMonth[m]?.visit ?? 0,
  }));
  summary.push({
    Month: 'TOTAL',
    'Expenses (EGP)': sum((m) => d.expenseTotal[m] ?? 0),
    'Invoiced Quotations': sum((m) => d.invoicedByMonth[m]?.count ?? 0),
    'Invoiced Total (EGP)': sum((m) => d.invoicedByMonth[m]?.total ?? 0),
    'Installation Fees (EGP)': sum((m) => d.invoicedByMonth[m]?.installation ?? 0),
    'Visit Fees (EGP)': sum((m) => d.invoicedByMonth[m]?.visit ?? 0),
  });
  add('Summary by Month', summary, [14, 18, 20, 22, 24, 18]);

  // 2) expenses: one column per category
  const exp: Record<string, string | number>[] = d.months.map((m) => {
    const row: Record<string, string | number> = { Month: monthLabel(m) };
    for (const c of d.categories) row[c] = d.expenseByMonth[m]?.[c] ?? 0;
    row['Total (EGP)'] = d.expenseTotal[m] ?? 0;
    return row;
  });
  const expTotal: Record<string, string | number> = { Month: 'TOTAL' };
  for (const c of d.categories) expTotal[c] = sum((m) => d.expenseByMonth[m]?.[c] ?? 0);
  expTotal['Total (EGP)'] = sum((m) => d.expenseTotal[m] ?? 0);
  exp.push(expTotal);
  add('Expenses by Month', exp, [14, ...d.categories.map(() => 22), 16]);

  // 3) invoiced quotations per month
  const inv: Record<string, string | number>[] = d.months.map((m) => ({
    Month: monthLabel(m),
    'Invoiced Quotations': d.invoicedByMonth[m]?.count ?? 0,
    'Invoiced Total (EGP)': d.invoicedByMonth[m]?.total ?? 0,
  }));
  inv.push({
    Month: 'TOTAL',
    'Invoiced Quotations': sum((m) => d.invoicedByMonth[m]?.count ?? 0),
    'Invoiced Total (EGP)': sum((m) => d.invoicedByMonth[m]?.total ?? 0),
  });
  add('Invoiced by Month', inv, [14, 20, 22]);

  // 4) installation + visit fees
  const fees: Record<string, string | number>[] = d.months.map((m) => {
    const i = d.invoicedByMonth[m]?.installation ?? 0;
    const v = d.invoicedByMonth[m]?.visit ?? 0;
    const l = d.labourByMonth[m] ?? 0;
    return {
      Month: monthLabel(m),
      'Installation Fees (EGP)': i,
      'Visit Fees (EGP)': v,
      'Total Fees (EGP)': i + v,
      'Technician Labour - internal (EGP)': l,
      'Net (EGP)': i + v - l,
    };
  });
  const ti = sum((m) => d.invoicedByMonth[m]?.installation ?? 0);
  const tv = sum((m) => d.invoicedByMonth[m]?.visit ?? 0);
  const tl = sum((m) => d.labourByMonth[m] ?? 0);
  fees.push({
    Month: 'TOTAL',
    'Installation Fees (EGP)': ti,
    'Visit Fees (EGP)': tv,
    'Total Fees (EGP)': ti + tv,
    'Technician Labour - internal (EGP)': tl,
    'Net (EGP)': ti + tv - tl,
  });
  add('Installation & Visit Fees', fees, [14, 24, 18, 18, 30, 16]);

  // 5) the quotations behind the numbers
  add('Invoiced Quotations', d.invoicedLines.map((l) => ({
    Month: monthLabel(l.month), Date: l.date, 'Date Source': l.dateSource, 'Project Code': l.projectCode, Client: l.client,
    'Invoice #': l.invoiceNumber, Status: l.status, 'Total (EGP)': l.total, 'Installation (EGP)': l.installation,
    'Visit (EGP)': l.visit, 'Paid (EGP)': l.paid,
  })), [12, 12, 30, 18, 26, 14, 16, 16, 18, 14, 14]);

  // 6) the expenses behind the numbers
  add('Expenses Detail', d.expenseLines.map((e) => ({
    Month: monthLabel(e.month), Date: e.date, Expense: e.name, Category: e.category, Vendor: e.vendor, 'Amount (EGP)': e.amount, Notes: e.notes,
  })), [12, 12, 30, 24, 24, 16, 40]);

  XLSX.writeFile(wb, `Smart_Home_Monthly_Financials_${d.year === 'all' ? 'All_Years' : d.year}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
