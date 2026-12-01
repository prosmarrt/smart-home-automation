import { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useCategoryLabels } from '@/hooks/useCategoryLabels';
import { typeLabel } from '@/hooks/useDeviceTypes';
import { devicesApi } from '@/db/api';
import { findPrice, loadPriceRows } from '@/utils/priceResolver';
import type { Device, DevicePrice, IntercomType, Room } from '@/types/types';

interface Props {
  devices: Device[];
  rooms: Room[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
  refreshKey?: number;
}

const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();
// intercom and custom devices have their own type pickers
const SKIP = new Set(['intercom', 'custom_device']);

/**
 * One place to choose the Type (flat / concave / lan / wireless / wall mount ...) of ANY device already in the quotation.
 * A device is listed only when the price list has types for its product, protocol and gang. Changing the type
 * re-prices the device from the price list.
 */
export default function DeviceTypesPanel({ devices, rooms, onDevicesChange, isEditMode = false, refreshKey = 0 }: Props) {
  const { toast } = useToast();
  const { labels } = useCategoryLabels();
  const [rows, setRows] = useState<DevicePrice[]>([]);

  useEffect(() => {
    let live = true;
    loadPriceRows().then((r) => live && setRows(r)).catch(() => live && setRows([]));
    return () => { live = false; };
  }, [refreshKey]);

  const typesFor = (d: Device): string[] =>
    Array.from(new Set(
      rows
        .filter((r) => r.category === d.category && r.intercom_type && Number(r.unit_price) > 0)
        .filter((r) => !r.protocol || !d.protocol || lc(r.protocol) === lc(d.protocol))
        .filter((r) => !r.gang || !d.gang || lc(r.gang) === lc(d.gang))
        .map((r) => String(r.intercom_type))
    )).sort();

  const items = useMemo(
    () => devices.filter((d) => !SKIP.has(d.category)).map((d) => ({ d, types: typesFor(d) })).filter((x) => x.types.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [devices, rows]
  );

  if (items.length === 0) return null;

  const roomName = (id: string | null) => rooms.find((r) => r.id === id)?.name ?? 'Unassigned';

  const change = async (d: Device, value: string) => {
    const type = value === 'default' ? '' : value;
    const price = findPrice(rows, { category: d.category, protocol: d.protocol, gang: d.gang, intercom_type: type || null });
    try {
      const patch = { intercom_type: (type || undefined) as IntercomType | undefined, unit_price: price > 0 ? price : d.unit_price };
      const next = isEditMode || d.id.startsWith('temp-')
        ? { ...d, ...patch }
        : await devicesApi.update(d.id, { intercom_type: (type || null) as IntercomType | undefined, unit_price: patch.unit_price });
      onDevicesChange(devices.map((x) => (x.id === d.id ? { ...x, ...next, intercom_type: patch.intercom_type } : x)));
    } catch (error) {
      toast({ title: 'Error', description: error instanceof Error ? error.message : 'Could not change the type.', variant: 'destructive' });
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><Layers className="h-4 w-4" />Device Types</CardTitle>
        <CardDescription>Devices in this quotation that come in several types in your price list. The price follows the type.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {items.map(({ d, types }) => (
          <div key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <div className="font-medium">
                {labels[d.category] || d.category.replace(/_/g, ' ')}{d.gang ? ` · ${d.gang} Gang` : ''}{d.protocol ? ` · ${String(d.protocol).toUpperCase()}` : ''}
              </div>
              <div className="text-xs text-muted-foreground">
                {roomName(d.room_id)} · × {d.quantity} · EGP {Number(d.unit_price).toFixed(2)} each
              </div>
            </div>
            <Select value={d.intercom_type || 'default'} onValueChange={(v) => change(d, v)}>
              <SelectTrigger className="w-full sm:w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default (lowest price)</SelectItem>
                {types.map((t) => (<SelectItem key={t} value={t}>{typeLabel(t)}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
