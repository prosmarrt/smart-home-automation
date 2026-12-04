import { useState, useEffect } from 'react';
import { Plus, Camera, Video, HardDrive, Network, Trash2, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { devicesApi, devicePricesApi } from '@/db/api';
import type { Device, DevicePrice, Room, Protocol, CameraResolution, CameraType, HDDCapacity, MemoryCardCapacity, NVRChannels, WiFiCameraBrand } from '@/types/types';
import { useOptionPrices } from '@/hooks/useOptionPrices';

interface CCTVSecuritySectionProps {
  rooms: Room[];
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
  refreshKey?: number;
}

const CAMERA_RESOLUTIONS: { value: CameraResolution; label: string }[] = [
  { value: '2mp', label: '2 MP' },
  { value: '3mp', label: '3 MP' },
  { value: '4mp', label: '4 MP' },
  { value: '5mp', label: '5 MP' },
  { value: '6mp', label: '6 MP' },
  { value: '8mp', label: '8 MP' }
];

const CAMERA_TYPES: { value: CameraType; label: string }[] = [
  { value: 'indoor', label: 'Indoor' },
  { value: 'outdoor', label: 'Outdoor' }
];

const NVR_CHANNELS: { value: NVRChannels; label: string }[] = [
  { value: '4ch', label: '4 Channel' },
  { value: '8ch', label: '8 Channel' },
  { value: '16ch', label: '16 Channel' }
];

const HDD_CAPACITIES: { value: HDDCapacity; label: string; price: number }[] = [
  { value: '1tb', label: '1 TB', price: 120 },
  { value: '2tb', label: '2 TB', price: 200 },
  { value: '4tb', label: '4 TB', price: 350 }
];

const MEMORY_CARD_CAPACITIES: { value: MemoryCardCapacity; label: string; price: number }[] = [
  { value: '64gb', label: '64 GB', price: 15 },
  { value: '128gb', label: '128 GB', price: 25 },
  { value: '256gb', label: '256 GB', price: 45 },
  { value: '512gb', label: '512 GB', price: 80 },
  { value: '1tb', label: '1 TB', price: 150 }
];

const SWITCH_PORTS = [
  { value: '4', label: '4 Port' },
  { value: '8', label: '8 Port' },
  { value: '16', label: '16 Port' },
  { value: '24', label: '24 Port' }
];

/** brand written inside a product name, used when the price row has no Brand */
const BRAND_IN_NAME: Array<[RegExp, string]> = [
  [/hikvision|hilook/i, 'Hikvision'], [/dahua/i, 'Dahua'], [/tapo/i, 'TP-Link Tapo'], [/tp-?link/i, 'TP-Link'],
  [/ezviz|ezvis/i, 'Ezviz'], [/imou/i, 'Imou'], [/uniview|\bunv\b/i, 'Uniview'], [/reolink/i, 'Reolink'],
  [/mercusys/i, 'Mercusys'], [/tenda/i, 'Tenda'], [/xiaomi|mijia/i, 'Xiaomi'], [/aqara/i, 'Aqara'], [/tuya/i, 'Tuya'],
];
const brandInName = (t: string) => BRAND_IN_NAME.find(([re]) => re.test(t))?.[1] ?? '';
const mpOf = (t: string) => t.match(/(\d+(?:\.\d+)?)\s*mp/i)?.[1] ?? '';

export default function CCTVSecuritySection({ rooms, devices, onDevicesChange, isEditMode = false, refreshKey = 0 }: CCTVSecuritySectionProps) {
  const [roomId, setRoomId] = useState<string>('');
  const [deviceType, setDeviceType] = useState<'camera' | 'wifi_camera' | 'nvr' | 'hdd' | 'memory_card' | 'network_switch' | 'cctv_security'>('camera');
  
  // Camera fields
  const [cameraResolution, setCameraResolution] = useState<CameraResolution>('2mp');
  const [cameraType, setCameraType] = useState<CameraType>('indoor');
  
  // Cameras come from the price list: pick one (megapixels, brand and price are filled in) or choose Custom
  const [priceRows, setPriceRows] = useState<DevicePrice[]>([]);
  const [cameraPick, setCameraPick] = useState(''); // '' = nothing yet, 'custom' = enter by hand, else a price-list row id
  const [cameraBrand, setCameraBrand] = useState('');

  // WiFi Camera fields
  const [wifiCameraBrand, setWifiCameraBrand] = useState<WiFiCameraBrand>('ezvis');
  const [customBrand, setCustomBrand] = useState('');
  const [wifiCameraModel, setWifiCameraModel] = useState('');
  
  // NVR fields
  const [nvrChannels, setNvrChannels] = useState<NVRChannels>('4ch');
  
  // HDD fields
  const [hddCapacity, setHddCapacity] = useState<HDDCapacity>('1tb');
  
  // Memory Card fields
  const [memoryCardCapacity, setMemoryCardCapacity] = useState<MemoryCardCapacity>('64gb');
  
  // Network Switch fields
  const [switchPorts, setSwitchPorts] = useState('8');
  
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const { toast } = useToast();

  // Preload prices for device-type dropdown hints
  const { fmtFor: fmtDevice } = useOptionPrices([
    { category: 'camera', protocol: 'wired' },
    { category: 'wifi_camera', protocol: 'wifi' },
    { category: 'nvr', protocol: 'wired' },
    { category: 'network_switch', protocol: 'lan' },
  ], [refreshKey]);

  useEffect(() => {
    let live = true;
    devicePricesApi.getAll().then((all) => { if (live) setPriceRows(all); }).catch(() => { if (live) setPriceRows([]); });
    return () => { live = false; };
  }, [refreshKey]);

  const isCameraType = deviceType === 'camera' || deviceType === 'wifi_camera';

  // changing between wired camera / Wi-Fi camera / other types starts the pick over
  useEffect(() => {
    setCameraPick('');
    if (deviceType === 'camera' || deviceType === 'wifi_camera') setUnitPrice(0);
  }, [deviceType]);

  // ---- cameras are read from the price list ----
  // megapixels, brand and indoor/outdoor come from the price row (its columns, or its name when the columns are empty)
  const cameraMeta = (r: DevicePrice) => {
    const name = String(r.device_name ?? '').trim();
    const text = `${name} ${r.model ?? ''}`;
    const mp = r.camera_resolution ? `${Number.parseInt(r.camera_resolution)} MP` : mpOf(text) ? `${mpOf(text)} MP` : '';
    const kind = r.camera_type ? r.camera_type.charAt(0).toUpperCase() + r.camera_type.slice(1)
      : /outdoor/i.test(text) ? 'Outdoor' : /indoor/i.test(text) ? 'Indoor' : '';
    return { brand: String(r.brand ?? '').trim() || brandInName(text), mp, kind };
  };
  // a camera price is a camera/wifi_camera row, or a product that was added to the price list under its own name
  const isCameraRow = (r: DevicePrice) => {
    if (r.category === 'camera' || r.category === 'wifi_camera') return true;
    if (r.category !== 'custom_device') return false;
    return /camera|cctv|كاميرا/i.test(`${r.device_name ?? ''} ${r.model ?? ''}`);
  };
  const cameraKindOf = (r: DevicePrice): 'camera' | 'wifi_camera' =>
    r.category === 'wifi_camera' || String(r.protocol ?? '').toLowerCase() === 'wifi' || /wi-?fi|wireless/i.test(String(r.device_name ?? ''))
      ? 'wifi_camera' : 'camera';

  // "Hikvision · 4 MP · Outdoor — EGP 2,100": everything the price list says about the camera
  const cameraLabel = (r: DevicePrice) => {
    const { brand, mp, kind } = cameraMeta(r);
    let name = String(r.device_name ?? '').trim();
    if (brand && name.toLowerCase().startsWith(brand.toLowerCase())) name = name.slice(brand.length).trim();
    const parts = [
      brand,
      name,
      mp && !/\d\s*mp/i.test(name) ? mp : '',
      kind && !name.toLowerCase().includes(kind.toLowerCase()) ? kind : '',
    ].filter((x): x is string => !!x);
    const seen = new Set<string>();
    const uniq = parts.filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    return uniq.length ? uniq.join(' · ') : 'Camera';
  };
  const cameraOptions = priceRows
    .filter((r) => isCameraRow(r) && cameraKindOf(r) === deviceType && Number(r.unit_price) > 0)
    .sort((a, b) => Number(a.unit_price) - Number(b.unit_price));
  const pickedRow = cameraOptions.find((r) => r.id === cameraPick);

  const pickCamera = (id: string) => {
    setCameraPick(id);
    if (id === 'custom') { setUnitPrice(0); return; }
    const r = cameraOptions.find((x) => x.id === id);
    if (!r) return;
    setUnitPrice(Number(r.unit_price));
    const { brand, mp, kind } = cameraMeta(r);
    if (r.camera_resolution) setCameraResolution(r.camera_resolution as CameraResolution);
    else if (mp) setCameraResolution(`${Number.parseInt(mp)}mp` as CameraResolution);
    if (r.camera_type) setCameraType(r.camera_type as CameraType);
    else if (kind === 'Indoor' || kind === 'Outdoor') setCameraType(kind.toLowerCase() as CameraType);
    if (deviceType === 'wifi_camera') {
      setWifiCameraBrand('custom');
      setCustomBrand(brand);
      setWifiCameraModel(String(r.model ?? r.device_name ?? '').trim());
    } else {
      setCameraBrand(brand);
    }
  };

  const cctvDevices = devices.filter(d => 
    d.category === 'camera' || 
    d.category === 'wifi_camera' ||
    d.category === 'nvr' || 
    d.category === 'hdd' || 
    d.category === 'memory_card' ||
    d.category === 'network_switch' ||
    d.category === 'cctv_security'
  );

  useEffect(() => {
    loadPrice();
  }, [deviceType, cameraResolution, nvrChannels, hddCapacity, memoryCardCapacity, switchPorts, wifiCameraBrand, refreshKey]);

  const loadPrice = async () => {
    let price = 0;
    
    // cameras are priced by the camera picked from the price list (or typed by hand): nothing is guessed here
    if (deviceType === 'camera' || deviceType === 'wifi_camera') return;

    if (deviceType === 'nvr') {
      price = await devicePricesApi.getPrice('nvr', 'wired', undefined, undefined);
      const channelMultiplier = nvrChannels === '4ch' ? 1 : nvrChannels === '8ch' ? 1.5 : 2;
      price = (price || 300) * channelMultiplier;
    } else if (deviceType === 'hdd') {
      const hddOption = HDD_CAPACITIES.find(opt => opt.value === hddCapacity);
      price = hddOption?.price || 120;
    } else if (deviceType === 'memory_card') {
      const memoryCardOption = MEMORY_CARD_CAPACITIES.find(opt => opt.value === memoryCardCapacity);
      price = memoryCardOption?.price || 15;
    } else if (deviceType === 'network_switch') {
      price = await devicePricesApi.getPrice('network_switch', 'lan', undefined, undefined);
      const portMultiplier = Number.parseInt(switchPorts) / 8;
      price = (price || 100) * portMultiplier;
    }
    
    setUnitPrice(price);
  };

  const handleAddDevice = async () => {
    if (!roomId) {
      toast({
        title: 'Validation Error',
        description: 'Please select a room.',
        variant: 'destructive'
      });
      return;
    }

    if (isCameraType && !cameraPick) {
      toast({
        title: 'Choose a camera',
        description: 'Pick a camera from the price list, or choose Custom and enter it yourself.',
        variant: 'destructive'
      });
      return;
    }

    try {
      const baseDevice = {
        room_id: roomId,
        quantity,
        unit_price: unitPrice,
        vat_rate: 0
      };

      let newDevice;


      if (deviceType === 'camera') {
        const meta = pickedRow ? cameraMeta(pickedRow) : null;
        const deviceData = {
          ...baseDevice,
          category: 'camera' as const,
          protocol: 'wired' as Protocol,
          // a camera picked from the price list keeps exactly what the price list says; a custom one uses what was typed
          camera_resolution: pickedRow
            ? ((pickedRow.camera_resolution as CameraResolution | undefined) ?? (meta?.mp ? `${Number.parseInt(meta.mp)}mp` as CameraResolution : undefined))
            : cameraResolution,
          camera_type: pickedRow
            ? ((pickedRow.camera_type as CameraType | undefined) ?? (meta?.kind ? (meta.kind.toLowerCase() as CameraType) : undefined))
            : cameraType,
          brand: (pickedRow ? meta?.brand : cameraBrand.trim()) || undefined,
          model: pickedRow?.model ? String(pickedRow.model).trim() : undefined,
          ...(pickedRow?.intercom_type ? { intercom_type: pickedRow.intercom_type } : {})
        };
        if (isEditMode) {
          newDevice = {
            id: `temp-${Date.now()}-${Math.random()}`,
            user_id: "temp",
            ...deviceData,
            device_name: undefined,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        } else {
          newDevice = await devicesApi.create(deviceData);
        }
      } else if (deviceType === 'wifi_camera') {
        const brandToSave = wifiCameraBrand === 'custom' ? customBrand : wifiCameraBrand;
        
        if (!brandToSave) {
          toast({
            title: 'Validation Error',
            description: 'Please enter a brand name for the WiFi camera.',
            variant: 'destructive'
          });
          return;
        }
        
        const deviceData = {
          ...baseDevice,
          category: 'wifi_camera' as const,
          protocol: 'wifi' as Protocol,
          brand: brandToSave,
          model: wifiCameraModel || undefined,
          memory_card_capacity: memoryCardCapacity,
          camera_resolution: pickedRow
            ? ((pickedRow.camera_resolution as CameraResolution | undefined) ?? (cameraMeta(pickedRow).mp ? `${Number.parseInt(cameraMeta(pickedRow).mp)}mp` as CameraResolution : undefined))
            : cameraResolution,
          camera_type: pickedRow
            ? ((pickedRow.camera_type as CameraType | undefined) ?? (cameraMeta(pickedRow).kind ? (cameraMeta(pickedRow).kind.toLowerCase() as CameraType) : undefined))
            : cameraType
        };
        if (isEditMode) {
          newDevice = {
            id: `temp-${Date.now()}-${Math.random()}`,
            user_id: "temp",
            ...deviceData,
            device_name: undefined,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        } else {
          newDevice = await devicesApi.create(deviceData);
        }
      } else if (deviceType === 'nvr') {
        const deviceData = {
          ...baseDevice,
          category: 'nvr' as const,
          protocol: 'wired' as Protocol,
          nvr_channels: nvrChannels
        };
        if (isEditMode) {
          newDevice = {
            id: `temp-${Date.now()}-${Math.random()}`,
            user_id: "temp",
            ...deviceData,
            device_name: undefined,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        } else {
          newDevice = await devicesApi.create(deviceData);
        }
      } else if (deviceType === 'hdd') {
        const deviceData = {
          ...baseDevice,
          category: 'hdd' as const,
          protocol: null,
          hdd_capacity: hddCapacity
        };
        if (isEditMode) {
          newDevice = {
            id: `temp-${Date.now()}-${Math.random()}`,
            user_id: "temp",
            ...deviceData,
            device_name: undefined,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        } else {
          newDevice = await devicesApi.create(deviceData);
        }
      } else if (deviceType === 'memory_card') {
        const deviceData = {
          ...baseDevice,
          category: 'memory_card' as const,
          protocol: null,
          memory_card_capacity: memoryCardCapacity
        };
        if (isEditMode) {
          newDevice = {
            id: `temp-${Date.now()}-${Math.random()}`,
            user_id: "temp",
            ...deviceData,
            device_name: undefined,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        } else {
          newDevice = await devicesApi.create(deviceData);
        }
      } else if (deviceType === 'network_switch') {
        const deviceData = {
          ...baseDevice,
          category: 'network_switch' as const,
          protocol: 'lan' as Protocol,
          port_count: Number.parseInt(switchPorts)
        };
        if (isEditMode) {
          newDevice = {
            id: `temp-${Date.now()}-${Math.random()}`,
            user_id: "temp",
            ...deviceData,
            device_name: undefined,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        } else {
          newDevice = await devicesApi.create(deviceData);
        }
      } else if (deviceType === 'cctv_security') {
        const deviceData = {
          ...baseDevice,
          category: 'cctv_security' as const,
          protocol: null
        };
        if (isEditMode) {
          newDevice = {
            id: `temp-${Date.now()}-${Math.random()}`,
            user_id: "temp",
            ...deviceData,
            device_name: undefined,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        } else {
          newDevice = await devicesApi.create(deviceData);
        }
      }

      if (newDevice) {
        onDevicesChange([...devices, newDevice]);
        setRoomId('');
        setQuantity(1);
        setCameraPick('');
        setCameraBrand('');
        if (isCameraType) setUnitPrice(0);
        
        toast({
          title: 'Success',
          description: `${getDeviceLabel(deviceType)} added successfully.`
        });
      }
    } catch (error: any) {
      const errorMessage = error?.message || 'Failed to add device. Please try again.';
      toast({
        title: 'Error',
        description: errorMessage,
        variant: 'destructive'
      });
    }
  };

  const handleDeleteDevice = async (deviceId: string) => {
    try {
      if (isEditMode) {
        onDevicesChange(devices.filter(d => d.id !== deviceId));
        toast({
          title: 'Success',
          description: 'Device deleted successfully.'
        });
      } else {
        await devicesApi.delete(deviceId);
        onDevicesChange(devices.filter(d => d.id !== deviceId));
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

  const handleUpdateQuantity = async (deviceId: string, newQuantity: number) => {
    try {
      if (isEditMode) {
        const updatedDevices = devices.map(d => 
          d.id === deviceId ? { ...d, quantity: newQuantity } : d
        );
        onDevicesChange(updatedDevices);
      } else {
        const updated = await devicesApi.update(deviceId, { quantity: newQuantity });
        onDevicesChange(devices.map(d => d.id === deviceId ? updated : d));
      }
    } catch (error) {
      console.error('Error updating quantity:', error);
      toast({
        title: 'Error',
        description: 'Failed to update quantity.',
        variant: 'destructive'
      });
    }
  };

  const handleUpdatePrice = async (deviceId: string, newPrice: number) => {
    try {
      if (isEditMode) {
        const updatedDevices = devices.map(d => 
          d.id === deviceId ? { ...d, unit_price: newPrice } : d
        );
        onDevicesChange(updatedDevices);
      } else {
        const updated = await devicesApi.update(deviceId, { unit_price: newPrice });
        onDevicesChange(devices.map(d => d.id === deviceId ? updated : d));
      }
    } catch (error) {
      console.error('Error updating price:', error);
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

  const getDeviceLabel = (type: string) => {
    switch (type) {
      case 'camera': return 'Camera';
      case 'wifi_camera': return 'WiFi Camera';
      case 'nvr': return 'NVR';
      case 'hdd': return 'HDD';
      case 'memory_card': return 'Memory Card';
      case 'network_switch': return 'Network Switch';
      case 'cctv_security': return 'CCTV & Security';
      default: return 'Device';
    }
  };

  const getDeviceIcon = (category: string) => {
    switch (category) {
      case 'camera': return <Camera className="h-4 w-4 text-primary" />;
      case 'wifi_camera': return <Camera className="h-4 w-4 text-accent" />;
      case 'nvr': return <Video className="h-4 w-4 text-primary" />;
      case 'hdd': return <HardDrive className="h-4 w-4 text-accent" />;
      case 'memory_card': return <CreditCard className="h-4 w-4 text-secondary" />;
      case 'network_switch': return <Network className="h-4 w-4 text-info" />;
      case 'cctv_security': return <Camera className="h-4 w-4 text-primary" />;
      default: return null;
    }
  };

  const getDeviceDetails = (device: Device) => {
    if (device.category === 'camera') {
      return [device.brand, CAMERA_RESOLUTIONS.find(r => r.value === device.camera_resolution)?.label || device.camera_resolution, device.camera_type, device.model]
        .filter(Boolean).join(' · ');
    } else if (device.category === 'wifi_camera') {
      return [device.brand || 'Unknown', device.camera_resolution ? `${Number.parseInt(device.camera_resolution)} MP` : '', device.camera_type, device.model]
        .filter(Boolean).join(' · ');
    } else if (device.category === 'nvr') {
      return `${NVR_CHANNELS.find(c => c.value === device.nvr_channels)?.label || device.nvr_channels}`;
    } else if (device.category === 'hdd') {
      return `${HDD_CAPACITIES.find(h => h.value === device.hdd_capacity)?.label || device.hdd_capacity}`;
    } else if (device.category === 'memory_card') {
      return `${MEMORY_CARD_CAPACITIES.find(m => m.value === device.memory_card_capacity)?.label || device.memory_card_capacity}`;
    } else if (device.category === 'network_switch') {
      return `${device.port_count} Port`;
    }
    return '';
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-primary" />
            <CardTitle>CCTV & Security</CardTitle>
          </div>
          <CardDescription>Manage cameras, NVR systems, HDD storage, and network switches</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
            <div className="space-y-2">
              <Label>Device Type</Label>
              <Select value={deviceType} onValueChange={(v) => setDeviceType(v as any)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="camera">Camera</SelectItem>
                  <SelectItem value="wifi_camera">WiFi Camera</SelectItem>
                  <SelectItem value="nvr">{`NVR${fmtDevice('nvr', 'wired') ? ` — ${fmtDevice('nvr', 'wired')}` : ''}`}</SelectItem>
                  <SelectItem value="hdd">HDD</SelectItem>
                  <SelectItem value="memory_card">Memory Card</SelectItem>
                  <SelectItem value="network_switch">{`Network Switch${fmtDevice('network_switch', 'lan') ? ` — ${fmtDevice('network_switch', 'lan')}` : ''}`}</SelectItem>
                  <SelectItem value="cctv_security">CCTV & Security (General)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Room</Label>
              <Select value={roomId} onValueChange={setRoomId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select room" />
                </SelectTrigger>
                <SelectContent>
                  {rooms.map(room => (
                    <SelectItem key={room.id} value={room.id}>
                      {room.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {isCameraType && (
              <div className="space-y-2 md:col-span-2">
                <Label>Camera (from price list)</Label>
                <Select value={cameraPick} onValueChange={pickCamera}>
                  <SelectTrigger>
                    <SelectValue placeholder={cameraOptions.length ? 'Select a camera...' : 'No cameras in the price list - choose Custom'} />
                  </SelectTrigger>
                  <SelectContent>
                    {cameraOptions.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {cameraLabel(r)} — EGP {Number(r.unit_price).toLocaleString()}
                      </SelectItem>
                    ))}
                    <SelectItem value="custom">Custom (enter brand, MP and price myself)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {deviceType === 'camera' && cameraPick === 'custom' && (
              <>
                <div className="space-y-2">
                  <Label>Brand</Label>
                  <Input type="text" value={cameraBrand} onChange={(e) => setCameraBrand(e.target.value)} placeholder="e.g. Hikvision" />
                </div>

                <div className="space-y-2">
                  <Label>Resolution</Label>
                  <Select value={cameraResolution} onValueChange={(v) => setCameraResolution(v as CameraResolution)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAMERA_RESOLUTIONS.map(res => (
                        <SelectItem key={res.value} value={res.value}>
                          {res.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select value={cameraType} onValueChange={(v) => setCameraType(v as CameraType)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAMERA_TYPES.map(type => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            {deviceType === 'wifi_camera' && cameraPick === 'custom' && (
              <>
                <div className="space-y-2">
                  <Label>Brand</Label>
                  <Select value={wifiCameraBrand} onValueChange={(v) => setWifiCameraBrand(v as WiFiCameraBrand)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ezvis">Ezvis</SelectItem>
                      <SelectItem value="tapo">Tapo</SelectItem>
                      <SelectItem value="tenda">Tenda</SelectItem>
                      <SelectItem value="custom">Custom</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {wifiCameraBrand === 'custom' && (
                  <div className="space-y-2">
                    <Label>Custom Brand</Label>
                    <Input
                      type="text"
                      value={customBrand}
                      onChange={(e) => setCustomBrand(e.target.value)}
                      placeholder="Enter brand name"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label>Model (Optional)</Label>
                  <Input
                    type="text"
                    value={wifiCameraModel}
                    onChange={(e) => setWifiCameraModel(e.target.value)}
                    placeholder="Enter model"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Resolution</Label>
                  <Select value={cameraResolution} onValueChange={(v) => setCameraResolution(v as CameraResolution)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAMERA_RESOLUTIONS.map(res => (
                        <SelectItem key={res.value} value={res.value}>
                          {res.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select value={cameraType} onValueChange={(v) => setCameraType(v as CameraType)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAMERA_TYPES.map(type => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

              </>
            )}

            {deviceType === 'wifi_camera' && cameraPick !== '' && (
                <div className="space-y-2">
                <Label>Memory Card Capacity</Label>
                  <Select value={memoryCardCapacity} onValueChange={(v) => setMemoryCardCapacity(v as MemoryCardCapacity)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MEMORY_CARD_CAPACITIES.map(capacity => (
                        <SelectItem key={capacity.value} value={capacity.value}>
                          {capacity.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
            )}

            {deviceType === 'nvr' && (
              <div className="space-y-2">
                <Label>NVR Ports</Label>
                <Select value={nvrChannels} onValueChange={(v) => setNvrChannels(v as NVRChannels)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NVR_CHANNELS.map(channel => (
                      <SelectItem key={channel.value} value={channel.value}>
                        {channel.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {deviceType === 'hdd' && (
              <div className="space-y-2">
                <Label>HDD Capacity</Label>
                <Select value={hddCapacity} onValueChange={(v) => setHddCapacity(v as HDDCapacity)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HDD_CAPACITIES.map(capacity => (
                      <SelectItem key={capacity.value} value={capacity.value}>
                        {capacity.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {deviceType === 'memory_card' && (
              <div className="space-y-2">
                <Label>Memory Card Capacity</Label>
                <Select value={memoryCardCapacity} onValueChange={(v) => setMemoryCardCapacity(v as MemoryCardCapacity)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MEMORY_CARD_CAPACITIES.map(capacity => (
                      <SelectItem key={capacity.value} value={capacity.value}>
                        {capacity.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {deviceType === 'network_switch' && (
              <div className="space-y-2">
                <Label>Switch Ports</Label>
                <Select value={switchPorts} onValueChange={setSwitchPorts}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SWITCH_PORTS.map(port => (
                      <SelectItem key={port.value} value={port.value}>
                        {port.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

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

            <div className="space-y-2 flex items-end">
              <Button onClick={handleAddDevice} className="w-full">
                <Plus className="h-4 w-4 mr-2" />
                Add Device
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Your CCTV & Security Devices</CardTitle>
              <CardDescription>{cctvDevices.length} devices configured</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {cctvDevices.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No CCTV & Security devices added yet.</p>
          ) : (
            <div className="space-y-4">
              {cctvDevices.map(device => (
                <Card key={device.id} className="border-l-4 border-l-primary">
                  <CardContent className="pt-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4 items-center">
                      <div>
                        <Label className="text-xs text-muted-foreground">Device Type</Label>
                        <div className="flex items-center gap-2">
                          {getDeviceIcon(device.category)}
                          <p className="font-medium capitalize">{getDeviceLabel(device.category)}</p>
                        </div>
                      </div>

                      <div>
                        <Label className="text-xs text-muted-foreground">Room</Label>
                        <Select
                          value={device.room_id || 'unassigned'}
                          onValueChange={(value) => handleUpdateRoom(device.id, value)}
                        >
                          <SelectTrigger>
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

                      <div>
                        <Label className="text-xs text-muted-foreground">Details</Label>
                        <p className="font-medium">{getDeviceDetails(device)}</p>
                      </div>

                      <div>
                        <Label className="text-xs text-muted-foreground">Quantity</Label>
                        <Input
                          type="number"
                          min="1"
                          value={device.quantity}
                          onChange={(e) => handleUpdateQuantity(device.id, Number.parseInt(e.target.value) || 1)}
                          className="w-20"
                        />
                      </div>

                      <div>
                        <Label className="text-xs text-muted-foreground">Unit Price (EGP)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={device.unit_price}
                          onChange={(e) => handleUpdatePrice(device.id, Number.parseFloat(e.target.value) || 0)}
                          className="w-28"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <Label className="text-xs text-muted-foreground">Total</Label>
                          <p className="font-bold text-primary text-lg">
                            EGP {(device.quantity * device.unit_price).toFixed(2)}
                          </p>
                        </div>
                        <Button
                          variant="destructive"
                          size="icon"
                          onClick={() => handleDeleteDevice(device.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
