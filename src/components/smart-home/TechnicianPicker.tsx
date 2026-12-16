import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { Technician } from '@/db/techniciansApi';
import type { TechRow } from '@/utils/technicianLabour';
import { formatEGP } from '@/utils/money';

const CUSTOM = '__custom';

/**
 * The technician cell of a labour row: pick a saved technician, or type a name
 * that is not on the list (a helper for one job, someone who has since left).
 *
 * Picking a name fills the rate from the list once; from then on the row is
 * ordinary form state, so the rate stays editable and the job saves its own
 * figures. Nothing here reads the list again when a saved job is opened.
 */
export default function TechnicianPicker({
  row,
  technicians,
  onChange,
  disabled = false,
}: {
  row: TechRow;
  /** Active technicians only - someone switched off should not be picked for new work. */
  technicians: Technician[];
  onChange: (patch: Partial<TechRow>) => void;
  disabled?: boolean;
}) {
  const wanted = row.name.trim().toLowerCase();
  const picked = wanted ? technicians.find(t => t.name.trim().toLowerCase() === wanted) : undefined;

  return (
    <div className="flex flex-col gap-1 min-w-0">
      <Select
        value={picked ? picked.id : CUSTOM}
        disabled={disabled}
        onValueChange={value => {
          if (value === CUSTOM) {
            onChange({ name: '' });
            return;
          }
          const technician = technicians.find(t => t.id === value);
          if (!technician) return;
          onChange({
            name: technician.name,
            ...(technician.dailyRate > 0 ? { rate: String(technician.dailyRate) } : {}),
          });
        }}
      >
        <SelectTrigger className="h-8 text-sm">
          <SelectValue placeholder="Pick a technician" />
        </SelectTrigger>
        <SelectContent>
          {technicians.map(t => (
            <SelectItem key={t.id} value={t.id}>
              {t.dailyRate > 0 ? `${t.name} — ${formatEGP(t.dailyRate)}/day` : t.name}
            </SelectItem>
          ))}
          <SelectItem value={CUSTOM}>
            {technicians.length > 0 ? 'Someone else (type a name)' : 'Type a name'}
          </SelectItem>
        </SelectContent>
      </Select>

      {!picked && (
        <Input
          className="h-8 text-sm"
          placeholder="Technician name"
          value={row.name}
          disabled={disabled}
          onChange={e => onChange({ name: e.target.value })}
        />
      )}
    </div>
  );
}
