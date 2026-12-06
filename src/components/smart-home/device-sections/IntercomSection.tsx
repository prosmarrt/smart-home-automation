import { useState, useEffect } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { devicesApi, devicePricesApi } from '@/db/api';
import type { Room, Device, Protocol, IntercomType, DevicePrice } from '@/types/types';
import { useDeviceTypes, typeLabel } from '@/hooks/useDeviceTypes';
import { useBrands } from '@/hooks/useBrands';
import { brandOfRow, brandOptionsFor } from '@/utils/brands';
import { typeOf } from '@/utils/priceSheetMap';

interface IntercomSectionProps {
  defaultProtocol?: Protocol;
  rooms: Room[];
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
}

// the protocols an intercom can have (the Protocol dropdown below); a global default like Zigbee is not one of them
const INTERCOM_PROTOCOLS: Protocol[] = ['wired', 'lan', 'wifi', 'knx'];
// intercom brands are not the switch brands (the list is managed in Pricing Management > Brands)
const DEFAULT_INTERCOM_BRANDS = ['Tuya', 'Hikvision', 'Dahua'];
// only used when the price list has no intercom row at all
const GENERIC_INTERCOM_TYPES = ['doorbell', 'indoor_station'];

export default function IntercomSection({ rooms, devices, onDevicesChange, defaultProtocol = 'wired', isEditMode = false }: IntercomSectionProps) {
  const [intercomType, setIntercomType] = useState<string>('doorbell'); // the Type of the picked row (camera_doorbell ...)
  const [intercomPick, setIntercomPick] = useState(''); // '' = nothing picked yet, else a price-list row id
  const [quantity, setQuantity] = useState<number>(1);
  const managedIntercomBrands = useBrands('intercom', DEFAULT_INTERCOM_BRANDS);
  const [brand, setBrand] = useState(''); // optional: picked here, not kept in the price sheet
  const [protocol, setProtocol] = useState<Protocol>(INTERCOM_PROTOCOLS.includes(defaultProtocol) ? defaultProtocol : 'wired');
  const [roomId, setRoomId] = useState<string>('unassigned');
  const [unitPrice, setUnitPrice] = useState(0);
  const { toast } = useToast();

  const intercomDevices = devices.filter(d => d.category === 'intercom');
  const { rows: priceRows } = useDeviceTypes('intercom');
  // Every intercom row he has, whatever category it landed in: a doorbell written as its own product in the sheet
  // ("Tuya_wireless_doorbell_solar_charger") becomes a custom device with Section intercom, not an "intercom" row,
  // so both kinds are offered here. Each entry is named from its own row.
  function intercomRowLabel(r: DevicePrice) {
    const b = brandOfRow(r);
    let name = String(r.device_name ?? '').trim() || typeLabel(typeOf(r) || String(r.intercom_type ?? '')) || 'Intercom';
    // "Tuya Wireless Doorbell" with brand Tuya: the brand is shown once, not twice
    if (b && name.toLowerCase().startsWith(b.toLowerCase() + ' ')) name = name.slice(b.length).trim();
    return [name, b, r.protocol ? String(r.protocol).toUpperCase() : ''].filter(Boolean).join(' · ');
  }
  const intercomRows = priceRows
    .filter((r) => Number(r.unit_price) > 0)
    .filter((r) => r.category === 'intercom' || (r.category === 'custom_device' && r.section === 'intercom'))
    .sort((a, b) => intercomRowLabel(a).localeCompare(intercomRowLabel(b)));
  const pickedIntercom = intercomRows.find((r) => r.id === intercomPick);
  // picking an entry sets its price, protocol, brand and Type, so the device carries the row it was priced from
  const pickIntercom = (id: string) => {
    setIntercomPick(id);
    const r = intercomRows.find((x) => x.id === id);
    if (!r) return;
    setUnitPrice(Number(r.unit_price));
    setBrand(brandOfRow(r));
    setIntercomType(typeOf(r) || String(r.intercom_type ?? ''));
    if (r.protocol && INTERCOM_PROTOCOLS.includes(r.protocol as Protocol)) setProtocol(r.protocol as Protocol);
  };
  // brands: the brands of his own intercom rows first, then the brands he keeps in Pricing Management > Brands
  const intercomBrands = brandOptionsFor(intercomRows, managedIntercomBrands, DEFAULT_INTERCOM_BRANDS);

  useEffect(() => {
    setProtocol(INTERCOM_PROTOCOLS.includes(defaultProtocol) ? defaultProtocol : 'wired');
  }, [defaultProtocol]);

  // the first row is picked for him, so the Type, price and protocol are always a real row from his list
  useEffect(() => {
    if (intercomRows.length === 0) return;
    if (intercomPick && intercomRows.some((r) => r.id === intercomPick)) return;
    pickIntercom(intercomRows[0].id);
  }, [intercomRows.map((r) => r.id).join('|')]);

  useEffect(() => {
    loadPrice();
  }, [intercomType, protocol, intercomPick]);

  const loadPrice = async () => {
    if (pickedIntercom) { setUnitPrice(Number(pickedIntercom.unit_price)); return; } // the price comes from the picked row
    const price = await devicePricesApi.getPrice('intercom', protocol, undefined, intercomType as IntercomType);
    setUnitPrice(price);
  };

  const handleAddIntercom = async () => {
    try {
      if (isEditMode) {
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          room_id: roomId === 'unassigned' ? null : roomId,
          category: 'intercom',
          protocol,
          intercom_type: intercomType as IntercomType,
          brand: brand.trim() || undefined,
          quantity,
          unit_price: unitPrice,
          vat_rate: 0,
          device_name: pickedIntercom ? (String(pickedIntercom.device_name ?? '').trim() || undefined) : undefined,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        const device = await devicesApi.create({
          room_id: roomId === 'unassigned' ? null : roomId,
          category: 'intercom',
          protocol,
          intercom_type: intercomType as IntercomType,
          brand: brand.trim() || undefined,
          quantity,
          unit_price: unitPrice,
          vat_rate: 0,
          device_name: pickedIntercom ? (String(pickedIntercom.device_name ?? '').trim() || undefined) : undefined
        });
        onDevicesChange([...devices, device]);
      }
      
      setQuantity(1);
      setRoomId('unassigned');
      setBrand('');
      
      toast({
        title: 'Success',
        description: `${typeLabel(intercomType)} added successfully.`
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add intercom device. Please try again.',
        variant: 'destructive'
      });
    }
  };

  const handleDeleteDevice = async (id: string) => {
    try {
      if (isEditMode) {
        onDevicesChange(devices.filter(d => d.id !== id));
        toast({
          title: 'Success',
          description: 'Device deleted successfully.'
        });
      } else {
        await devicesApi.delete(id);
        onDevicesChange(devices.filter(d => d.id !== id));
        toast({
          title: 'Success',
          description: 'Device deleted successfully.'
        });
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to delete device. Please try again.',
        variant: 'destructive'
      });
    }
  };

  const handleUpdateQuantity = async (id: string, newQuantity: number) => {
    if (newQuantity < 1) return;

    try {
      if (isEditMode) {
        const updatedDevices = devices.map(d => 
          d.id === id ? { ...d, quantity: newQuantity } : d
        );
        onDevicesChange(updatedDevices);
      } else {
        const updated = await devicesApi.update(id, { quantity: newQuantity });
        onDevicesChange(devices.map(d => d.id === id ? updated : d));
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to update quantity.',
        variant: 'destructive'
      });
    }
  };

  const handleUpdatePrice = async (id: string, newPrice: number) => {
    if (newPrice < 0) return;

    try {
      if (isEditMode) {
        const updatedDevices = devices.map(d => 
          d.id === id ? { ...d, unit_price: newPrice } : d
        );
        onDevicesChange(updatedDevices);
      } else {
        const updated = await devicesApi.update(id, { unit_price: newPrice });
        onDevicesChange(devices.map(d => d.id === id ? updated : d));
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to update price.',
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
        toast({
          title: 'Success',
          description: 'Room updated successfully.',
        });
      } else {
        const updated = await devicesApi.update(id, { room_id: newRoomId === 'unassigned' ? null : newRoomId });
        onDevicesChange(devices.map(d => d.id === id ? updated : d));
        toast({
          title: 'Success',
          description: 'Room updated successfully.',
        });
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to update room.',
        variant: 'destructive'
      });
    }
  };

  const handleQuickAddDevice = async () => {
    try {
      // the row he picked above (or the first row of his list): never a generic doorbell he does not have
      const row = pickedIntercom ?? intercomRows[0];
      const quickType = row ? (typeOf(row) || String(row.intercom_type ?? '')) : intercomType;
      const quickPrice = row ? Number(row.unit_price) : await devicePricesApi.getPrice('intercom', protocol, undefined, intercomType as IntercomType);
      const quickName = row ? (String(row.device_name ?? '').trim() || undefined) : undefined;

      if (isEditMode) {
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          room_id: null,
          category: 'intercom',
          protocol: protocol,
          quantity: 1,
          unit_price: quickPrice,
          vat_rate: 0,
          intercom_type: quickType as IntercomType,
          device_name: quickName,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        const device = await devicesApi.create({
          room_id: null,
          category: 'intercom',
          protocol: protocol,
          quantity: 1,
          unit_price: quickPrice,
          vat_rate: 0,
          intercom_type: quickType as IntercomType,
          device_name: quickName
        });
        onDevicesChange([...devices, device]);
      }
      
      toast({
        title: 'Success',
        description: 'Intercom device added successfully. You can now edit its details.'
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add device. Please try again.',
        variant: 'destructive'
      });
    }
  };

  const getIntercomTypeLabel = (type?: string) => {
    if (!type) return 'Intercom';
    return typeLabel(type);
  };

  return (
    <div className="space-y-6">
      {/* Add Intercom Form */}
      <Card>
        <CardHeader>
          <CardTitle>Add Intercom Device</CardTitle>
          <CardDescription>Add a doorbell, indoor station, intercom kit or any intercom type from your price list</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
            <div className="space-y-2">
              <Label>Intercom Type</Label>
              {intercomRows.length > 0 ? (
                <>
                  <Select value={intercomPick} onValueChange={pickIntercom}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select the intercom..." />
                    </SelectTrigger>
                    <SelectContent>
                      {intercomRows.map((r) => (
                        <SelectItem key={r.id} value={r.id}>{intercomRowLabel(r)} — EGP {Number(r.unit_price).toLocaleString()}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              ) : (
                <>
                  <Select value={intercomType} onValueChange={(v: string) => setIntercomType(v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {GENERIC_INTERCOM_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>{typeLabel(t)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">No intercom row in your price list.</p>
                </>
              )}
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
              <Label>Protocol</Label>
              <Select value={protocol} onValueChange={(v: Protocol) => setProtocol(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="wired">Wired</SelectItem>
                  <SelectItem value="lan">LAN</SelectItem>
                  <SelectItem value="wifi">Wi-Fi</SelectItem>
                    <SelectItem value="knx">KNX (Wired)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Brand (Optional)</Label>
              <Select value={brand || 'none'} onValueChange={(v: string) => setBrand(v === 'none' ? '' : v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {intercomBrands.map((b) => (
                    <SelectItem key={b} value={b}>{b}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Room (Optional)</Label>
              <Select value={roomId} onValueChange={setRoomId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select room" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {rooms.map(room => (
                    <SelectItem key={room.id} value={room.id}>{room.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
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

          <Button onClick={handleAddIntercom} className="w-full md:w-auto">
            <Plus className="h-4 w-4 mr-2" />
            Add {getIntercomTypeLabel(intercomType)}
          </Button>
        </CardContent>
      </Card>

      {/* Intercom Devices List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Your Intercom Devices</CardTitle>
              <CardDescription>{intercomDevices.length} intercom device{intercomDevices.length !== 1 ? 's' : ''}</CardDescription>
            </div>
            <Button onClick={handleQuickAddDevice} size="sm" variant="outline">
              <Plus className="h-4 w-4 mr-2" />
              Add Device
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {intercomDevices.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No intercom devices added yet. Add your first device above!
            </div>
          ) : (
            <div className="space-y-3">
              {intercomDevices.map(device => (
                <div key={device.id} className="p-4 border border-border rounded-lg bg-card">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-center">
                    <div className="xl:col-span-2">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-chart-4/10 flex items-center justify-center">
                          <span className="text-chart-4 font-semibold">{device.quantity}</span>
                        </div>
                        <div>
                          <h4 className="font-semibold text-foreground">{device.device_name ? typeLabel(device.device_name) : getIntercomTypeLabel(device.intercom_type)}</h4>
                          <p className="text-sm text-muted-foreground">
                            {[device.brand, device.protocol?.toUpperCase(), rooms.find(r => r.id === device.room_id)?.name || 'Unassigned'].filter(Boolean).join(' • ')}
                          </p>
                        </div>
                      </div>
                    </div>
                    
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Quantity</Label>
                      <div className="flex items-center gap-2">
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => handleUpdateQuantity(device.id, device.quantity - 1)}
                          disabled={device.quantity <= 1}
                        >
                          -
                        </Button>
                        <span className="w-12 text-center font-medium">{device.quantity}</span>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => handleUpdateQuantity(device.id, device.quantity + 1)}
                        >
                          +
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Unit Price (EGP)</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={device.unit_price}
                        onChange={(e) => handleUpdatePrice(device.id, Number.parseFloat(e.target.value) || 0)}
                        className="w-full"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Total</Label>
                        <div className="text-lg font-semibold text-primary">
                          EGP {(device.quantity * device.unit_price).toFixed(2)}
                        </div>
                      </div>
                      <Button size="icon" variant="ghost" onClick={() => handleDeleteDevice(device.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>

                  {/* Room Assignment */}
                  <div className="pt-3 border-t border-border">
                    <div className="flex items-center gap-2">
                      <Label className="text-sm text-muted-foreground min-w-[60px]">Room:</Label>
                      <Select
                        value={device.room_id || 'unassigned'}
                        onValueChange={(value) => handleUpdateRoom(device.id, value)}
                      >
                        <SelectTrigger className="h-8 w-[200px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unassigned">Unassigned</SelectItem>
                          {rooms.map(room => (
                            <SelectItem key={room.id} value={room.id}>
                              {room.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
