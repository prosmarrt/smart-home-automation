import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Trash2, Plus, Edit2, Check, X } from 'lucide-react';
import { devicesApi, devicePricesApi } from '@/db/api';
import { Device, Room, SmartLockBrand, Protocol } from '@/types/types';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { isInstallationOnly, directInstallationPrice, INSTALLATION_ONLY_TEXT, loadInstallWeightData, lineInstallationAmount, lineInstallationSourceText, lineInstallationProblem } from '@/utils/installationShare';
import type { InstallWeightData } from '@/utils/installationShare';

interface SmartLockSectionProps {
  rooms: Room[];
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  defaultProtocol?: Protocol;
  isEditMode?: boolean;
}

const SMART_LOCK_MODELS: Record<SmartLockBrand, string[]> = {
  lezn: ['Smart Lock Pro', 'Smart Lock Basic', 'Smart Lock Premium', 'Smart Lock Elite'],
  philips: ['EasyKey', 'DDL702', 'DDL303', '7300 Series', '8000 Series'],
  emaks_prime: ['Prime Lock 1', 'Prime Lock 2', 'Prime Lock 3', 'Prime Lock Pro'],
  other: ['Generic Model 1', 'Generic Model 2', 'Generic Model 3', 'Custom Model'],
  custom: [], // Custom brand allows free-text model input
};

// Installation typed on an installation-only line lives in the device's config JSON next to the flag.
function withInstallationPrice(device: Device, amount: number | null): Record<string, unknown> {
  const config: Record<string, unknown> = { ...(device.config || {}), installation_only: true };
  if (amount === null) delete config.installation_price;
  else config.installation_price = amount;
  return config;
}

export default function SmartLockSection({ 
  rooms, 
  devices, 
  onDevicesChange,
  defaultProtocol = 'wifi',
  isEditMode = false
}: SmartLockSectionProps) {
  const [brand, setBrand] = useState<SmartLockBrand>('lezn');
  const [customBrand, setCustomBrand] = useState('');
  const [model, setModel] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [protocol, setProtocol] = useState<Protocol>(defaultProtocol);
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [roomId, setRoomId] = useState<string>('unassigned');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  // Client-supplied lock: ProSmart installs it, so the line has no equipment price.
  const [installationOnly, setInstallationOnly] = useState(false);
  // Installation typed on an installation-only line. Empty = the smart lock ICU rule.
  const [installationPrice, setInstallationPrice] = useState('');
  // The ICU table, so the line can show the amount it falls back to instead of only naming the rule.
  const [weightData, setWeightData] = useState<InstallWeightData>({ items: [], rate: 0 });
  const [weightLoaded, setWeightLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    loadInstallWeightData().then((d) => { if (live) { setWeightData(d); setWeightLoaded(true); } });
    return () => { live = false; };
  }, []);

  const smartLockDevices = devices.filter(d => d.category === 'smart_lock');

  useEffect(() => {
    setProtocol(defaultProtocol || 'wifi');
  }, [defaultProtocol]);

  useEffect(() => {
    const models = SMART_LOCK_MODELS[brand];
    if (models && models.length > 0) {
      setModel(models[0]);
    } else {
      setModel('');
    }
    // Reset custom fields when brand changes
    if (brand !== 'custom') {
      setCustomBrand('');
    }
    setCustomModel('');
  }, [brand]);

  const handleAdd = async () => {
    if (quantity < 1) {
      toast.error('Quantity must be at least 1');
      return;
    }

    // Installation only: the client supplies the lock, so the line carries no equipment price and
    // no brand or model of ours. Its installation still comes from the smart lock ICU rule.
    const brandToSave = installationOnly ? 'Client supplied' : brand === 'custom' ? customBrand : brand;
    // If customModel has value, use it; otherwise use preset model
    const modelToSave = installationOnly ? INSTALLATION_ONLY_TEXT : customModel || model;

    if (!brandToSave) {
      toast.error('Please enter a brand name');
      return;
    }

    if (!modelToSave) {
      toast.error('Please enter a model name');
      return;
    }

    const linePrice = installationOnly ? 0 : unitPrice;
    const typedInstallation = Number.parseFloat(installationPrice);
    const lineConfig = installationOnly
      ? {
          installation_only: true,
          ...(Number.isFinite(typedInstallation) && typedInstallation > 0
            ? { installation_price: typedInstallation }
            : {}),
        }
      : undefined;

    try {
      if (isEditMode) {
        const newDevice: Device = {
          id: `temp-${Date.now()}-${Math.random()}`,
          user_id: "temp",
          room_id: roomId === 'unassigned' ? null : roomId,
          category: 'smart_lock',
          protocol,
          quantity,
          unit_price: linePrice,
          vat_rate: 0,
          brand: brandToSave,
          model: modelToSave,
          config: lineConfig,
          device_name: undefined,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        onDevicesChange([...devices, newDevice]);
      } else {
        const device = await devicesApi.create({
          room_id: roomId === 'unassigned' ? null : roomId,
          category: 'smart_lock',
          protocol,
          quantity,
          unit_price: linePrice,
          vat_rate: 0,
          brand: brandToSave,
          model: modelToSave,
          config: lineConfig,
        });
        onDevicesChange([...devices, device]);
      }
      
      toast.success('Smart lock added successfully');
      setQuantity(1);
      setRoomId('unassigned');
      setCustomBrand('');
      setCustomModel('');
      setInstallationPrice('');
    } catch (error: any) {
      const errorMessage = error?.message || 'Failed to add smart lock';
      toast.error(`Failed to add smart lock: ${errorMessage}`);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      if (isEditMode) {
        onDevicesChange(devices.filter(d => d.id !== id));
        toast.success('Smart lock deleted');
      } else {
        await devicesApi.delete(id);
        onDevicesChange(devices.filter(d => d.id !== id));
        toast.success('Smart lock deleted');
      }
    } catch (error) {
      toast.error('Failed to delete smart lock');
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
        const updatedDevices = devices.map(d => 
          d.id === deviceId ? { ...d, device_name: editingName || undefined } : d
        );
        onDevicesChange(updatedDevices);
        toast.success('Device name updated');
      } else {
        const updated = await devicesApi.update(deviceId, { device_name: editingName || undefined });
        onDevicesChange(devices.map(d => d.id === deviceId ? updated : d));
        toast.success('Device name updated');
      }
      setEditingId(null);
      setEditingName('');
    } catch (error) {
      toast.error('Failed to update device name');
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
      toast.error('Failed to update quantity');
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
      toast.error('Failed to update price');
    }
  };

  // Installation typed on an installation-only line: it is that line's installation and replaces the
  // ICU rule for it. Clearing the field puts the line back on the ICU rule.
  const handleUpdateInstallationPrice = async (id: string, raw: string) => {
    const device = devices.find(d => d.id === id);
    if (!device) return;
    const parsed = Number.parseFloat(raw);
    const amount = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    if (amount === (directInstallationPrice(device) ?? null)) return;

    try {
      if (isEditMode) {
        onDevicesChange(devices.map(d =>
          d.id === id ? { ...d, config: withInstallationPrice(d, amount) } : d
        ));
      } else {
        const updated = await devicesApi.update(id, { config: withInstallationPrice(device, amount) });
        onDevicesChange(devices.map(d => d.id === id ? updated : d));
      }
      toast.success(amount === null
        ? 'Installation now comes from the ICU rule'
        : `Installation set to EGP ${amount.toFixed(2)} for this line`);
    } catch (error) {
      toast.error('Failed to update the installation price');
    }
  };

  const handleUpdateRoom = async (id: string, newRoomId: string) => {
    try {
      if (isEditMode) {
        const updatedDevices = devices.map(d => 
          d.id === id ? { ...d, room_id: newRoomId === 'unassigned' ? null : newRoomId } : d
        );
        onDevicesChange(updatedDevices);
        toast.success('Room updated successfully');
      } else {
        const updated = await devicesApi.update(id, { room_id: newRoomId === 'unassigned' ? null : newRoomId });
        onDevicesChange(devices.map(d => d.id === id ? updated : d));
        toast.success('Room updated successfully');
      }
    } catch (error) {
      toast.error('Failed to update room');
    }
  };

  const getBrandLabel = (brandValue: string) => {
    const labels: Record<string, string> = {
      lezn: 'LEZN',
      philips: 'PHILIPS',
      emaks_prime: 'EMAKS PRIME',
      other: 'OTHER',
    };
    return labels[brandValue] || brandValue;
  };

  const getProtocolLabel = (protocolValue: string) => {
    const labels: Record<string, string> = {
      zigbee: 'Zigbee',
      matter: 'Matter',
      wifi: 'Wi-Fi',
    };
    return labels[protocolValue] || protocolValue;
  };

  return (
    <div className="space-y-6">
      {/* Add Smart Lock Form */}
      <Card>
        <CardHeader>
          <CardTitle>Add Smart Lock</CardTitle>
          <CardDescription>Add smart locks to secure your property</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3">
            <Checkbox
              id="smart-lock-installation-only"
              checked={installationOnly}
              onCheckedChange={(checked) => setInstallationOnly(checked === true)}
              className="mt-0.5"
            />
            <div className="space-y-1">
              <Label htmlFor="smart-lock-installation-only" className="cursor-pointer">
                Installation only (client supplies the lock)
              </Label>
              <p className="text-xs text-muted-foreground">
                No equipment price and no VAT on equipment. Type the installation for this line below, or leave it
                empty to take it from the smart lock ICU rule. Either way the line counts in the room service fee split.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
            {!installationOnly && (
            <div className="space-y-2">
              <Label htmlFor="smart-lock-brand">Brand</Label>
              <Select value={brand} onValueChange={(value) => setBrand(value as SmartLockBrand)}>
                <SelectTrigger id="smart-lock-brand">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="lezn">LEZN</SelectItem>
                  <SelectItem value="philips">PHILIPS</SelectItem>
                  <SelectItem value="emaks_prime">EMAKS PRIME</SelectItem>
                  <SelectItem value="other">OTHER</SelectItem>
                  <SelectItem value="custom">CUSTOM</SelectItem>
                </SelectContent>
              </Select>
            </div>
            )}

            {!installationOnly && brand === 'custom' && (
              <div className="space-y-2">
                <Label htmlFor="custom-brand">Custom Brand</Label>
                <Input
                  id="custom-brand"
                  type="text"
                  value={customBrand}
                  onChange={(e) => setCustomBrand(e.target.value)}
                  placeholder="Enter brand name"
                />
              </div>
            )}

            {!installationOnly && brand !== 'custom' && SMART_LOCK_MODELS[brand].length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="smart-lock-model">Model (Preset)</Label>
                <Select value={model} onValueChange={setModel}>
                  <SelectTrigger id="smart-lock-model">
                    <SelectValue placeholder="Select model" />
                  </SelectTrigger>
                  <SelectContent>
                    {SMART_LOCK_MODELS[brand].map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {!installationOnly && (
            <div className="space-y-2">
              <Label htmlFor="custom-model">Custom Model</Label>
              <Input
                id="custom-model"
                type="text"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="Enter custom model"
              />
            </div>
            )}

            {installationOnly && (
            <div className="space-y-2">
              <Label htmlFor="smart-lock-installation-price">Installation for this line (EGP)</Label>
              <Input
                id="smart-lock-installation-price"
                type="number"
                min="0"
                step="0.01"
                value={installationPrice}
                onChange={(e) => setInstallationPrice(e.target.value)}
                placeholder="Empty = from the ICU rule"
              />
            </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="smart-lock-protocol">Protocol</Label>
              <Select value={protocol} onValueChange={(value) => setProtocol(value as Protocol)}>
                <SelectTrigger id="smart-lock-protocol">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="zigbee">Zigbee</SelectItem>
                  <SelectItem value="matter">Matter</SelectItem>
                  <SelectItem value="wifi">Wi-Fi</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="smart-lock-quantity">Quantity</Label>
              <Input
                id="smart-lock-quantity"
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(Number.parseInt(e.target.value) || 1)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="smart-lock-room">Room (Optional)</Label>
              <Select value={roomId} onValueChange={setRoomId}>
                <SelectTrigger id="smart-lock-room">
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

            {!installationOnly && (
            <div className="space-y-2">
              <Label htmlFor="smart-lock-price">Price (per unit)</Label>
              <Input
                id="smart-lock-price"
                type="number"
                min="0"
                step="0.01"
                value={unitPrice}
                onChange={(e) => setUnitPrice(Number.parseFloat(e.target.value) || 0)}
                placeholder="Enter price"
              />
            </div>
            )}
          </div>

          <Button onClick={handleAdd} className="w-full md:w-auto">
            <Plus className="w-4 h-4 mr-2" />
            {installationOnly ? 'Add Installation Only Line' : 'Add Smart Lock'}
          </Button>
        </CardContent>
      </Card>

      {/* Smart Locks List */}
      <Card>
        <CardHeader>
          <CardTitle>Your Smart Locks</CardTitle>
          <CardDescription>{smartLockDevices.length} smart lock{smartLockDevices.length !== 1 ? 's' : ''}</CardDescription>
        </CardHeader>
        <CardContent>
          {smartLockDevices.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No smart locks added yet. Add your first smart lock above!
            </div>
          ) : (
            <div className="space-y-3">
              {smartLockDevices.map((device) => (
                <div key={device.id} className="p-4 border border-border rounded-lg bg-card">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-center">
                    <div className="xl:col-span-2">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-chart-5/10 flex items-center justify-center">
                          <span className="text-chart-5 font-semibold">{device.quantity}</span>
                        </div>
                        <div>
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
                                {device.device_name
                                  || (isInstallationOnly(device)
                                    ? `${INSTALLATION_ONLY_TEXT} (client supplies the lock)`
                                    : `${getBrandLabel(device.brand || '')} ${device.model || 'Smart Lock'}`)}
                              </h4>
                              <Button size="sm" variant="ghost" onClick={() => startEditing(device)}>
                                <Edit2 className="w-3 h-3" />
                              </Button>
                            </div>
                          )}
                          <p className="text-sm text-muted-foreground">
                            {isInstallationOnly(device)
                              ? `Client supplies the lock • ${getProtocolLabel(device.protocol || '')} • ${rooms.find(r => r.id === device.room_id)?.name || 'Unassigned'}`
                              : `${getBrandLabel(device.brand || '')} ${device.model} • ${getProtocolLabel(device.protocol || '')} • ${rooms.find(r => r.id === device.room_id)?.name || 'Unassigned'}`}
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
                      <Label className="text-xs text-muted-foreground">
                        {isInstallationOnly(device) ? 'Installation (EGP)' : 'Unit Price (EGP)'}
                      </Label>
                      {isInstallationOnly(device) ? (
                        <div className="space-y-1">
                          <Input
                            key={`${device.id}-${directInstallationPrice(device) ?? 'icu'}`}
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={directInstallationPrice(device) ?? ''}
                            placeholder="From the ICU rule"
                            onBlur={(e) => handleUpdateInstallationPrice(device.id, e.target.value)}
                            className="w-full"
                          />
                          <p className="text-[11px] text-muted-foreground">
                            {directInstallationPrice(device) !== null
                              ? 'This amount is the installation for this line'
                              : weightLoaded && lineInstallationAmount(device, weightData) > 0
                                ? `Empty = the smart lock ICU rule (EGP ${lineInstallationAmount(device, weightData).toFixed(2)})`
                                : 'Empty = the smart lock ICU rule'}
                          </p>
                          {weightLoaded && directInstallationPrice(device) === null && lineInstallationAmount(device, weightData) <= 0 && (
                            <p className="text-[11px] leading-snug text-amber-600 dark:text-amber-400">
                              {lineInstallationProblem(device, weightData)?.fix}
                            </p>
                          )}
                        </div>
                      ) : (
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={device.unit_price}
                          onChange={(e) => handleUpdatePrice(device.id, Number.parseFloat(e.target.value) || 0)}
                          className="w-full"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          {isInstallationOnly(device) ? 'Installation' : 'Total'}
                        </Label>
                        <div className="text-lg font-semibold text-primary">
                          {isInstallationOnly(device)
                            ? (!weightLoaded
                              ? <span className="text-sm font-medium text-muted-foreground italic">…</span>
                              : lineInstallationAmount(device, weightData) > 0
                                ? (
                                  <div>
                                    <div>EGP {lineInstallationAmount(device, weightData).toFixed(2)}</div>
                                    <div className="text-[11px] font-normal italic text-muted-foreground">
                                      Installation, {lineInstallationSourceText(device, weightData)}
                                    </div>
                                  </div>
                                )
                                : (
                                  <div>
                                    <span className="text-sm font-medium text-amber-600 dark:text-amber-400">
                                      {lineInstallationProblem(device, weightData)?.short ?? 'No ICU rule'}
                                    </span>
                                    <span className="mt-1 block text-[11px] font-normal leading-snug text-muted-foreground">
                                      {lineInstallationProblem(device, weightData)?.fix}
                                    </span>
                                  </div>
                                ))
                            : `EGP ${(device.quantity * device.unit_price).toFixed(2)}`}
                        </div>
                      </div>
                      <Button size="icon" variant="ghost" onClick={() => handleDelete(device.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>

                  {/* Room Assignment */}
                  <div className="pt-3 border-t border-border mt-3">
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
                            <SelectItem key={room.id} value={room.id}>{room.name}</SelectItem>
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
