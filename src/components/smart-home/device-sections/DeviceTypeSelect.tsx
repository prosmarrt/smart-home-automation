import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { typeLabel } from '@/hooks/useDeviceTypes';

interface Props {
  types: string[];
  value: string;
  onChange: (value: string) => void;
}

/** "Type" dropdown for a quotation device. Renders nothing when the price list has no type for this product. */
export default function DeviceTypeSelect({ types, value, onChange }: Props) {
  if (types.length === 0) return null;
  return (
    <div className="space-y-2">
      <Label>Type</Label>
      <Select value={value || 'default'} onValueChange={(v) => onChange(v === 'default' ? '' : v)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="default">Default (lowest price)</SelectItem>
          {types.map((t) => (
            <SelectItem key={t} value={t}>{typeLabel(t)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
