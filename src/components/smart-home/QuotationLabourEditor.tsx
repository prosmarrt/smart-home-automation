import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { HardHat, Plus, Trash2, Users } from 'lucide-react';
import { newTechRow, summariseJob, type JobLabour } from '@/utils/technicianLabour';
import { useJobLabour } from '@/hooks/useJobLabour';
import { useTechnicians } from '@/hooks/useTechnicians';
import TechnicianPicker from './TechnicianPicker';
import TechniciansManagerDialog from './TechniciansManagerDialog';
import { formatEGP } from '@/utils/money';
import type { Quotation } from '@/types/types';

/**
 * Technician labour for the quotation being edited, next to its commissioning
 * and installation fees.
 *
 * Internal only: this is ProSmart's own crew cost. It never appears on the
 * quotation, its PDF, its Excel export or anything the client sees, and it does
 * not change any amount the client is charged. It is the same row of
 * quotation_labour the Analytics panel reads, so the two always agree.
 */
export default function QuotationLabourEditor({
  quotation,
  installationRevenue,
}: {
  quotation: Quotation;
  /** Installation fee as currently shown in the editor, before saving. */
  installationRevenue: number;
}) {
  const { job, sync, update } = useJobLabour(quotation.id);
  const technicians = useTechnicians();
  const [manageOpen, setManageOpen] = useState(false);

  const summary = summariseJob(job, { ...quotation, installation_price: installationRevenue });

  const updateTech = (id: string, patch: Partial<JobLabour['techs'][number]>) => {
    update({ ...job, techs: job.techs.map(t => (t.id === id ? { ...t, ...patch } : t)) });
  };

  return (
    <div className="mt-4 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h4 className="text-sm font-semibold flex items-center gap-2">
          <HardHat className="h-4 w-4 text-amber-600" />
          Technician Labour — Internal Only
        </h4>
        <div className="flex items-center gap-2">
          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-0 text-[11px]">
            Not shown on the quotation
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

      <p className="text-xs text-muted-foreground mb-3">
        Your own crew cost for this job: days on site and each technician's daily rate. It does not change any amount
        the client is charged, and it appears in Analytics with this quotation's figures.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <label htmlFor="quote-labour-days" className="text-xs font-medium text-muted-foreground">
            Days on site
          </label>
          <Input
            id="quote-labour-days"
            type="number"
            min="0"
            step="1"
            className="h-8 text-sm"
            value={job.days}
            onChange={e => update({ ...job, days: e.target.value })}
          />
        </div>
      </div>

      <div className="space-y-2 mt-3">
        <div className="grid grid-cols-[1fr_8.5rem_2rem] items-center gap-2 text-[11px] font-medium text-muted-foreground">
          <span>Technician</span>
          <span>Daily rate (EGP)</span>
          <span />
        </div>
        {job.techs.map(t => (
          <div key={t.id} className="grid grid-cols-[1fr_8.5rem_2rem] items-start gap-2">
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
              title="Remove technician"
              onClick={() => update({
                ...job,
                techs: job.techs.length > 1 ? job.techs.filter(x => x.id !== t.id) : [newTechRow()],
              })}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1.5 text-xs"
          onClick={() => update({ ...job, techs: [...job.techs, newTechRow()] })}
        >
          <Plus className="h-3.5 w-3.5" />
          Add technician
        </Button>
      </div>

      <div className="mt-4 space-y-2 max-w-md">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Installation Revenue:</span>
          <span className="font-semibold tabular-nums">{formatEGP(summary.installationRevenue)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">
            Technician Cost ({summary.technicianCount} tech{summary.technicianCount !== 1 ? 's' : ''} ×{' '}
            {formatEGP(summary.dailyRate)}/day × {summary.days} day{summary.days !== 1 ? 's' : ''}):
          </span>
          <span className="font-semibold tabular-nums text-destructive">{formatEGP(summary.labourCost)}</span>
        </div>
        <Separator />
        <div className="flex justify-between text-base">
          <span className="font-semibold">Difference:</span>
          <span className={`font-bold tabular-nums ${summary.difference >= 0 ? 'text-primary' : 'text-destructive'}`}>
            {formatEGP(summary.difference)}
          </span>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">
        {sync === 'shared'
          ? 'Saved in the database — the same figures on every device and in Analytics.'
          : sync === 'device'
            ? 'Saved on this device only: the shared database table is not reachable right now.'
            : 'Loading the saved figures…'}
      </p>

      <TechniciansManagerDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        technicians={technicians.technicians}
        state={technicians.state}
        onCreate={technicians.create}
        onUpdate={technicians.update}
      />
    </div>
  );
}
