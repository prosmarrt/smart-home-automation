import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { devicesApi, devicePricesApi } from '@/db/api';
import { typeOf } from '@/utils/priceSheetMap';
import { typeLabel } from '@/hooks/useDeviceTypes';
import type { Device, DevicePrice, IntercomType, Room } from '@/types/types';

interface Props {
  section: string; // tab key, e.g. 'access-control'
  rooms: Room[];
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
  refreshKey?: number;
  title?: string;
  description?: string;
  /** more section keys whose products belong in this list (older sheets used another key) */
  sections?: string[];
  /** devices added earlier through the old built-in forms: still listed here so they can be removed */
  legacyFilter?: (d: Device) => boolean;
  /** when set, the card is shown even with no products and tells the user how to add some */
  emptyHint?: string;
}

const key = (n?: string | null) => String(n ?? '').trim().toLowerCase();

/**
 * Products that came from the price sheet with a "Section" (a product the app has no built-in form for).
 * They are listed here, inside the tab of their section: pick the product, then its type, and add it.
 */
export default function SectionProducts({
  section, rooms, devices, onDevicesChange, isEditMode = false, refreshKey = 0,
  title = 'More products in this section', description = 'Products from your price list that belong here',
  sections, legacyFilter, emptyHint,
}: Props) {
  const { toast } = useToast();
  const [rows, setRows] = useState<DevicePrice[]>([]);
  const [product, setProduct] = useState('');
  const [variantId, setVariantId] = useState('');
  const [roomId, setRoomId] = useState('unassigned');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);

  useEffect(() => {
    let live = true;
    devicePricesApi.getAll().then((all) => {
      if (live) setRows(all.filter((r) => r.category === 'custom_device' && r.device_name && !!r.section && (sections ?? [section]).includes(r.section)));
    }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [section, refreshKey]);

  useEffect(() => { setProduct(''); setVariantId(''); setUnitPrice(0); }, [section]);

  const remove = async (id: string) => {
    try {
      if (!isEditMode && !id.startsWith('temp-')) await devicesApi.delete(id);
      onDevicesChange(devices.filter((d) => d.id !== id));
    } catch {
      toast({ title: 'Error', description: 'Failed to delete device.', variant: 'destructive' });
    }
  };

  const legacy = legacyFilter ? devices.filter(legacyFilter) : [];

  if (rows.length === 0) {
    if (!emptyHint && legacy.length === 0) return null;
    return (
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {emptyHint && <p className="text-sm text-muted-foreground">{emptyHint}</p>}
          {legacy.length > 0 && (
            <div className="divide-y rounded-md border text-sm">
              {legacy.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span>{d.device_name || d.custom_name} × {d.quantity}</span>
                  <span className="flex items-center gap-2">
                    {(d.unit_price * d.quantity).toLocaleString()} EGP
                    <Button size="icon" variant="ghost" onClick={() => remove(d.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  const products = Array.from(new Map(rows.map((r) => [key(r.device_name), r.device_name as string])).entries())
    .sort((a, b) => a[1].localeCompare(b[1]));
  const variants = rows.filter((r) => key(r.device_name) === product);
  const chosen = rows.find((r) => r.id === variantId);
  const label = (r: DevicePrice) =>
    `${[typeOf(r) ? typeLabel(typeOf(r)) : 'Standard', r.gang ? `${r.gang} Gang` : '', r.protocol ? r.protocol.toUpperCase() : ''].filter(Boolean).join(' · ')} - ${r.unit_price} EGP`;

  const pickProduct = (k: string) => {
    setProduct(k);
    const list = rows.filter((r) => key(r.device_name) === k);
    if (list.length === 1) { setVariantId(list[0].id); setUnitPrice(list[0].unit_price); }
    else { setVariantId(''); setUnitPrice(0); }
  };
  const pickVariant = (id: string) => {
    setVariantId(id);
    setUnitPrice(rows.find((r) => r.id === id)?.unit_price ?? 0);
  };

  // devices of this quotation that were added from this section
  const names = new Set(rows.map((r) => key(r.device_name)));
  const added = [
    ...devices.filter((d) => d.category === 'custom_device' && names.has(key(d.custom_name))),
    ...legacy,
  ];

  const add = async () => {
    if (!chosen) {
      toast({ title: 'Choose a product', description: 'Pick the product and its type first.', variant: 'destructive' });
      return;
    }
    try {
      const payload = {
        room_id: roomId === 'unassigned' ? null : roomId,
        category: 'custom_device' as const,
        protocol: chosen.protocol ?? null,
        gang: chosen.gang || undefined,
        quantity: Number(quantity) || 1,
        unit_price: Number(unitPrice),
        vat_rate: 0,
        custom_name: chosen.device_name,
        ...(typeOf(chosen) ? { intercom_type: typeOf(chosen) as IntercomType } : {}),
        ...(chosen.description ? { custom_description: chosen.description } : {}),
      };
      const device: Device = isEditMode
        ? ({ id: `temp-${Date.now()}-${Math.random()}`, user_id: 'temp', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...payload } as Device)
        : await devicesApi.create(payload);
      onDevicesChange([...devices, device]);
      setQuantity(1);
      toast({ title: 'Success', description: `${chosen.device_name} added.` });
    } catch (error) {
      toast({ title: 'Error', description: error instanceof Error ? error.message : 'Failed to add device.', variant: 'destructive' });
    }
  };


  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label>Product</Label>
            <Select value={product} onValueChange={pickProduct}>
              <SelectTrigger><SelectValue placeholder="Select a product..." /></SelectTrigger>
              <SelectContent>
                {products.map(([k, n]) => (<SelectItem key={k} value={k}>{n}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
          {variants.length > 1 && (
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={variantId} onValueChange={pickVariant}>
                <SelectTrigger><SelectValue placeholder="Select type..." /></SelectTrigger>
                <SelectContent>
                  {variants.map((r) => (<SelectItem key={r.id} value={r.id}>{label(r)}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2">
            <Label>Room (Optional)</Label>
            <Select value={roomId} onValueChange={setRoomId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned">Unassigned</SelectItem>
                {rooms.map((r) => (<SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Quantity</Label>
            <Input type="number" min="1" value={quantity} onChange={(e) => setQuantity(Number.parseInt(e.target.value) || 1)} />
          </div>
          <div className="space-y-2">
            <Label>Unit Price (EGP)</Label>
            <Input type="number" min="0" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(Number.parseFloat(e.target.value) || 0)} />
          </div>
          <div className="flex items-end">
            <Button type="button" onClick={add} className="w-full md:w-auto">
              <Plus className="h-4 w-4 mr-2" />
              Add
            </Button>
          </div>
        </div>

        {added.length > 0 && (
          <div className="divide-y rounded-md border text-sm">
            {added.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span>
                  {d.custom_name || d.device_name}{d.intercom_type ? ` - ${typeLabel(d.intercom_type)}` : ''}{d.gang ? ` - ${d.gang} Gang` : ''} × {d.quantity}
                </span>
                <span className="flex items-center gap-2">
                  {(d.unit_price * d.quantity).toLocaleString()} EGP
                  <Button size="icon" variant="ghost" onClick={() => remove(d.id)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
