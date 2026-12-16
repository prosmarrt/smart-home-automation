import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Plus, Save, UserRound } from 'lucide-react';
import type { Technician } from '@/db/techniciansApi';
import type { TechniciansState } from '@/hooks/useTechnicians';
import { formatEGP } from '@/utils/money';

/**
 * Manage the technician list: add someone, rename them, change their default
 * daily rate, or switch them off when they leave.
 *
 * The rate here is only the default a new labour row starts from. A quotation
 * that was already costed keeps the rate saved on it.
 */
export default function TechniciansManagerDialog({
  open,
  onOpenChange,
  technicians,
  state,
  onCreate,
  onUpdate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  technicians: Technician[];
  state: TechniciansState;
  onCreate: (name: string, dailyRate: number) => Promise<void>;
  onUpdate: (
    id: string,
    patch: { name?: string; dailyRate?: number; isActive?: boolean },
  ) => Promise<void>;
}) {
  const [newName, setNewName] = useState('');
  const [newRate, setNewRate] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setNewName('');
      setNewRate('');
      setError(null);
    }
  }, [open]);

  const add = async () => {
    const name = newName.trim();
    if (!name) {
      setError('Give the technician a name.');
      return;
    }
    setAdding(true);
    setError(null);
    try {
      await onCreate(name, Number.parseFloat(newRate) || 0);
      setNewName('');
      setNewRate('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that technician.');
    } finally {
      setAdding(false);
    }
  };

  const active = technicians.filter(t => t.isActive);
  const inactive = technicians.filter(t => !t.isActive);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserRound className="h-4 w-4 text-amber-600" />
            Technicians
          </DialogTitle>
          <DialogDescription className="text-xs">
            The names and daily rates that fill in when you pick a technician on a job. Changing a rate here does
            not change any quotation already saved — each job keeps the figures it was costed with.
          </DialogDescription>
        </DialogHeader>

        {state === 'missing' && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            The technicians table is not in the database yet. Run
            <code className="mx-1 rounded bg-muted px-1">00078_create_technicians.sql</code>
            in the SQL editor, then reopen this window.
          </p>
        )}
        {state === 'error' && (
          <p className="text-xs text-destructive">Could not load the list. Close this window and try again.</p>
        )}

        <div className="space-y-3">
          <div className="rounded-md border p-3">
            <div className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor="new-tech-name" className="text-[11px] text-muted-foreground">
                  Name
                </Label>
                <Input
                  id="new-tech-name"
                  className="h-8 text-sm"
                  placeholder="e.g. Ahmed"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void add();
                  }}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="new-tech-rate" className="text-[11px] text-muted-foreground">
                  Daily rate
                </Label>
                <Input
                  id="new-tech-rate"
                  type="number"
                  min="0"
                  step="50"
                  className="h-8 text-sm tabular-nums"
                  placeholder="0"
                  value={newRate}
                  onChange={e => setNewRate(e.target.value)}
                />
              </div>
              <Button size="sm" className="h-8 gap-1" onClick={() => void add()} disabled={adding}>
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
            {error && <p className="mt-2 text-[11px] text-destructive">{error}</p>}
          </div>

          {active.length === 0 && inactive.length === 0 && state === 'ready' && (
            <p className="text-xs text-muted-foreground">No technicians yet — add the first one above.</p>
          )}

          {active.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-muted-foreground">On the list</p>
              {active.map(t => (
                <TechnicianRow
                  key={`${t.id}-${t.updatedAt}`}
                  technician={t}
                  onSave={patch => onUpdate(t.id, patch)}
                />
              ))}
            </div>
          )}

          {inactive.length > 0 && (
            <>
              <Separator />
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Switched off — kept so old quotations still make sense
                </p>
                {inactive.map(t => (
                  <TechnicianRow
                    key={`${t.id}-${t.updatedAt}`}
                    technician={t}
                    onSave={patch => onUpdate(t.id, patch)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TechnicianRow({
  technician,
  onSave,
}: {
  technician: Technician;
  onSave: (patch: { name?: string; dailyRate?: number; isActive?: boolean }) => Promise<void>;
}) {
  const [name, setName] = useState(technician.name);
  const [rate, setRate] = useState(technician.dailyRate > 0 ? String(technician.dailyRate) : '');
  const [isActive, setIsActive] = useState(technician.isActive);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextRate = Number.parseFloat(rate) || 0;
  const dirty =
    name.trim() !== technician.name || nextRate !== technician.dailyRate || isActive !== technician.isActive;

  const save = async () => {
    if (!name.trim()) {
      setError('A technician needs a name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ name: name.trim(), dailyRate: nextRate, isActive });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that change.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[1fr_7rem_auto_auto] items-center gap-2">
        <Input
          className="h-8 text-sm"
          value={name}
          onChange={e => setName(e.target.value)}
          aria-label="Technician name"
        />
        <Input
          type="number"
          min="0"
          step="50"
          className="h-8 text-sm tabular-nums"
          value={rate}
          placeholder="0"
          onChange={e => setRate(e.target.value)}
          aria-label="Default daily rate"
        />
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground whitespace-nowrap">
          <Checkbox checked={isActive} onCheckedChange={v => setIsActive(v === true)} />
          Active
        </label>
        <Button
          variant={dirty ? 'default' : 'ghost'}
          size="icon"
          className="h-8 w-8"
          title={dirty ? 'Save this change' : 'No changes to save'}
          disabled={!dirty || saving}
          onClick={() => void save()}
        >
          <Save className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="flex items-center gap-2 pl-1">
        <Badge variant="outline" className="text-[10px] font-normal">
          {technician.dailyRate > 0 ? `${formatEGP(technician.dailyRate)}/day on the list` : 'No default rate'}
        </Badge>
        {error && <span className="text-[11px] text-destructive">{error}</span>}
      </div>
    </div>
  );
}
