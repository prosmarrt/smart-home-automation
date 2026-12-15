import { useEffect, useMemo, useState } from 'react';
import type { Quotation } from '@/types/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { HardHat, Plus, Trash2, RotateCcw, ClipboardList } from 'lucide-react';
import {
  clearJobLabour,
  emptyJob,
  getJobLabour,
  hasLabour,
  loadLabourStore,
  newTechRow,
  saveLabourStore,
  setJobLabour,
  summariseAll,
  summariseJob,
  type JobLabour,
  type LabourStore,
  type TechRow,
} from '@/utils/technicianLabour';
import { StatusBadge } from './StatusBadge';

function fmt(n: number) {
  return new Intl.NumberFormat('en-EG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}

/**
 * Internal technician labour cost, entered per quotation.
 *
 * This is ProSmart's own cost, never the client's: nothing entered here is
 * written into a quotation, a saved device, an exported PDF or any
 * client-facing document. It lives in this browser's local storage so the
 * figures survive a refresh.
 *
 * Installation revenue is read straight from each quotation (ICU units x 300,
 * as priced) and is not affected by anything entered here.
 */
export default function TechnicianLabourCard({ quotations }: { quotations: Quotation[] }) {
  const [store, setStore] = useState<LabourStore>(loadLabourStore);

  useEffect(() => {
    saveLabourStore(store);
  }, [store]);

  const sorted = useMemo(
    () => [...quotations].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [quotations],
  );

  const selected = sorted.find(q => q.id === store.selectedId) ?? sorted[0] ?? null;
  const job: JobLabour = selected ? getJobLabour(store, selected.id) : emptyJob();
  const summary = selected ? summariseJob(job, selected) : null;
  const totals = useMemo(() => summariseAll(store, quotations), [store, quotations]);

  const updateJob = (patch: Partial<JobLabour>) => {
    if (!selected) return;
    setStore(s => setJobLabour(s, selected.id, { ...getJobLabour(s, selected.id), ...patch }));
  };

  const updateTech = (id: string, patch: Partial<TechRow>) => {
    updateJob({ techs: job.techs.map(t => (t.id === id ? { ...t, ...patch } : t)) });
  };

  const addTech = () => updateJob({ techs: [...job.techs, newTechRow()] });

  const removeTech = (id: string) => {
    updateJob({ techs: job.techs.length > 1 ? job.techs.filter(t => t.id !== id) : [newTechRow()] });
  };

  const clearJob = () => {
    if (!selected) return;
    setStore(s => clearJobLabour(s, selected.id));
  };

  const selectJob = (id: string) => setStore(s => ({ ...s, selectedId: id }));

  return (
    <Card className="border-amber-200 dark:border-amber-900">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <HardHat className="h-4 w-4 text-amber-600" />
            Technician Labour Cost — Internal Only
          </CardTitle>
          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-0 text-[11px]">
            Not shown on quotations
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Your own crew cost for each job. Nothing entered here goes into the quotation, the PDF or anything the
          client sees, and the installation charge itself is untouched (it stays ICU units × 300 as priced on
          each quotation).
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {!selected ? (
          <p className="text-xs text-muted-foreground">No quotations yet — create one to cost its labour.</p>
        ) : (
          <>
            {/* Job + days */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Job</label>
                <Select value={selected.id} onValueChange={selectJob}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="Pick a quotation" />
                  </SelectTrigger>
                  <SelectContent>
                    {sorted.map(q => (
                      <SelectItem key={q.id} value={q.id}>
                        {q.project_code}
                        {q.client_name ? ` — ${q.client_name}` : ''} · {q.status}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="labour-days" className="text-xs font-medium text-muted-foreground">
                  Days on site for this job
                </label>
                <Input
                  id="labour-days"
                  type="number"
                  min="0"
                  step="1"
                  className="h-8 text-sm"
                  value={job.days}
                  onChange={e => updateJob({ days: e.target.value })}
                />
              </div>
            </div>

            {/* Technicians */}
            <div className="space-y-2">
              <div className="grid grid-cols-[1.25rem_1fr_8.5rem_2rem] items-center gap-2 text-[11px] font-medium text-muted-foreground">
                <span className="text-right">#</span>
                <span>Technician on this job</span>
                <span>Daily rate (EGP)</span>
                <span />
              </div>
              {job.techs.map((t, i) => (
                <div key={t.id} className="grid grid-cols-[1.25rem_1fr_8.5rem_2rem] items-center gap-2">
                  <span className="text-xs text-muted-foreground text-right tabular-nums">{i + 1}</span>
                  <Input
                    className="h-8 text-sm"
                    placeholder={`Technician ${i + 1} name (optional)`}
                    value={t.name}
                    onChange={e => updateTech(t.id, { name: e.target.value })}
                  />
                  <Input
                    type="number"
                    min="0"
                    step="50"
                    className="h-8 text-sm tabular-nums"
                    placeholder="0"
                    value={t.rate}
                    onChange={e => updateTech(t.id, { rate: e.target.value })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => removeTech(t.id)}
                    title="Remove technician"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between pt-1">
                <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={addTech}>
                  <Plus className="h-3.5 w-3.5" />
                  Add technician
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-xs text-muted-foreground"
                  onClick={clearJob}
                  disabled={!hasLabour(job)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear this job
                </Button>
              </div>
            </div>

            {summary && (
              <>
                <p className="text-xs text-muted-foreground">
                  <strong>{summary.technicianCount}</strong> technician
                  {summary.technicianCount !== 1 ? 's' : ''} ×{' '}
                  <strong>EGP {fmt(summary.dailyRate)}</strong> per day × <strong>{summary.days}</strong> day
                  {summary.days !== 1 ? 's' : ''} on {summary.projectCode}
                  {summary.clientName ? ` (${summary.clientName})` : ''}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
                    <p className="text-[10px] uppercase tracking-wide font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                      Installation Revenue
                    </p>
                    <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      EGP {fmt(summary.installationRevenue)}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                      {summary.projectCode} · {summary.status}
                    </p>
                  </div>
                  <div className="rounded-lg bg-destructive/10 dark:bg-destructive/20 p-3 text-center">
                    <p className="text-[10px] uppercase tracking-wide font-semibold text-destructive mb-1">
                      Technician Cost
                    </p>
                    <p className="text-xl font-bold text-destructive tabular-nums">EGP {fmt(summary.labourCost)}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">Internal — never billed to the client</p>
                  </div>
                  <div
                    className={`rounded-lg p-3 text-center ${
                      summary.difference >= 0
                        ? 'bg-primary/10 dark:bg-primary/20'
                        : 'bg-destructive/10 dark:bg-destructive/20'
                    }`}
                  >
                    <p
                      className={`text-[10px] uppercase tracking-wide font-semibold mb-1 ${
                        summary.difference >= 0 ? 'text-primary' : 'text-destructive'
                      }`}
                    >
                      Difference (Installation − Labour)
                    </p>
                    <p
                      className={`text-xl font-bold tabular-nums ${
                        summary.difference >= 0 ? 'text-primary' : 'text-destructive'
                      }`}
                    >
                      EGP {fmt(summary.difference)}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {summary.installationRevenue > 0
                        ? `${summary.marginPct}% of installation revenue`
                        : 'No installation revenue on this job'}
                    </p>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* All jobs summary */}
        <div className="pt-2 border-t">
          <p className="text-xs font-semibold flex items-center gap-1.5 mb-2">
            <ClipboardList className="h-3.5 w-3.5 text-muted-foreground" />
            All jobs with labour entered ({totals.jobs.length})
          </p>
          {totals.jobs.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nothing entered yet. Pick a job above, enter its days on site and its technicians' daily rates, and it
              will appear here with its own figures.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 pr-3 text-muted-foreground font-medium">Job</th>
                    <th className="text-left py-2 pr-3 text-muted-foreground font-medium">Status</th>
                    <th className="text-right py-2 pr-3 text-muted-foreground font-medium">Installation</th>
                    <th className="text-right py-2 pr-3 text-muted-foreground font-medium">Days</th>
                    <th className="text-right py-2 pr-3 text-muted-foreground font-medium">Rate / day</th>
                    <th className="text-right py-2 pr-3 text-muted-foreground font-medium">Labour</th>
                    <th className="text-right py-2 text-muted-foreground font-medium">Difference</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {totals.jobs.map(j => (
                    <tr
                      key={j.quotationId}
                      className={`hover:bg-muted/40 cursor-pointer ${j.quotationId === selected?.id ? 'bg-muted/60' : ''}`}
                      onClick={() => selectJob(j.quotationId)}
                    >
                      <td className="py-2 pr-3 font-medium">
                        {j.projectCode}
                        {j.clientName ? <span className="text-muted-foreground font-normal"> · {j.clientName}</span> : null}
                      </td>
                      <td className="py-2 pr-3"><StatusBadge status={j.status} /></td>
                      <td className="py-2 pr-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                        EGP {fmt(j.installationRevenue)}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{j.days}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{fmt(j.dailyRate)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-destructive">EGP {fmt(j.labourCost)}</td>
                      <td
                        className={`py-2 text-right tabular-nums font-semibold ${
                          j.difference >= 0 ? 'text-primary' : 'text-destructive'
                        }`}
                      >
                        EGP {fmt(j.difference)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-semibold">
                    <td className="py-2 pr-3" colSpan={2}>Total ({totals.jobs.length} jobs)</td>
                    <td className="py-2 pr-3 text-right tabular-nums">EGP {fmt(totals.totalInstallationRevenue)}</td>
                    <td />
                    <td />
                    <td className="py-2 pr-3 text-right tabular-nums text-destructive">EGP {fmt(totals.totalLabourCost)}</td>
                    <td className="py-2 text-right tabular-nums">EGP {fmt(totals.totalDifference)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {totals.missingRevenueJobs.length > 0 && (
            <p className="text-[11px] text-muted-foreground mt-2">
              {totals.missingRevenueJobs.length} revenue quotation
              {totals.missingRevenueJobs.length !== 1 ? 's have' : ' has'} no labour entered yet
              {totals.missingRevenueValue > 0 ? ` (EGP ${fmt(totals.missingRevenueValue)} of installation revenue)` : ''}, so
              {totals.missingRevenueJobs.length !== 1 ? ' they are' : ' it is'} not in the totals above.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
