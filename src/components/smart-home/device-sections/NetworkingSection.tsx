import { useState, useEffect } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { devicesApi, devicePricesApi } from '@/db/api';
import type { Room, Device, DevicePrice, Protocol, DeviceCategory, IntercomType } from '@/types/types';
import { useOptionPrices } from '@/hooks/useOptionPrices';
import { brandOfRow, brandOptionsFor, brandsFromRows, rowIsBrand } from '@/utils/brands';
import { brandKey, canonicalBrand } from '@/utils/priceSheetMap';

interface NetworkingSectionProps {
  defaultProtocol?: Protocol;
  rooms: Room[];
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
  refreshKey?: number;
}

const OTHER_BRAND = '__other__';
const NO_AP_MODEL = '__no_model__'; // the generic access point row: no model, priced access_point + lan
const BASE_BRANDS = ['TP-Link', 'Cisco', 'D-Link', 'Tenda', 'Mercusys', 'Ubiquiti', 'MikroTik', 'Ruijie', 'Hikvision'];

export default function NetworkingSection({ rooms, devices, onDevicesChange, defaultProtocol = 'lan', isEditMode = false, refreshKey = 0 }: NetworkingSectionProps) {
  const [deviceType, setDeviceType] = useState<'access_point' | 'mesh_wifi' | 'network_switch' | 'cat6_cable' | 'bracket' | 'networking'>('access_point');
  const protocol: Protocol = 'lan'; // Network devices are wired by default
  const [roomId, setRoomId] = useState<string>('unassigned');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [meshModel, setMeshModel] = useState('');
  const [brandSel, setBrandSel] = useState(''); // '' = none, OTHER_BRAND = typed below, else a brand name
  const [brandOther, setBrandOther] = useState('');
  const [meshPick, setMeshPick] = useState(''); // '' = nothing yet, 'custom' = my own brand and price, else a price-list row id
  const [priceRows, setPriceRows] = useState<DevicePrice[]>([]);
  const [accessPointModel, setAccessPointModel] = useState('');
  const [apPick, setApPick] = useState<string>(NO_AP_MODEL); // NO_AP_MODEL = generic price, else a price-list row id
  const [switchPick, setSwitchPick] = useState(''); // '' = nothing yet, 'custom' = my own ports and price, else a price-list row id
  const [switchPorts, setSwitchPorts] = useState('8');
  const { toast } = useToast();

  const { fmtFor } = useOptionPrices([
    { category: 'access_point', protocol: 'lan' },
    { category: 'mesh_wifi', protocol: 'lan' },
    { category: 'cat6_cable' },
    { category: 'bracket' },
    { category: 'networking', protocol: 'lan' },
  ], [refreshKey]);

  // meters of a cable: cables added by the old Cables tab keep their length in cable_length (quantity 1); new ones use the quantity
  const metersOf = (d: Device) => (d.category === 'cat6_cable' && d.cable_length ? d.cable_length : d.quantity);

  const networkingDevices = devices.filter(d => 
    d.category === 'access_point' || d.category === 'mesh_wifi' || d.category === 'network_switch' ||
    d.category === 'cat6_cable' || d.category === 'bracket' ||
    d.category === 'networking'
  );

  useEffect(() => {
    loadPrice();
  }, [deviceType, refreshKey]);

  // the whole price list, so every mesh system in it is offered in the Mesh dropdown
  useEffect(() => {
    let live = true;
    devicePricesApi.getAll().then((all) => { if (live) setPriceRows(all); }).catch(() => { if (live) setPriceRows([]); });
    return () => { live = false; };
  }, [refreshKey]);

  // every mesh system in the price list is offered: add one to the list and it is in the dropdown.
  // A mesh model that was added to the price list under its own name (a custom product, not a mesh_wifi row) is listed too.
  const isMeshRow = (r: DevicePrice) =>
    r.category === 'mesh_wifi' ||
    (r.category === 'custom_device' && /mesh|deco/i.test(`${r.device_name ?? ''} ${r.model ?? ''}`));
  const meshOptions = priceRows
    .filter((r) => isMeshRow(r) && Number(r.unit_price) > 0)
    .sort((a, b) => Number(a.unit_price) - Number(b.unit_price));
  const meshLabel = (r: DevicePrice) => {
    const name = String(r.device_name ?? '').trim() || String(r.model ?? '').trim() || 'Mesh Wi-Fi';
    const brand = brandOfRow(r);
    return brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  };
  const pickedMesh = meshOptions.find((r) => r.id === meshPick);

  // every access point in the price list that has a model is offered, with its model, brand and price.
  // The row with no model is the generic access point price, which the device type already used.
  const apModelOf = (r: DevicePrice) => {
    const name = String(r.device_name ?? r.model ?? '').trim();
    const brand = brandOfRow(r);
    if (brand && name.toLowerCase().startsWith(brand.toLowerCase())) {
      const rest = name.slice(brand.length).replace(/^[\s/,-]+/, '').trim();
      if (rest) return rest; // "Tenda AP i24" with brand Tenda is the model "AP i24"
    }
    return name;
  };
  const apLabel = (r: DevicePrice) => {
    const name = String(r.device_name ?? r.model ?? '').trim() || 'Access Point';
    const brand = brandOfRow(r);
    return brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  };
  const apOptions = priceRows
    .filter((r) => r.category === 'access_point' && Number(r.unit_price) > 0 && apModelOf(r))
    .sort((a, b) => apLabel(a).localeCompare(apLabel(b)));
  const pickedAp = apOptions.find((r) => r.id === apPick);
  // the generic access point row (no model): the price the Access Point device type always used
  const genericApPrice = (() => {
    const rows = priceRows.filter((r) =>
      r.category === 'access_point' && !apModelOf(r) && Number(r.unit_price) > 0 && (!r.protocol || r.protocol === 'lan'));
    const newest = [...rows].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))[0];
    return newest ? Number(newest.unit_price) : 0;
  })();
  const pickAccessPoint = (id: string) => {
    setApPick(id);
    if (id === NO_AP_MODEL) { setUnitPrice(genericApPrice); return; }
    const r = apOptions.find((x) => x.id === id);
    if (!r) return;
    setUnitPrice(Number(r.unit_price));
    setAccessPointModel(apModelOf(r));
    presetBrand(r.brand);
  };

  // brands come from the price list: the brands of the rows of the product being added (access point, switch or mesh).
  // The fixed list is only a fallback when the price list has no row with a brand for this product.
  const rowBrandOf = (r: DevicePrice) => brandOfRow(r);
  const typeRows: DevicePrice[] =
    deviceType === 'access_point' ? priceRows.filter((r) => r.category === 'access_point' && Number(r.unit_price) > 0 && apModelOf(r))
    : deviceType === 'network_switch' ? priceRows.filter((r) => r.category === 'network_switch' && Number(r.unit_price) > 0)
    : deviceType === 'mesh_wifi' ? priceRows.filter((r) => isMeshRow(r) && Number(r.unit_price) > 0)
    : priceRows.filter((r) => ['network_switch', 'access_point', 'mesh_wifi', 'networking'].includes(r.category));
  // The Brand dropdown is the full list of network brands plus any brand his own rows carry: it never depends on the
  // sheet, so every brand is there before he re-imports anything. One entry per brand, however the sheet spells it.
  const brandOptions = (() => {
    const seen = new Map<string, string>();
    [...BASE_BRANDS, ...brandsFromRows(typeRows)].forEach((b) => {
      const c = canonicalBrand(b);
      if (c && !seen.has(brandKey(c))) seen.set(brandKey(c), c);
    });
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  })();
  const chosenBrand = brandSel === OTHER_BRAND ? brandOther.trim() : brandSel;
  // picking a price-list row preselects its brand; the user can still change it
  const presetBrand = (raw: unknown) => {
    const b = brandOfRow({ brand: raw });
    if (!b) { setBrandSel(''); setBrandOther(''); return; }
    const hit = brandOptions.find((x) => rowIsBrand({ brand: x }, b));
    if (hit) { setBrandSel(hit); setBrandOther(''); } else { setBrandSel(OTHER_BRAND); setBrandOther(b); }
  };

  // cascade: once a brand is chosen, the model dropdowns list only that brand's rows
  const brandMatches = (r: DevicePrice) => rowIsBrand(r, chosenBrand);
  // every network switch in the price list is offered, with its port count, brand and price
  const switchOptions = priceRows
    .filter((r) => r.category === 'network_switch' && Number(r.unit_price) > 0 && brandMatches(r))
    .sort((a, b) => (Number(a.switch_ports) || 0) - (Number(b.switch_ports) || 0) || Number(a.unit_price) - Number(b.unit_price));
  const switchLabel = (r: DevicePrice) =>
    [r.switch_ports ? `${r.switch_ports}-Port` : '', r.switch_type === 'poe' ? 'PoE' : '', rowBrandOf(r), 'Network Switch']
      .filter(Boolean).join(' ');
  const pickedSwitch = switchOptions.find((r) => r.id === switchPick);
  const pickSwitch = (id: string) => {
    setSwitchPick(id);
    if (id === 'custom') { setUnitPrice(0); return; }
    const r = switchOptions.find((x) => x.id === id);
    if (!r) return;
    setUnitPrice(Number(r.unit_price));
    if (r.switch_ports) setSwitchPorts(String(r.switch_ports));
    presetBrand(r.brand);
  };

  const pickMesh = (id: string) => {
    setMeshPick(id);
    if (id === 'custom') { setUnitPrice(0); return; }
    const r = meshOptions.find((x) => x.id === id);
    if (!r) return;
    setUnitPrice(Number(r.unit_price));
    setMeshModel(String(r.device_name ?? r.model ?? '').trim());
    presetBrand(r.brand);
  };

  useEffect(() => {
    setMeshPick('');
    setSwitchPick('');
    setApPick(NO_AP_MODEL);
    setAccessPointModel('');
    // a brand picked for one product (a mesh brand) must not filter the next product's list to nothing
    setBrandSel('');
    setBrandOther('');
  }, [deviceType]);

  // the generic access point price is the row with no model, not the newest access point row (which may be a model)
  useEffect(() => {
    if (deviceType !== 'access_point' || apPick !== NO_AP_MODEL) return;
    if (!priceRows.some((r) => r.category === 'access_point')) return; // the price list has not loaded yet
    setUnitPrice(genericApPrice);
  }, [deviceType, apPick, genericApPrice, priceRows]);

  const loadPrice = async () => {
    if (deviceType === 'mesh_wifi' || deviceType === 'network_switch') return; // priced by the mesh picked from the price list, or typed by hand
    const category: DeviceCategory = deviceType;
    const needsProtocol = !['cat6_cable', 'bracket'].includes(deviceType);
    const price = await devicePricesApi.getPrice(category, needsProtocol ? protocol : undefined, undefined, undefined);
    setUnitPrice(price);
  };

  const handleAddDevice = async () => {
    if (quantity < 1) {
      toast({
        title: 'Validation Error',
        description: 'Quantity must be at least 1.',
        variant: 'destructive'
      });
      return;
    }

    if (deviceType === 'mesh_wifi' && !meshPick) {
      toast({
        title: 'Choose a mesh system',
        description: 'Pick one from the price list, or choose Custom and enter your own brand and price.',
        variant: 'destructive'
      });
      return;
    }
    if (deviceType === 'mesh_wifi' && meshPick === 'custom' && !meshModel.trim()) {
      toast({
        title: 'Validation Error',
        description: 'Please enter the mesh Wi-Fi model.',
        variant: 'destructive'
      });
      return;
    }

    if (deviceType === 'network_switch' && !switchPick) {
      toast({
        title: 'Choose a network switch',
        description: 'Pick one from the price list, or choose Custom and enter the ports and price.',
        variant: 'destructive'
      });
      return;
    }

    try {
      const category: DeviceCategory = deviceType;
      const swPorts = deviceType === 'network_switch' ? Number.parseInt(pickedSwitch?.switch_ports ?? switchPorts) || undefined : undefined;
      
      // Prepare brand and model based on device type
      const meshName = pickedMesh ? (pickedMesh.device_name || pickedMesh.model || meshLabel(pickedMesh)) : meshModel.trim();
      const pickedRow = deviceType === 'mesh_wifi' ? pickedMesh : deviceType === 'network_switch' ? pickedSwitch : deviceType === 'access_point' ? pickedAp : undefined;
      const brand = (chosenBrand || (pickedRow ? rowBrandOf(pickedRow) : '')) || undefined;
      const model = deviceType === 'access_point' ? accessPointModel : undefined;
      // the type of the picked row travels with the device, so a price refresh finds that model's row and not another one
      const rowType = pickedRow?.intercom_type ? (pickedRow.intercom_type as IntercomType) : undefined;
      
      if (isEditMode) {
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          
        room_id: roomId === 'unassigned' ? null : roomId,
        category,
        protocol,
        quantity,
        unit_price: unitPrice,
        vat_rate: 0,
        mesh_model: deviceType === 'mesh_wifi' ? meshName : undefined,
        intercom_type: rowType,
        brand: brand || undefined,
        model: model || undefined,
        port_count: swPorts,
          device_name: undefined,
          
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        const device = await devicesApi.create({
        room_id: roomId === 'unassigned' ? null : roomId,
        category,
        protocol,
        quantity,
        unit_price: unitPrice,
        vat_rate: 0,
        mesh_model: deviceType === 'mesh_wifi' ? meshName : undefined,
        intercom_type: rowType,
        brand: brand || undefined,
        model: model || undefined,
        port_count: swPorts,
      });
        onDevicesChange([...devices, device]);
      }
      
      setQuantity(1);
      setUnitPrice(50);
      setRoomId('unassigned');
      setMeshModel('');
      setBrandSel('');
      setBrandOther('');
      setMeshPick('');
      setSwitchPick('');
      setApPick(NO_AP_MODEL);
      if (deviceType === 'mesh_wifi') setUnitPrice(0);
      setAccessPointModel('');
      
      toast({
        title: 'Success',
        description: 'Networking device added successfully.'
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
        onDevicesChange(devices.filter(d => d.id !== id));
      } else {
        await devicesApi.delete(id);
        onDevicesChange(devices.filter(d => d.id !== id));
      }
      toast({
        title: 'Success',
        description: 'Device deleted successfully.'
      });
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
      const target = devices.find(d => d.id === id);
      const patch: Partial<Device> = target && target.category === 'cat6_cable' && target.cable_length
        ? { cable_length: newQuantity }
        : { quantity: newQuantity };
      if (isEditMode) {
        const updatedDevices = devices.map(d => 
          d.id === id ? { ...d, ...patch } : d
        );
        onDevicesChange(updatedDevices);
      } else {
        const updated = await devicesApi.update(id, patch);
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
      const updated = await devicesApi.update(id, { unit_price: newPrice });
      onDevicesChange(devices.map(d => d.id === id ? updated : d));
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

  const handleQuickAddDevice = async () => {
    try {
      // the generic access point price (the row with no model), falling back to the price list lookup
      const defaultPrice = genericApPrice || await devicePricesApi.getPrice('access_point', protocol);

      if (isEditMode) {
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          
        room_id: null,
        category: 'access_point',
        protocol: protocol,
        quantity: 1,
        unit_price: defaultPrice,
        vat_rate: 0
      ,
          device_name: undefined,
          
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        const device = await devicesApi.create({
        room_id: null,
        category: 'access_point',
        protocol: protocol,
        quantity: 1,
        unit_price: defaultPrice,
        vat_rate: 0
      });
        onDevicesChange([...devices, device]);
      }
      
      toast({
        title: 'Success',
        description: 'Access point added successfully. You can now edit its details.'
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add device. Please try again.',
        variant: 'destructive'
      });
    }
  };

  const getDeviceLabel = (device: Device) => {
    if (device.category === 'access_point') {
      const brandModel = device.brand || device.model ? ` - ${[device.brand, device.model].filter(Boolean).join(' ')}` : '';
      return `Access Point${brandModel}`;
    }
    if (device.category === 'mesh_wifi') return `Mesh Wi-Fi (${device.mesh_model})${device.brand ? ` - ${device.brand}` : ''}`;
    if (device.category === 'network_switch') return `Network Switch${device.port_count ? ` (${device.port_count} ports)` : ''}${device.brand ? ` - ${device.brand}` : ''}`;
    if (device.category === 'cat6_cable') return `CAT 6 Cable (per meter)${device.brand ? ` - ${device.brand}` : ''}`;
    if (device.category === 'bracket') return `Bracket${device.brand ? ` - ${device.brand}` : ''}`;
    return `Network Device${device.brand ? ` - ${device.brand}` : ''}`;
  };

  return (
    <div className="space-y-6">
      {/* Add Networking Device Form */}
      <Card>
        <CardHeader>
          <CardTitle>Add Networking Equipment</CardTitle>
          <CardDescription>Configure and add networking devices</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Device Type</Label>
              <Select value={deviceType} onValueChange={(v: 'access_point' | 'mesh_wifi' | 'network_switch' | 'cat6_cable' | 'bracket' | 'networking') => {
                setDeviceType(v);
                // Set default prices based on device type
                if (v === 'access_point') setUnitPrice(50);
                else if (v === 'mesh_wifi' || v === 'network_switch') setUnitPrice(0);
                else if (v === 'cat6_cable') setUnitPrice(2);
                else if (v === 'bracket') setUnitPrice(5);
                else if (v === 'networking') setUnitPrice(0);
              }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="access_point">{`Access Point${fmtFor('access_point', 'lan') ? ` — ${fmtFor('access_point', 'lan')}` : ''}`}</SelectItem>
                  <SelectItem value="mesh_wifi">{`Mesh Wi-Fi System${fmtFor('mesh_wifi', 'lan') ? ` — ${fmtFor('mesh_wifi', 'lan')}` : ''}`}</SelectItem>
                  <SelectItem value="network_switch">{`Network Switch${fmtFor('network_switch', 'lan') ? ` — ${fmtFor('network_switch', 'lan')}` : ''}`}</SelectItem>
                  <SelectItem value="cat6_cable">{`CAT 6 Cable (per meter)${fmtFor('cat6_cable') ? ` — ${fmtFor('cat6_cable')}` : ''}`}</SelectItem>
                  <SelectItem value="bracket">{`Bracket${fmtFor('bracket') ? ` — ${fmtFor('bracket')}` : ''}`}</SelectItem>
                  <SelectItem value="networking">{`Networking (General)${fmtFor('networking', 'lan') ? ` — ${fmtFor('networking', 'lan')}` : ''}`}</SelectItem>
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
              <Label>Quantity {deviceType === 'cat6_cable' && '(meters)'}</Label>
              <Input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(Number.parseInt(e.target.value) || 1)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(
              <div className="space-y-2">
                <Label>Brand</Label>
                <Select value={brandSel} onValueChange={(v) => { setBrandSel(v); setSwitchPick((p) => (p === 'custom' ? p : '')); setMeshPick((p) => (p === 'custom' ? p : '')); if (apPick !== NO_AP_MODEL) { setApPick(NO_AP_MODEL); setAccessPointModel(''); } }}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select brand" />
                  </SelectTrigger>
                  <SelectContent>
                    {brandOptions.map((b) => (
                      <SelectItem key={b} value={b}>{b}</SelectItem>
                    ))}
                    <SelectItem value={OTHER_BRAND}>Other</SelectItem>
                  </SelectContent>
                </Select>
                {brandSel === OTHER_BRAND && (
                  <Input placeholder="Brand name" value={brandOther} onChange={(e) => setBrandOther(e.target.value)} />
                )}
              </div>
            )}

            {deviceType === 'access_point' && (
              <>
                <div className="space-y-2">
                  <Label>Access Point (from price list)</Label>
                  <Select value={apPick} onValueChange={pickAccessPoint}>
                    <SelectTrigger>
                      <SelectValue placeholder="No model - generic access point price" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_AP_MODEL}>No model (generic access point price)</SelectItem>
                      {apOptions.filter(brandMatches).map((r) => (
                        <SelectItem key={r.id} value={r.id}>{apLabel(r)} — EGP {Number(r.unit_price).toLocaleString()}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {chosenBrand && apOptions.filter(brandMatches).length === 0 && (
                    <p className="text-xs text-muted-foreground">No {chosenBrand} access point in your price list.</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Model</Label>
                  <Input
                    placeholder="e.g., AC10"
                    value={accessPointModel}
                    onChange={(e) => setAccessPointModel(e.target.value)}
                  />
                </div>
              </>
            )}

            {deviceType === 'mesh_wifi' && (
              <div className="space-y-2">
                <Label>Mesh System (from price list)</Label>
                <Select value={meshPick} onValueChange={pickMesh}>
                  <SelectTrigger>
                    <SelectValue placeholder={meshOptions.filter(brandMatches).length ? 'Select a mesh system...' : (chosenBrand ? `No ${chosenBrand} mesh system in the price list` : 'None in the price list - choose Custom')} />
                  </SelectTrigger>
                  <SelectContent>
                    {meshOptions.filter(brandMatches).map((r) => (
                      <SelectItem key={r.id} value={r.id}>{meshLabel(r)} — EGP {Number(r.unit_price).toLocaleString()}</SelectItem>
                    ))}
                    <SelectItem value="custom">Custom (my own brand and price)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {deviceType === 'network_switch' && (
              <div className="space-y-2">
                <Label>Network Switch (from price list)</Label>
                <Select value={switchPick} onValueChange={pickSwitch}>
                  <SelectTrigger>
                    <SelectValue placeholder={switchOptions.length ? (chosenBrand ? `Select a ${chosenBrand} switch...` : 'Select ports / switch...') : (chosenBrand ? `No ${chosenBrand} switch in the price list` : 'None in the price list - choose Custom')} />
                  </SelectTrigger>
                  <SelectContent>
                    {switchOptions.map((r) => (
                      <SelectItem key={r.id} value={r.id}>{switchLabel(r)} — EGP {Number(r.unit_price).toLocaleString()}</SelectItem>
                    ))}
                    <SelectItem value="custom">Custom (my own ports and price)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {deviceType === 'network_switch' && switchPick === 'custom' && (
              <>
                <div className="space-y-2">
                  <Label>Switch Ports</Label>
                  <Select value={switchPorts} onValueChange={setSwitchPorts}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {['4', '8', '16', '24', '48'].map((n) => (
                        <SelectItem key={n} value={n}>{n} Port</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            {deviceType === 'mesh_wifi' && meshPick === 'custom' && (
              <>
                <div className="space-y-2">
                  <Label>Mesh Model</Label>
                  <Input placeholder="e.g., Deco X20 2-Pack" value={meshModel} onChange={(e) => setMeshModel(e.target.value)} />
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label>Unit Price (EGP) {deviceType === 'cat6_cable' && '(per meter)'}</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={unitPrice}
                onChange={(e) => setUnitPrice(Number.parseFloat(e.target.value) || 0)}
              />
            </div>
          </div>

          <Button onClick={handleAddDevice} className="w-full md:w-auto">
            <Plus className="h-4 w-4 mr-2" />
            Add Device
          </Button>
        </CardContent>
      </Card>

      {/* Networking Devices List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Your Networking Equipment</CardTitle>
              <CardDescription>{networkingDevices.length} networking device configurations</CardDescription>
            </div>
            <Button onClick={handleQuickAddDevice} size="sm" variant="outline">
              <Plus className="h-4 w-4 mr-2" />
              Add Device
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {networkingDevices.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No networking devices added yet. Add your first device above!
            </div>
          ) : (
            <div className="space-y-3">
              {networkingDevices.map(device => (
                <div key={device.id} className="p-4 border border-border rounded-lg bg-card">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-center">
                    <div className="xl:col-span-2">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-info/10 flex items-center justify-center">
                          <span className="text-info font-semibold">{device.quantity}</span>
                        </div>
                        <div>
                          <h4 className="font-semibold text-foreground">{getDeviceLabel(device)}</h4>
                          <p className="text-sm text-muted-foreground">
                            {device.protocol?.toUpperCase()} • {rooms.find(r => r.id === device.room_id)?.name || 'Unassigned'}
                          </p>
                        </div>
                      </div>
                    </div>
                    
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Quantity {device.category === 'cat6_cable' && '(meters)'}</Label>
                      <div className="flex items-center gap-2">
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => handleUpdateQuantity(device.id, metersOf(device) - 1)}
                          disabled={metersOf(device) <= 1}
                        >
                          -
                        </Button>
                        <span className="w-12 text-center font-medium">{metersOf(device)}</span>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => handleUpdateQuantity(device.id, metersOf(device) + 1)}
                        >
                          +
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Unit Price (EGP) {device.category === 'cat6_cable' && '(per meter)'}</Label>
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
                          EGP {(metersOf(device) * device.unit_price).toFixed(2)}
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
