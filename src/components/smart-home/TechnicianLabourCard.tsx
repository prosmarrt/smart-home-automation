import { useMemo, useState } from 'react';
import type { Quotation } from '@/types/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { HardHat, Plus, Trash2, RotateCcw, Search, Filter, Users } from 'lucide-react';
import {
  emptyJob,
  getJobLabour,
  hasLabour,
  newTechRow,
  summariseAll,
  summariseJob,
  type JobLabour,
  type TechRow,
} from '@/utils/technicianLabour';
import type { useQuotationLabour } from '@/hooks/useQuotationLabour';
import { formatEGP } from '@/utils/money';
import { useTechnicians } from '@/hooks/useTechnicians';
import TechnicianPicker from './TechnicianPicker';
import TechniciansManagerDialog from './TechniciansManagerDialog';
import { StatusBadge } from './StatusBadge';

/**
 * Internal technician labour cost, entered per quotation.
 *
 * This is ProSmart's own cost, never the client's: nothing entered here is
 * written into a quotation, a saved device, an exported PDF or any
 * client-facing document. The figures are stored per quotation in the
 * database (table quotation_labour) so they are the same on every device and
 * for every signed-in user.
 *
 * The figures are laid out the way a quotation's own Financial Summary is:
 * label on the left, amount on the right, and the result under a separator.
 * Installation revenue is read straight from each quotation (ICU units x 300,
 * as priced) and is not affected by anything entered here.
 */
export default function TechnicianLabourCard({
  quotations,
  labour,
}: {
  quotations: Quotation[];
  labour: ReturnType<typeof useQuotationLabour>;
}) {
  const { store, sync, updateJob: saveJob, clearJob: clearSavedJob, selectJob } = labour;
  const technicians = useTechnicians();
  const [manageOpen, setManageOpen] = useState(false);

  const sorted = useMemo(
    () => [...quotations].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [quotations],
  );

  const [jobQuery, setJobQuery] = useState('');
  const [onlyWithoutLabour, setOnlyWithoutLabour] = useState(false);

  const selected = sorted.find(q => q.id === store.selectedId) ?? sorted[0] ?? null;

  // Every quotation in the app is listed, any status and any age, newest first.
  // The search and the filter only narrow what is shown; the selected job stays
  // in the list so it is never lost while typing.
  const jobOptions = useMemo(() => {
    const needle = jobQuery.trim().toLowerCase();
    const matches = sorted.filter(q => {
      const job = store.jobs[q.id];
      if (onlyWithoutLabour && job && hasLabour(job)) return false;
      if (!needle) return true;
      return `${q.project_code ?? ''} ${q.client_name ?? ''}`.toLowerCase().includes(needle);
    });
    const sel = selected ? sorted.find(q => q.id === selected.id) : null;
    if (sel && !matches.some(q => q.id === sel.id)) return [sel, ...matches];
    return matches;
  }, [sorted, store.jobs, jobQuery, onlyWithoutLabour, selected]);
  const job: JobLabour = selected ? getJobLabour(store, selected.id) : emptyJob();
  const summary = selected ? summariseJob(job, selected) : null;
  const totals = useMemo(() => summariseAll(store, quotations), [store, quotations]);

  const updateJob = (patch: Partial<JobLabour>) => {
    if (!selected) return;
    saveJob(selected.id, { ...getJobLabour(store, selected.id), ...patch });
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
    clearSavedJob(selected.id);
  };

  return (
    <Card className="border-amber-200 dark:border-amber-900">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <HardHat className="h-4 w-4 text-amber-600" />
            Technician Labour Cost — Internal Only
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-0 text-[11px]">
              Not shown on quotations
            </Badge>
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              onClick={() => setManageOpen(true)}
              title="Add, rename, re-rate or switch off a technician"
            >
              <Users className="h-3.5 w-3.5" />
              Technicians
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Your own crew cost for each job. Nothing entered here goes into the quotation, the PDF or anything the
          client sees, and the installation charge itself is untouched (it stays ICU units × 300 as priced on
          each quotation).
        </p>
        {sync === 'shared' && (
          <p className="text-[11px] text-muted-foreground mt-1.5">
            Saved in the database — the same figures on every device and for every signed-in user.
          </p>
        )}
        {sync === 'device' && (
          <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1.5">
            Saved on this device only: the shared database table is not available yet, so these figures will not
            appear on another device.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {/* ── Entry for the selected job ───────────────────────────────── */}
        {!selected ? (
          <p className="text-xs text-muted-foreground">No quotations yet — create one to cost its labour.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[15rem]">
                <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-8 pl-7 text-sm"
                  placeholder={`Search all ${sorted.length} quotations by code or client`}
                  value={jobQuery}
                  onChange={e => setJobQuery(e.target.value)}
                />
              </div>
              <Button
                variant={onlyWithoutLabour ? 'secondary' : 'outline'}
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => setOnlyWithoutLabour(v => !v)}
              >
                <Filter className="h-3.5 w-3.5" />
                {onlyWithoutLabour ? 'Only jobs without labour' : 'Filter: jobs without labour'}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Every quotation is listed here, whatever its status or age, newest first — {jobOptions.length} shown
              {jobQuery.trim() || onlyWithoutLabour ? ` of ${sorted.length}` : ''}.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Job</label>
                {jobOptions.length === 0 ? (
                  <p className="text-xs text-muted-foreground h-8 flex items-center">
                    No quotation matches that search.
                  </p>
                ) : (
                  <Select value={selected.id} onValueChange={selectJob}>
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue placeholder="Pick a quotation" />
                    </SelectTrigger>
                    <SelectContent>
                      {jobOptions.map(q => (
                        <SelectItem key={q.id} value={q.id}>
                          {q.project_code}
                          {q.client_name ? ` — ${q.client_name}` : ''} · {q.status}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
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

            <div className="space-y-2">
              <div className="grid grid-cols-[1.25rem_1fr_8.5rem_2rem] items-center gap-2 text-[11px] font-medium text-muted-foreground">
                <span className="text-right">#</span>
                <span>Technician on this job</span>
                <span>Daily rate (EGP)</span>
                <span />
              </div>
              {job.techs.map((t, i) => (
                <div key={t.id} className="grid grid-cols-[1.25rem_1fr_8.5rem_2rem] items-start gap-2">
                  <span className="text-xs text-muted-foreground text-right tabular-nums pt-2">{i + 1}</span>
                  <TechnicianPicker
                    row={t}
                    technicians={technicians.active}
                    onChange={patch => updateTech(t.id, patch)}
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
              {summary && (
                <p className="text-xs text-muted-foreground pt-1">
                  <strong>{summary.technicianCount}</strong> technician
                  {summary.technicianCount !== 1 ? 's' : ''} ×{' '}
                  <strong>{formatEGP(summary.dailyRate)}</strong> per day × <strong>{summary.days}</strong> day
                  {summary.days !== 1 ? 's' : ''} on {summary.projectCode}
                  {summary.clientName ? ` (${summary.clientName})` : ''}
                </p>
              )}
            </div>

            <Separator />
          </>
        )}

        {/* ── Total across every job, in the quotation breakdown's shape ── */}
        <div className="space-y-3">
          <p className="text-xs font-semibold">
            All jobs with labour entered ({totals.jobs.length})
          </p>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Installation Revenue:</span>
              <span className="font-semibold tabular-nums">{formatEGP(totals.totalInstallationRevenue)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Technician Cost:</span>
              <span className="font-semibold tabular-nums text-destructive">{formatEGP(totals.totalLabourCost)}</span>
            </div>
            <Separator />
            <div className="flex justify-between text-lg">
              <span className="font-semibold">Difference:</span>
              <span
                className={`font-bold tabular-nums ${
                  totals.totalDifference >= 0 ? 'text-primary' : 'text-destructive'
                }`}
              >
                {formatEGP(totals.totalDifference)}
              </span>
            </div>
            {totals.jobs.length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                {totals.totalMarginPct}% of installation revenue · internal figure, never billed to the client
              </p>
            )}
          </div>
        </div>

        {/* ── Each quotation's own figures, same layout ─────────────────── */}
        {totals.jobs.length > 0 ? (
          <div className="space-y-2 pt-1">
            {totals.jobs.map(j => (
              <div
                key={j.quotationId}
                className={`rounded-lg border px-3 py-2.5 space-y-2 cursor-pointer transition-colors ${
                  j.quotationId === selected?.id ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/10' : 'hover:bg-muted/40'
                }`}
                onClick={() => selectJob(j.quotationId)}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold truncate">
                      {j.projectCode}
                      {j.clientName ? <span className="font-normal text-muted-foreground"> · {j.clientName}</span> : null}
                    </span>
                    <StatusBadge status={j.status} />
                  </div>
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                    {j.days} day{j.days !== 1 ? 's' : ''} · {j.technicianCount} tech
                    {j.technicianCount !== 1 ? 's' : ''} · {formatEGP(j.dailyRate)}/day
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Installation Revenue:</span>
                    <span className="font-semibold tabular-nums">{formatEGP(j.installationRevenue)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Technician Cost:</span>
                    <span className="font-semibold tabular-nums text-destructive">{formatEGP(j.labourCost)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold">Difference:</span>
                    <span
                      className={`font-bold tabular-nums ${
                        j.difference >= 0 ? 'text-primary' : 'text-destructive'
                      }`}
                    >
                      {formatEGP(j.difference)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Nothing entered yet. Pick a job above, enter its days on site and its technicians' daily rates, and it
            will appear here with its own figures.
          </p>
        )}

        {totals.missingRevenueJobs.length > 0 && (
          <p className="text-[11px] text-muted-foreground">
            {totals.missingRevenueJobs.length} revenue quotation
            {totals.missingRevenueJobs.length !== 1 ? 's have' : ' has'} no labour entered yet
            {totals.missingRevenueValue > 0 ? ` (${formatEGP(totals.missingRevenueValue)} of installation revenue)` : ''}, so
            {totals.missingRevenueJobs.length !== 1 ? ' they are' : ' it is'} not in the total above.
          </p>
        )}
      </CardContent>

      <TechniciansManagerDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        technicians={technicians.technicians}
        state={technicians.state}
        onCreate={technicians.create}
        onUpdate={technicians.update}
      />
    </Card>
  );
}
