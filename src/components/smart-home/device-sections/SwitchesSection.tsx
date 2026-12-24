import { useBrands } from '@/hooks/useBrands';
import { withExtraBrands } from '@/utils/deviceBrands';
import { brandOptionsFor, rowIsBrand, withDeviceBrand } from '@/utils/brands';
import { useState, useEffect } from 'react';
import { Plus, Trash2, Edit2, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ModelAutocomplete } from '@/components/ui/model-autocomplete';
import { useToast } from '@/hooks/use-toast';
import { devicesApi, devicePricesApi } from '@/db/api';
import type { Room, Device, Protocol, SwitchGang, DeviceCategory, IntercomType, DevicePrice } from '@/types/types';
import { useDeviceTypes, typeLabel } from '@/hooks/useDeviceTypes';
import { useSheetProducts } from '@/hooks/useSheetProducts';
import { findPrice } from '@/utils/priceResolver';
import DeviceTypeSelect from './DeviceTypeSelect';
import { useCategoryLabels } from '@/hooks/useCategoryLabels';
import { useOptionPrices } from '@/hooks/useOptionPrices';


// The Brand dropdown lists every brand the app knows for light switches (his own rows add to it, and "Other" is last).
const KNOWN_SWITCH_BRANDS = withExtraBrands([
  'Aqara',
  'Sonoff',
  'Tuya',
  'Shelly',
  'Xiaomi',
  'TP-Link',
  'Philips Hue',
  'Legrand',
  'Schneider Electric',
  'Other',
]);

interface SwitchesSectionProps {
  rooms: Room[];
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  defaultProtocol?: Protocol;
  isEditMode?: boolean;
  refreshKey?: number;
}

export default function SwitchesSection({ rooms, devices, onDevicesChange, defaultProtocol = 'zigbee', isEditMode = false, refreshKey = 0 }: SwitchesSectionProps) {
  // 'mini' | 'touch' | 'x:<product>' (a switch family from the price sheet, e.g. Mechanical Smart Switch)
  const [switchType, setSwitchType] = useState<string>('mini');
  const { getLabel } = useCategoryLabels();
  const [gang, setGang] = useState<SwitchGang>('1');
  const [protocol, setProtocol] = useState<Protocol>(defaultProtocol);
  const [roomId, setRoomId] = useState<string>('unassigned');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [brand, setBrand] = useState('none');
  const [model, setModel] = useState('');
  const [description, setDescription] = useState('');
  const [deviceType, setDeviceType] = useState(''); // flat / concave ... from the price list
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const { toast } = useToast();

  const GANGS: SwitchGang[] = ['1','2','3','4','5','6','7','8'];

  // One map from the Switch Type dropdown to the price category. Every place in this section that needs
  // the category reads it here, so a type can never be offered without its category being priced and
  // saved, and a category can never exist in the price list without a way to reach it.
  const SWITCH_TYPE_CATEGORY: Record<string, DeviceCategory> = {
    mini: 'mini_switch',
    touch: 'touch_switch',
    mechanical: 'mechanical_switch',
    mechanical_shutter: 'mechanical_shutter_switch',
  };
  // the saved category label may carry a gang ("Touch Light Switch 1 Gang"); the gang has its own dropdown
  const plainLabel = (text: string) => text.replace(/\s*[-–]?\s*(?:\d+|one|two|three|four)\s*(?:g|gang)\b/gi, '').trim();
  const categoryForType = (type: string): DeviceCategory => SWITCH_TYPE_CATEGORY[type] ?? 'touch_switch';

  // The Switch Type list is the four built-in types, then the switch families that come from his price
  // sheet. A family whose name is already one of the built-in types is the same switch offered twice, so
  // it is not listed: the built-in entry is the one that writes the name onto the line and prices from
  // the category. Families with no built-in type (the Scene versions, the Smart Dimmer) are listed.
  const builtinTypeNames = new Set(
    Object.values(SWITCH_TYPE_CATEGORY).map((c) => plainLabel(getLabel(c)).trim().toLowerCase()),
  );
  const sheet = useSheetProducts('switches', refreshKey);
  const familyKey = switchType.startsWith('x:') ? switchType.slice(2) : '';
  const familyName = familyKey ? sheet.nameOf(familyKey) : '';
  const category: DeviceCategory = familyKey ? 'custom_device' : categoryForType(switchType);
  const { types: builtinTypes, rows: priceRows } = useDeviceTypes(category, protocol, gang, refreshKey);
  const chosenBrand = brand === 'none' ? '' : brand;
  const switchRows = priceRows.filter((r) => Object.values(SWITCH_TYPE_CATEGORY).includes(r.category as DeviceCategory));
  // the rows of the product being added: a built-in switch line, or a switch family that came from the sheet
  const productRows: DevicePrice[] = familyKey ? sheet.rowsOf(familyKey) : switchRows.filter((r) => r.category === category);
  // the Type list follows the brand: with a brand picked, only the types his own price list has for that brand are offered
  const brandRows = chosenBrand ? productRows.filter((r) => rowIsBrand(r, chosenBrand) && Number(r.unit_price) > 0) : [];
  const brandHasNoRows = !!chosenBrand && brandRows.length === 0;
  const typesForBrand = (types: string[]) => {
    if (!chosenBrand) return types;
    if (brandHasNoRows) return []; // he has no row of this brand: the Type list is empty and the screen says why
    const offered = new Set(brandRows.map((r) => String(r.intercom_type)).filter(Boolean));
    return types.filter((t) => offered.has(t));
  };
  const availableTypes = typesForBrand(familyKey ? sheet.typesOf(familyKey, protocol, gang) : builtinTypes);
  // the price of the picked type comes from his row for this brand, when he has one
  const priceScope: DevicePrice[] = chosenBrand && brandRows.length > 0 ? brandRows : priceRows;
  const { fmtFor } = useOptionPrices(
    GANGS.map(g => ({ category, protocol, gang: g })),
    [switchType, protocol, refreshKey]
  );



  // price hint next to each gang option
  const hint = (g: SwitchGang): string | null => {
    if (!familyKey) return fmtFor(category, protocol, g);
    const p = sheet.priceOf(familyKey, protocol, g, deviceType);
    return p > 0 ? `EGP ${p.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : null;
  };

  // The Brand dropdown is the full list: every brand the app knows, the brands in Pricing Management > Brands, and any
  // brand his own price rows carry (one spelling each, "Other" last). Picking one narrows the Type list to his rows.
  const managedSwitchBrands = useBrands('switches', KNOWN_SWITCH_BRANDS);
  const switchBrands = brandOptionsFor([...switchRows, ...sheet.rows], managedSwitchBrands, KNOWN_SWITCH_BRANDS);

  // built-in switches + the switch families that come from the price sheet (matched by their name)
  const visibleFamilies = sheet.products.filter((p) => !builtinTypeNames.has(p.name.trim().toLowerCase()));
  const familyNames = new Set(sheet.products.map((p) => p.key));
  const switchDevices = devices.filter(d => 
    (Object.values(SWITCH_TYPE_CATEGORY) as string[]).includes(String(d.category)) ||
    (d.category === 'custom_device' && familyNames.has(String(d.custom_name ?? '').trim().toLowerCase()))
  );

  useEffect(() => {
    setProtocol(defaultProtocol || 'zigbee');
  }, [defaultProtocol]);

  // a type that does not exist for the new product / protocol / gang is dropped
  useEffect(() => {
    if (deviceType && !availableTypes.includes(deviceType)) setDeviceType('');
  }, [availableTypes, deviceType]);

  useEffect(() => {
    loadPrice();
  }, [switchType, gang, protocol, brand, refreshKey, deviceType, priceRows, sheet.rows]);

  const loadPrice = async () => {
    if (familyKey) {
      setUnitPrice(sheet.priceOf(familyKey, protocol, gang, deviceType));
      return;
    }
    const category: DeviceCategory = categoryForType(switchType);

    if (deviceType) {
      setUnitPrice(findPrice(priceScope, { category, protocol, gang, intercom_type: deviceType }));
      return;
    }
    const price = await devicePricesApi.getPrice(category, protocol, gang, undefined, chosenBrand || undefined);
    setUnitPrice(price);
  };

  const handleAddSwitch = async () => {
    if (quantity < 1) {
      toast({
        title: 'Validation Error',
        description: 'Quantity must be at least 1.',
        variant: 'destructive'
      });
      return;
    }

    if (unitPrice < 0) {
      toast({
        title: 'Validation Error',
        description: 'Unit price cannot be negative.',
        variant: 'destructive'
      });
      return;
    }

    try {
      const category: DeviceCategory = familyKey ? 'custom_device' : categoryForType(switchType);
      
      if (isEditMode) {
        // In edit mode, create device object without API call
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          room_id: roomId === 'unassigned' ? null : roomId,
          category,
          protocol,
          quantity,
          unit_price: unitPrice,
          vat_rate: 0,
          gang,
          intercom_type: (deviceType || undefined) as IntercomType | undefined,
          // The line carries its item name, not just its category: the installation rules are pinned to
          // the name, so a nameless line matches none of them and prices installation at nothing.
          custom_name: familyKey ? familyName : undefined,
          device_name: familyKey ? undefined : plainLabel(getLabel(category)),
          brand: (brand && brand !== 'none') ? brand : undefined,
          model: model || undefined,
          custom_description: description || undefined,
          
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        // Normal mode: create in database
        const device = await devicesApi.create({
          room_id: roomId === 'unassigned' ? null : roomId,
          category,
          protocol,
          quantity,
          unit_price: unitPrice,
          vat_rate: 0,
          gang,
          intercom_type: (deviceType || undefined) as IntercomType | undefined,
          ...(familyKey ? { custom_name: familyName } : { device_name: plainLabel(getLabel(category)) }),
          brand: (brand && brand !== 'none') ? brand : undefined,
          model: model || undefined,
          custom_description: description || undefined
        });
        onDevicesChange([...devices, device]);
      }
      
      setQuantity(1);
      setRoomId('unassigned');
      setUnitPrice(0);
      setBrand('none');
      setModel('');
      setDescription('');
      setDeviceType('');
      
      const deviceName = familyKey ? familyName : plainLabel(getLabel(category));
      
      toast({
        title: 'Success',
        description: `${deviceName} added successfully.`
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add device. Please try again.',
        variant: 'destructive'
      });
    }
  };

  const handleDeleteDevice = async (id: string) => {
    try {
      if (isEditMode) {
        // In edit mode, remove from array directly without API call
        onDevicesChange(devices.filter(d => d.id !== id));
        toast({
          title: 'Success',
          description: 'Device deleted successfully.'
        });
      } else {
        // Normal mode: delete from database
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
        // In edit mode, update the array directly without API call
        const updatedDevices = devices.map(d => 
          d.id === id ? { ...d, quantity: newQuantity } : d
        );
        onDevicesChange(updatedDevices);
      } else {
        // Normal mode: update in database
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

  const handleUpdateRoom = async (id: string, newRoomId: string) => {
    try {
      if (isEditMode) {
        // In edit mode, update the array directly without API call
        const updatedDevices = devices.map(d => 
          d.id === id ? { ...d, room_id: newRoomId === 'unassigned' ? null : newRoomId } : d
        );
        onDevicesChange(updatedDevices);
        toast({
          title: 'Success',
          description: 'Room updated successfully.',
        });
      } else {
        // Normal mode: update in database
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

  const startEditing = (device: Device) => {
    setEditingId(device.id);
    setEditingName(device.device_name || '');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingName('');
  };

  const saveDeviceName = async (deviceId: string) => {
    try {
      if (isEditMode) {
        // In edit mode, update the array directly without API call
        const updatedDevices = devices.map(d => 
          d.id === deviceId ? { ...d, device_name: editingName || undefined } : d
        );
        onDevicesChange(updatedDevices);
        toast({
          title: 'Success',
          description: 'Device name updated successfully.',
        });
      } else {
        // Normal mode: update in database
        const updated = await devicesApi.update(deviceId, { device_name: editingName || undefined });
        onDevicesChange(devices.map(d => d.id === deviceId ? updated : d));
        toast({
          title: 'Success',
          description: 'Device name updated successfully.',
        });
      }
      setEditingId(null);
      setEditingName('');
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to update device name.',
        variant: 'destructive'
      });
    }
  };

  const handleQuickAddDevice = async () => {
    try {
      // Get default price for mini switch 1 gang with current protocol
      const defaultPrice = await devicePricesApi.getPrice('mini_switch', protocol, '1');

      if (isEditMode) {
        // In edit mode, create device object without API call
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          room_id: null,
          category: 'mini_switch',
          protocol: protocol,
          quantity: 1,
          unit_price: defaultPrice,
          vat_rate: 0,
          gang: '1',
          device_name: undefined,
          
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        // Normal mode: create in database
        const device = await devicesApi.create({
          room_id: null,
          category: 'mini_switch',
          protocol: protocol,
          quantity: 1,
          unit_price: defaultPrice,
          vat_rate: 0,
          gang: '1'
        });
        onDevicesChange([...devices, device]);
      }
      
      toast({
        title: 'Success',
        description: 'Mini Light Switch added successfully. You can now edit its details.'
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add device. Please try again.',
        variant: 'destructive'
      });
    }
  };

  const getSwitchLabel = (device: Device) => {
    if (device.category === 'custom_device') return device.custom_name || 'Switch';
    if (device.category === 'mechanical_switch') return getLabel('mechanical_switch');
    if (device.category === 'mechanical_shutter_switch') return getLabel('mechanical_shutter_switch');
    const isMini = device.category === 'mini_switch' || device.category === 'mini_shutter_switch';
    const type = isMini ? 'Mini Light' : 'Touch Light';
    return `${type} Switch`; // gang and type are shown on the line below, not in the name
  };

  return (
    <div className="space-y-6">
      {/* Add Switch Form */}
      <Card>
        <CardHeader>
          <CardTitle>Add Switch</CardTitle>
          <CardDescription>Configure and add a new smart switch</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Switch Type</Label>
              <Select value={switchType} onValueChange={(v: any) => setSwitchType(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mini">{plainLabel(getLabel('mini_switch'))}</SelectItem>
                  <SelectItem value="touch">{plainLabel(getLabel('touch_switch'))}</SelectItem>
                  <SelectItem value="mechanical">{plainLabel(getLabel('mechanical_switch'))}</SelectItem>
                  <SelectItem value="mechanical_shutter">{plainLabel(getLabel('mechanical_shutter_switch'))}</SelectItem>
                  {visibleFamilies.map((p) => (
                    <SelectItem key={p.key} value={`x:${p.key}`}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Gang Configuration</Label>
              <Select value={gang} onValueChange={(v: SwitchGang) => setGang(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                   <SelectItem value="1">{`1 Gang${hint('1') ? ` — ${hint('1')}` : ''}`}</SelectItem>
                   <SelectItem value="2">{`2 Gang${hint('2') ? ` — ${hint('2')}` : ''}`}</SelectItem>
                   <SelectItem value="3">{`3 Gang${hint('3') ? ` — ${hint('3')}` : ''}`}</SelectItem>
                   <SelectItem value="4">{`4 Gang${hint('4') ? ` — ${hint('4')}` : ''}`}</SelectItem>
                   <SelectItem value="5">{`5 Gang${hint('5') ? ` — ${hint('5')}` : ''}`}</SelectItem>
                   <SelectItem value="6">{`6 Gang${hint('6') ? ` — ${hint('6')}` : ''}`}</SelectItem>
                   <SelectItem value="7">{`7 Gang${hint('7') ? ` — ${hint('7')}` : ''}`}</SelectItem>
                   <SelectItem value="8">{`8 Gang${hint('8') ? ` — ${hint('8')}` : ''}`}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Protocol <span className="text-xs text-muted-foreground">(Override if needed)</span></Label>
              <Select value={protocol} onValueChange={(v: Protocol) => setProtocol(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="zigbee">Zigbee</SelectItem>
                  <SelectItem value="matter">Matter</SelectItem>
                  <SelectItem value="wifi">Wi-Fi</SelectItem>
                  <SelectItem value="knx">KNX (Wired)</SelectItem>
                  <SelectItem value="wired">Wired</SelectItem>
                  <SelectItem value="lan">LAN</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {brandHasNoRows ? (
              <div className="space-y-2">
                <Label>Type</Label>
                <p className="text-sm text-muted-foreground">
                  No {chosenBrand} {familyKey ? familyName : plainLabel(getLabel(category))} in your price list. Add it to the sheet and re-import, or pick another brand.
                </p>
              </div>
            ) : (
              <DeviceTypeSelect types={availableTypes} value={deviceType} onChange={setDeviceType} />
            )}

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

            <div className="space-y-2">
              <Label>Brand (Optional)</Label>
              <Select value={brand} onValueChange={setBrand}>
                <SelectTrigger>
                  <SelectValue placeholder="Select brand" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {switchBrands.map(b => (
                    <SelectItem key={b} value={b}>{b}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Model # (Optional)</Label>
              <ModelAutocomplete
                value={model}
                onChange={setModel}
                category={familyKey ? 'mini_switch' : categoryForType(switchType)}
                brand={brand}
                placeholder="Enter or select model number"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Description / Notes (Optional)</Label>
            <Textarea
              placeholder="Add any additional details or specifications..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="resize-none"
            />
          </div>

          <Button onClick={handleAddSwitch} className="w-full md:w-auto">
            <Plus className="h-4 w-4 mr-2" />
            Add Switch
          </Button>
        </CardContent>
      </Card>

      {/* Switches List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Your Switches</CardTitle>
              <CardDescription>{switchDevices.length} switch configurations</CardDescription>
            </div>
            <Button onClick={handleQuickAddDevice} size="sm" variant="outline">
              <Plus className="h-4 w-4 mr-2" />
              Add Device
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {switchDevices.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No switches added yet. Add your first switch above!
            </div>
          ) : (
            <div className="space-y-3">
              {switchDevices.map(device => (
                <div key={device.id} className="p-4 border border-border rounded-lg bg-card space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        <span className="text-primary font-semibold">{device.quantity}</span>
                      </div>
                      <div className="flex-1">
                        {editingId === device.id ? (
                          <div className="flex items-center gap-2">
                            <Input
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              placeholder="Enter device name"
                              className="h-8"
                            />
                            <Button size="sm" variant="ghost" onClick={() => saveDeviceName(device.id)}>
                              <Check className="w-4 h-4" />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={cancelEditing}>
                              <X className="w-4 h-4" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-foreground">
                              {withDeviceBrand(device, device.device_name || getSwitchLabel(device))}
                            </h4>
                            <Button size="sm" variant="ghost" onClick={() => startEditing(device)}>
                              <Edit2 className="w-3 h-3" />
                            </Button>
                          </div>
                        )}
                        <p className="text-sm text-muted-foreground">
                          {[
                            device.gang ? `${device.gang} Gang` : '',
                            device.intercom_type ? typeLabel(device.intercom_type) : '',
                            device.protocol?.toUpperCase(),
                          ].filter(Boolean).join(' • ')} • EGP {device.unit_price.toFixed(2)} each
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Total</p>
                        <p className="font-bold text-primary">EGP {(device.quantity * device.unit_price).toFixed(2)}</p>
                      </div>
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
                      <Button size="icon" variant="ghost" onClick={() => handleDeleteDevice(device.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-sm text-muted-foreground min-w-[80px]">Assigned Room:</Label>
                    <Select 
                      value={device.room_id || 'unassigned'} 
                      onValueChange={(value) => handleUpdateRoom(device.id, value)}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {rooms.map(room => (
                          <SelectItem key={room.id} value={room.id}>{room.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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

