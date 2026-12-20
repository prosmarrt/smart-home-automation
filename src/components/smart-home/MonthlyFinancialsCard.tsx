import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Download, Loader2 } from 'lucide-react';
import type { Quotation } from '@/types/types';
import { hasLabour, summariseJob, type LabourStore } from '@/utils/technicianLabour';
import { expensesApi, quotationStatusAuditApi } from '@/db/api';
import type { Expense } from '@/db/api';
import {
  availableYears, buildMonthlyFinancials, exportMonthlyFinancialsToExcel, monthLabel,
  type InvoiceTransition,
} from '@/utils/monthlyFinancials';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const fmt = (v: number) => new Intl.NumberFormat('en-EG', { maximumFractionDigits: 0 }).format(v);
const dash = (v: number) => (v ? fmt(v) : '-');

export default function MonthlyFinancialsCard({
  quotations,
  labourStore,
}: {
  quotations: Quotation[];
  /** Internal technician labour per quotation, from the Analytics labour panel. */
  labourStore?: LabourStore;
}) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [transitions, setTransitions] = useState<InvoiceTransition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState('all');

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      try {
        const [exp, tr] = await Promise.all([
          expensesApi.list(),
          // without invoice records the app falls back to the approval / created date
          quotationStatusAuditApi.getInvoiceTransitions().catch(() => [] as InvoiceTransition[]),
        ]);
        if (live) { setExpenses(exp); setTransitions(tr); setError(null); }
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : 'Could not load the expenses.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, []);

  const years = useMemo(() => availableYears(quotations, expenses, transitions), [quotations, expenses, transitions]);

  // Internal crew cost per quotation, bucketed with the same month rule as the fees below.
  const labourByQuotation = useMemo(() => {
    const map: Record<string, number> = {};
    if (!labourStore) return map;
    for (const q of quotations) {
      const job = labourStore.jobs[q.id];
      if (job && hasLabour(job)) {
        const cost = summariseJob(job, q).labourCost;
        if (cost) map[q.id] = cost;
      }
    }
    return map;
  }, [labourStore, quotations]);

  const data = useMemo(
    () => buildMonthlyFinancials({ quotations, expenses, transitions, year, labourByQuotation }),
    [quotations, expenses, transitions, year, labourByQuotation]
  );
  const approxDates = data.invoicedLines.filter((l) => l.dateSource.includes('no invoice record')).length;
  const sum = (f: (m: string) => number) => data.months.reduce((s, m) => s + f(m), 0);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-primary" />
            Monthly Breakdown
          </CardTitle>
          <div className="flex items-center gap-2">
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All years</SelectItem>
                {years.map((y) => (<SelectItem key={y} value={y}>{y}</SelectItem>))}
              </SelectContent>
            </Select>
            <Button size="sm" className="gap-1.5" disabled={loading || data.months.length === 0} onClick={() => { void exportMonthlyFinancialsToExcel(data); }}>
              <Download className="h-4 w-4" />
              Export Monthly Excel
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading && (
          <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading...</p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}

        {!loading && !error && data.months.length === 0 && (
          <p className="text-sm text-muted-foreground">No expenses or invoiced quotations yet.</p>
        )}

        {!loading && !error && data.months.length > 0 && (
          <Tabs defaultValue="summary">
            <TabsList className="mb-3 flex-wrap h-auto">
              <TabsTrigger value="summary">Summary</TabsTrigger>
              <TabsTrigger value="expenses">Expenses</TabsTrigger>
              <TabsTrigger value="invoiced">Invoiced</TabsTrigger>
              <TabsTrigger value="fees">Installation &amp; Visit Fees</TabsTrigger>
            </TabsList>

            <TabsContent value="summary">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Month</TableHead>
                      <TableHead className="text-right">Expenses</TableHead>
                      <TableHead className="text-right">Invoiced #</TableHead>
                      <TableHead className="text-right">Invoiced Total</TableHead>
                      <TableHead className="text-right">Installation</TableHead>
                      <TableHead className="text-right">Visits</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.months.map((m) => (
                      <TableRow key={m}>
                        <TableCell className="font-medium">{monthLabel(m)}</TableCell>
                        <TableCell className="text-right tabular-nums">{dash(data.expenseTotal[m] ?? 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{data.invoicedByMonth[m]?.count || '-'}</TableCell>
                        <TableCell className="text-right tabular-nums">{dash(data.invoicedByMonth[m]?.total ?? 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{dash(data.invoicedByMonth[m]?.installation ?? 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{dash(data.invoicedByMonth[m]?.visit ?? 0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.expenseTotal[m] ?? 0))}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{sum((m) => data.invoicedByMonth[m]?.count ?? 0)}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.invoicedByMonth[m]?.total ?? 0))}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.invoicedByMonth[m]?.installation ?? 0))}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.invoicedByMonth[m]?.visit ?? 0))}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="expenses">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Month</TableHead>
                      {data.categories.map((c) => (<TableHead key={c} className="text-right whitespace-nowrap">{c}</TableHead>))}
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.months.map((m) => (
                      <TableRow key={m}>
                        <TableCell className="font-medium">{monthLabel(m)}</TableCell>
                        {data.categories.map((c) => (
                          <TableCell key={c} className="text-right tabular-nums">{dash(data.expenseByMonth[m]?.[c] ?? 0)}</TableCell>
                        ))}
                        <TableCell className="text-right tabular-nums font-semibold">{dash(data.expenseTotal[m] ?? 0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      {data.categories.map((c) => (
                        <TableCell key={c} className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.expenseByMonth[m]?.[c] ?? 0))}</TableCell>
                      ))}
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.expenseTotal[m] ?? 0))}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="invoiced">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Month</TableHead>
                      <TableHead className="text-right">Quotations</TableHead>
                      <TableHead className="text-right">Invoiced Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.months.map((m) => (
                      <TableRow key={m}>
                        <TableCell className="font-medium">{monthLabel(m)}</TableCell>
                        <TableCell className="text-right tabular-nums">{data.invoicedByMonth[m]?.count || '-'}</TableCell>
                        <TableCell className="text-right tabular-nums">{dash(data.invoicedByMonth[m]?.total ?? 0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{sum((m) => data.invoicedByMonth[m]?.count ?? 0)}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.invoicedByMonth[m]?.total ?? 0))}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="fees">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Month</TableHead>
                      <TableHead className="text-right">Installation</TableHead>
                      <TableHead className="text-right">Visits</TableHead>
                      <TableHead className="text-right">Total Fees</TableHead>
                      <TableHead className="text-right whitespace-nowrap">
                        Technician Labour <span className="font-normal text-muted-foreground">(internal)</span>
                      </TableHead>
                      <TableHead className="text-right">Net</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.months.map((m) => {
                      const i = data.invoicedByMonth[m]?.installation ?? 0;
                      const v = data.invoicedByMonth[m]?.visit ?? 0;
                      const l = data.labourByMonth[m] ?? 0;
                      const net = i + v - l;
                      return (
                        <TableRow key={m}>
                          <TableCell className="font-medium">{monthLabel(m)}</TableCell>
                          <TableCell className="text-right tabular-nums">{dash(i)}</TableCell>
                          <TableCell className="text-right tabular-nums">{dash(v)}</TableCell>
                          <TableCell className="text-right tabular-nums font-semibold">{dash(i + v)}</TableCell>
                          <TableCell className="text-right tabular-nums text-destructive">{dash(l)}</TableCell>
                          <TableCell className={`text-right tabular-nums font-semibold ${net < 0 ? 'text-destructive' : ''}`}>
                            {net ? fmt(net) : '-'}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.invoicedByMonth[m]?.installation ?? 0))}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{fmt(sum((m) => data.invoicedByMonth[m]?.visit ?? 0))}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">
                        {fmt(sum((m) => (data.invoicedByMonth[m]?.installation ?? 0) + (data.invoicedByMonth[m]?.visit ?? 0)))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold text-destructive">
                        {fmt(sum((m) => data.labourByMonth[m] ?? 0))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">
                        {fmt(
                          sum((m) => (data.invoicedByMonth[m]?.installation ?? 0) + (data.invoicedByMonth[m]?.visit ?? 0))
                          - sum((m) => data.labourByMonth[m] ?? 0),
                        )}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </TabsContent>

            <p className="mt-3 text-xs text-muted-foreground">
              Amounts in EGP. Invoiced = Invoiced, Partially Paid and Fully Paid quotations, placed in the month they were invoiced.
              Fees are the installation and visit prices of those quotations.
              Technician labour is ProSmart's own crew cost (internal only, never on a client document), placed in the same
              month as the quotation it belongs to; Net = Total Fees − Technician Labour.
              {approxDates > 0 && ` ${approxDates} quotation(s) have no invoice record, so their approval or created date is used (marked in the Excel file).`}
            </p>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}
