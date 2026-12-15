import { useEffect, useMemo, useRef, useState } from 'react';
import type { Quotation } from '@/types/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { HardHat, Plus, Trash2, RotateCcw } from 'lucide-react';
import {
  clearJobLabour,
  emptyJob,
  getJobLabour,
  hasLabour,
  loadLabourStore,
  newTechRow,
  parseAmount,
  saveLabourStore,
  setJobLabour,
  summariseAll,
  summariseJob,
  type JobLabour,
  type LabourStore,
  type TechRow,
} from '@/utils/technicianLabour';
import { quotationLabourApi, isMissingTableError, type QuotationLabourRecord } from '@/db/quotationLabourApi';
import { formatEGP } from '@/utils/money';
import { StatusBadge } from './StatusBadge';

function toRecord(quotationId: string, job: JobLabour): QuotationLabourRecord {
  return {
    quotationId,
    days: parseAmount(job.days),
    technicians: job.techs
      .map(t => ({ name: t.name.trim(), rate: parseAmount(t.rate) }))
      .filter(t => t.rate > 0),
  };
}

function jobFromRecord(record: QuotationLabourRecord): JobLabour {
  return {
    days: String(record.days || 0),
    techs: record.technicians.length > 0
      ? record.technicians.map(t => ({ ...newTechRow(), name: t.name, rate: String(t.rate) }))
      : [newTechRow()],
  };
}

/**
 * Internal technician labour cost, entered per quotation.
 *
 * This is ProSmart's own cost, never the client's: nothing entered here is
 * written into a quotation, a saved device, an exported PDF or any
 * client-facing document.
 *
 * The figures are stored per quotation in the database (table
 * quotation_labour), so they are the same on every device and for every
 * signed-in user. The browser keeps a copy: it feeds the Excel export and is
 * the fallback when the shared table is not reachable.
 *
 * The figures are laid out the way a quotation's own Financial Summary is:
 * label on the left, amount on the right, and the result under a separator.
 * Installation revenue is read straight from each quotation (ICU units x 300,
 * as priced) and is not affected by anything entered here.
 */
export default function TechnicianLabourCard({ quotations }: { quotations: Quotation[] }) {
  const [store, setStore] = useState<LabourStore>(loadLabourStore);
  const [sync, setSync] = useState<'loading' | 'shared' | 'device'>('loading');
  const saveTimers = useRef<Record<string, number>>({});
  // Jobs edited while the shared figures were still loading: their edit wins
  // over what the database returned a moment later.
  const editedIds = useRef<Set<string>>(new Set());
  const storeRef = useRef(store);
  storeRef.current = store;

  // Keep the browser copy in step: the Excel export reads it, and it is the
  // fallback when the shared table cannot be reached.
  useEffect(() => {
    saveLabourStore(store);
  }, [store]);

  // Load the shared figures once. Anything that only exists in this browser
  // (entered before the figures moved to the database) is written up as long as
  // the database has nothing for that job.
  useEffect(() => {
    let live = true;
    (async () => {
      const local = loadLabourStore();
      try {
        const rows = await quotationLabourApi.listAll();
        const merged: LabourStore = { jobs: {}, selectedId: local.selectedId };
        for (const row of rows) {
          merged.jobs[row.quotationId] = jobFromRecord(row);
        }
        const onlyHere = Object.entries(local.jobs).filter(
          ([id, job]) => !merged.jobs[id] && hasLabour(job),
        );
        for (const [id, job] of onlyHere) {
          merged.jobs[id] = job;
          quotationLabourApi.upsert(toRecord(id, job)).catch(() => {
            /* stays in this browser and is retried on the next load */
          });
        }
        // Anything typed while this request was in flight stays as typed and is saved.
        for (const id of editedIds.current) {
          const job = storeRef.current.jobs[id];
          if (job) {
            merged.jobs[id] = job;
            quotationLabourApi.upsert(toRecord(id, job)).catch(() => {
              /* retried on the next change */
            });
          }
        }
        if (live) {
          setStore(merged);
          setSync('shared');
        }
      } catch (error) {
        if (live) {
          setStore(local);
          setSync('device');
          if (!isMissingTableError(error)) {
            console.error('Technician labour: could not load the shared figures', error);
          }
        }
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const queueSave = (quotationId: string, job: JobLabour | null) => {
    if (sync === 'device') return;
    window.clearTimeout(saveTimers.current[quotationId]);
    saveTimers.current[quotationId] = window.setTimeout(() => {
      const request = job && hasLabour(job)
        ? quotationLabourApi.upsert(toRecord(quotationId, job))
        : quotationLabourApi.remove(quotationId);
      request.catch((error) => {
        console.error('Technician labour: could not save to the shared database', error);
        setSync('device');
      });
    }, 700);
  };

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
    const next = { ...getJobLabour(store, selected.id), ...patch };
    editedIds.current.add(selected.id);
    setStore(s => setJobLabour(s, selected.id, next));
    queueSave(selected.id, next);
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
    editedIds.current.add(selected.id);
    setStore(s => clearJobLabour(s, selected.id));
    queueSave(selected.id, null);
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
    </Card>
  );
}
