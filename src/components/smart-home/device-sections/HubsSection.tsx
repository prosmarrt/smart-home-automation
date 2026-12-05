import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Trash2, Plus } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { devicesApi, devicePricesApi } from '@/db/api';
import type { Device, DevicePrice, Room, DeviceCategory, Protocol, IntercomType } from '@/types/types';
import { typeLabel } from '@/hooks/useDeviceTypes';

interface HubsSectionProps {
  defaultProtocol?: Protocol;
  devices: Device[];
  rooms: Room[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
  refreshKey?: number;
}

export default function HubsSection({
  devices,
  rooms,
  onDevicesChange,
  isEditMode = false,
  refreshKey = 0
}: HubsSectionProps) {
  const [hubType, setHubType] = useState<'zigbee' | 'matter'>('zigbee');
  const [hubVariant, setHubVariant] = useState(''); // wired / wireless ... from the price list
  const [hubRows, setHubRows] = useState<DevicePrice[]>([]);
  const [roomId, setRoomId] = useState<string>('unassigned');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const { toast } = useToast();

  const hubs = devices.filter(d => d.category === 'zigbee_hub' || d.category === 'matter_hub');
  const zigbeeHubs = devices.filter(d => d.category === 'zigbee_hub');
  const matterHubs = devices.filter(d => d.category === 'matter_hub');

  useEffect(() => {
    let live = true;
    devicePricesApi.getAll().then((all) => {
      if (live) setHubRows(all.filter((r) => (r.category === 'zigbee_hub' || r.category === 'matter_hub'
        || (r.category === 'custom_device' && /hub|gateway/i.test(`${r.device_name ?? ''} ${r.model ?? ''}`))) && Number(r.unit_price) > 0));
    }).catch(() => { if (live) setHubRows([]); });
    return () => { live = false; };
  }, [refreshKey]);

  const hubKindOf = (r: DevicePrice): 'zigbee' | 'matter' => {
    if (r.category === 'matter_hub') return 'matter';
    if (r.category === 'zigbee_hub') return 'zigbee';
    return /matter/i.test(`${r.device_name ?? ''} ${r.model ?? ''}`) ? 'matter' : 'zigbee';
  };
  // wired (LAN) / wireless (Wi-Fi): the Type of the price row, its name, or its protocol
  const hubVariantOf = (r: DevicePrice) => {
    const direct = String(r.intercom_type ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (direct) return direct;
    const text = `${r.device_name ?? ''} ${r.model ?? ''}`.toLowerCase();
    if (/wireless|wi-?fi/.test(text)) return 'wireless';
    if (/wired|\blan\b|ethernet/.test(text)) return 'wired';
    const proto = String(r.protocol ?? '').toLowerCase();
    if (proto === 'wifi') return 'wireless';
    if (proto === 'lan' || proto === 'wired') return 'wired';
    return '';
  };

  // one option per hub kind and type in the price list: Zigbee Hub - Wired, Zigbee Hub - Wireless, Matter Hub - Wired ...
  const hubOptions = (() => {
    const map = new Map<string, { value: string; kind: 'zigbee' | 'matter'; variant: string; price: number; label: string; row: DevicePrice }>();
    for (const r of hubRows) {
      const kind = hubKindOf(r);
      const variant = hubVariantOf(r);
      const value = `${kind}:${variant}`;
      const price = Number(r.unit_price);
      const have = map.get(value);
      if (!have || price < have.price) {
        map.set(value, { value, kind, variant, price, row: r, label: `${kind === 'zigbee' ? 'Zigbee' : 'Matter'} Hub${variant ? ` — ${typeLabel(variant)}` : ''}` });
      }
    }
    return [...map.values()].sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === 'zigbee' ? -1 : 1));
  })();
  const chosenOption = hubOptions.find((o) => o.kind === hubType && o.variant === hubVariant);
  // the price list already answers this: the old lookup must not overwrite the price of the option picked
  const hasOptionsRef = useRef(false);
  hasOptionsRef.current = hubOptions.length > 0;

  // the first option is selected once the price list is loaded
  useEffect(() => {
    if (hubOptions.length > 0 && !hubOptions.some((o) => o.kind === hubType && o.variant === hubVariant)) {
      setHubType(hubOptions[0].kind);
      setHubVariant(hubOptions[0].variant);
    }
  }, [hubRows]);

  useEffect(() => {
    if (chosenOption) setUnitPrice(chosenOption.price);
  }, [hubType, hubVariant, hubRows]);

  const loadPrice = async () => {
    if (hasOptionsRef.current) return; // priced from the option picked from the price list
    const category: DeviceCategory = hubType === 'zigbee' ? 'zigbee_hub' : 'matter_hub';
    const protocol = hubType === 'zigbee' ? 'zigbee' : 'matter';
    const price = await devicePricesApi.getPrice(category, protocol, undefined, undefined);
    if (!hasOptionsRef.current) setUnitPrice(price);
  };

  // no hub in the price list yet: the old lookup by protocol is used
  useEffect(() => {
    loadPrice();
  }, [hubType, refreshKey, hubRows]);

  const handleAdd = async () => {
    try {
      const category: DeviceCategory = hubType === 'zigbee' ? 'zigbee_hub' : 'matter_hub';
      const fields = {
        category,
        room_id: roomId === 'unassigned' ? null : roomId,
        intercom_type: (hubVariant || undefined) as IntercomType | undefined,
        protocol: (hubType === 'zigbee' ? 'zigbee' : 'matter') as Protocol,
        quantity,
        unit_price: unitPrice > 0 ? unitPrice : (chosenOption?.price ?? 0),
        vat_rate: 0,
        // what the price list says about this hub, so the quotation shows which one it is
        brand: chosenOption ? (String(chosenOption.row.brand ?? '').trim() || undefined) : undefined,
        model: chosenOption ? (String(chosenOption.row.model ?? '').trim() || undefined) : undefined,
        device_name: chosenOption ? (String(chosenOption.row.device_name ?? '').trim() || undefined) : undefined
      };
      if (isEditMode) {
        // editing a quotation: rooms and devices live in the page until it is saved, so nothing goes to the database here
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: 'temp',
          ...fields,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        const newDevice = await devicesApi.create(fields);
        onDevicesChange([...devices, newDevice]);
      }
      setQuantity(1);
      toast({
        title: 'Success',
        description: `${chosenOption?.label ?? (hubType === 'zigbee' ? 'Zigbee Hub' : 'Matter Hub')} added successfully`
      });
    } catch (error) {
      console.error('Failed to add hub', error);
      toast({
        title: 'Error',
        description: `Failed to add hub${error instanceof Error && error.message ? `: ${error.message}` : ''}`,
        variant: 'destructive'
      });
    }
  };

  const handleUpdate = async (id: string, updates: Partial<Device>) => {
    try {
      if (isEditMode) {
        onDevicesChange(devices.map(d => d.id === id ? { ...d, ...updates } : d));
      } else {
        const updated = await devicesApi.update(id, updates);
        onDevicesChange(devices.map(d => d.id === id ? updated : d));
      }
      toast({
        title: 'Success',
        description: 'Hub updated successfully'
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to update hub',
        variant: 'destructive'
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      if (isEditMode) {
        onDevicesChange(devices.filter(d => d.id !== id));
      } else {
        await devicesApi.delete(id);
        onDevicesChange(devices.filter(d => d.id !== id));
      }
      toast({
        title: 'Success',
        description: 'Hub deleted successfully'
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to delete hub',
        variant: 'destructive'
      });
    }
  };

  const handleUpdateRoom = async (id: string, newRoomId: string) => {
    try {
      if (isEditMode) {
        const updatedDevices = devices.map(d => 
          d.id === id ? { ...d, room_id: newRoomId === 'unassigned' ? null : newRoomId } : d
        );
        onDevicesChange(updatedDevices);
      } else {
        const updated = await devicesApi.update(id, { room_id: newRoomId === 'unassigned' ? null : newRoomId });
        onDevicesChange(devices.map(d => d.id === id ? updated : d));
      }
      toast({
        title: 'Success',
        description: 'Room updated successfully.',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to update room.',
        variant: 'destructive'
      });
    }
  };

  const handleQuickAddDevice = async (type: 'zigbee' | 'matter') => {
    try {
      const category: DeviceCategory = type === 'zigbee' ? 'zigbee_hub' : 'matter_hub';
      const protocol = type === 'zigbee' ? 'zigbee' : 'matter';
      // the hub this tab is showing: the one chosen above when it belongs to this tab, else the first one of its kind
      const opt = hubOptions.find((o) => o.kind === type && o.variant === hubVariant) ?? hubOptions.find((o) => o.kind === type);
      const defaultPrice = opt ? opt.price : await devicePricesApi.getPrice(category, protocol);
      const extra = {
        intercom_type: (opt?.variant || undefined) as IntercomType | undefined,
        brand: opt ? (String(opt.row.brand ?? '').trim() || undefined) : undefined,
        model: opt ? (String(opt.row.model ?? '').trim() || undefined) : undefined,
        device_name: opt ? (String(opt.row.device_name ?? '').trim() || undefined) : undefined
      };

      if (isEditMode) {
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          
        room_id: null,
        category,
        protocol,
        quantity: 1,
        unit_price: defaultPrice,
        vat_rate: 0,
        ...extra,
          
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        const device = await devicesApi.create({
        room_id: null,
        category,
        protocol,
        quantity: 1,
        unit_price: defaultPrice,
        vat_rate: 0,
        ...extra
      });
        onDevicesChange([...devices, device]);
      }
      
      toast({
        title: 'Success',
        description: `${opt?.label ?? (type === 'zigbee' ? 'Zigbee Hub' : 'Matter Hub')} added successfully. You can now edit its details.`
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add device. Please try again.',
        variant: 'destructive'
      });
    }
  };

  const renderHubList = (hubList: Device[], title: string, hubType: 'zigbee' | 'matter') => (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{hubList.length} hub(s) configured</CardDescription>
          </div>
          <Button onClick={() => handleQuickAddDevice(hubType)} size="sm" variant="outline">
            <Plus className="h-4 w-4 mr-2" />
            Add Device
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {hubList.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No {title.toLowerCase()} added yet
          </div>
        ) : (
          <div className="space-y-3">
            {hubList.map(device => {
              const room = rooms.find(r => r.id === device.room_id);
              return (
                <Card key={device.id}>
                  <CardContent className="pt-6">
                    <p className="text-sm font-medium mb-3">
                      {[device.brand, device.device_name, device.model, device.intercom_type ? typeLabel(String(device.intercom_type)) : '']
                        .filter(Boolean).join(' · ') || (device.category === 'zigbee_hub' ? 'Zigbee Hub' : 'Matter Hub')}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
                      <div className="space-y-2">
                        <Label>Room</Label>
                        <Select
                          value={device.room_id || 'unassigned'}
                          onValueChange={(v) => handleUpdate(device.id, { room_id: v === 'unassigned' ? null : v })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="unassigned">Unassigned</SelectItem>
                            {rooms.map(r => (
                              <SelectItem key={r.id} value={r.id}>
                                {r.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label>Quantity</Label>
                        <Input
                          type="number"
                          min="1"
                          value={device.quantity}
                          onChange={(e) => handleUpdate(device.id, { quantity: Number.parseInt(e.target.value) || 1 })}
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Unit Price (EGP)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={device.unit_price}
                          onChange={(e) => handleUpdate(device.id, { unit_price: Number.parseFloat(e.target.value) || 0 })}
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Total</Label>
                        <div className="text-lg font-semibold text-primary">
                          EGP {(device.quantity * device.unit_price).toFixed(2)}
                        </div>
                      </div>

                      <div className="flex items-end">
                        <Button
                          variant="destructive"
                          size="icon"
                          onClick={() => handleDelete(device.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Add Hub</CardTitle>
          <CardDescription>Add Zigbee or Matter hubs for your smart home</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Hub Type</Label>
              <Select
                value={chosenOption?.value ?? (hubOptions.length ? '' : `${hubType}:${hubVariant}`)}
                onValueChange={(v: string) => {
                  const [kind, variant = ''] = v.split(':');
                  setHubType(kind as 'zigbee' | 'matter');
                  setHubVariant(variant);
                  if (hubOptions.length === 0) setUnitPrice(kind === 'zigbee' ? 80 : 90);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose a hub" />
                </SelectTrigger>
                <SelectContent>
                  {hubOptions.length === 0 ? (
                    <>
                      <SelectItem value="zigbee:">Zigbee Hub</SelectItem>
                      <SelectItem value="matter:">Matter Hub</SelectItem>
                    </>
                  ) : (
                    hubOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label} — EGP {o.price.toLocaleString()}</SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Room (Optional)</Label>
              <Select value={roomId} onValueChange={setRoomId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {rooms.map(r => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Quantity</Label>
              <Input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(Number.parseInt(e.target.value) || 1)}
              />
            </div>

            <div className="space-y-2">
              <Label>Unit Price (EGP)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={unitPrice}
                onChange={(e) => setUnitPrice(Number.parseFloat(e.target.value) || 0)}
              />
            </div>
          </div>

          <Button onClick={handleAdd} className="w-full">
            <Plus className="h-4 w-4 mr-2" />
            Add {chosenOption?.label ?? (hubType === 'zigbee' ? 'Zigbee Hub' : 'Matter Hub')}
          </Button>
        </CardContent>
      </Card>

      <Tabs defaultValue="zigbee" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="zigbee">Zigbee Hubs ({zigbeeHubs.length})</TabsTrigger>
          <TabsTrigger value="matter">Matter Hubs ({matterHubs.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="zigbee" className="mt-4">
          {renderHubList(zigbeeHubs, 'Zigbee Hubs', 'zigbee')}
        </TabsContent>
        <TabsContent value="matter" className="mt-4">
          {renderHubList(matterHubs, 'Matter Hubs', 'matter')}
        </TabsContent>
      </Tabs>
    </div>
  );
}
