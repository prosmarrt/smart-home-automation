import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { devicePricesApi, icuItemsApi } from '@/db/api';

/**
 * Add one item to the price list, with its installation rule in the same step.
 *
 * An item and the rule that prices its installation belong together: entering one without the other is
 * how a line ends up with no installation at all. The rule is pinned to the item's name, so it prices
 * that item and nothing else even in a category that holds many different items.
 *
 * A category has to be chosen from this list - never typed - and custom_device is available but is not
 * the default, so an item cannot land there by accident.
 */

const CATEGORY_CHOICES: { value: string; label: string }[] = [
  { value: 'mini_switch', label: 'Mini Light Switch (smart)' },
  { value: 'touch_switch', label: 'Touch Light Switch (smart)' },
  { value: 'mechanical_switch', label: 'Mechanical Light Switch' },
  { value: 'shutter_switch', label: 'Shutter Switch / Dimmer' },
  { value: 'smart_shutter_switch', label: 'Smart Shutter Switch' },
  { value: 'mechanical_shutter_switch', label: 'Mechanical Shutter Switch' },
  { value: 'curtain_switch', label: 'Curtain Switch' },
  { value: 'curtain_motor', label: 'Curtain Motor' },
  { value: 'curtain_rail', label: 'Curtain Rail' },
  { value: 'roller_blind_motor', label: 'Roller Blind Motor' },
  { value: 'smart_plug', label: 'Smart Plug' },
  { value: 'scene_switch', label: 'Scene Switch / Button' },
  { value: 'ir_remote', label: 'IR Remote' },
  { value: 'motion_sensor', label: 'Motion Sensor' },
  { value: 'presence_sensor', label: 'Presence Sensor' },
  { value: 'door_sensor', label: 'Door / Window Sensor' },
  { value: 'water_leak_sensor', label: 'Water Leak Sensor' },
  { value: 'gas_sensor', label: 'Gas Sensor' },
  { value: 'smoke_sensor', label: 'Smoke Sensor' },
  { value: 'gas_valve', label: 'Gas Valve' },
  { value: 'water_valve', label: 'Water Valve' },
  { value: 'zigbee_hub', label: 'Zigbee Hub' },
  { value: 'matter_hub', label: 'Matter Hub' },
  { value: 'camera', label: 'Camera (wired)' },
  { value: 'wifi_camera', label: 'WiFi Camera' },
  { value: 'intercom', label: 'Video Intercom' },
  { value: 'smart_lock', label: 'Smart Lock' },
  { value: 'doorbell', label: 'Doorbell' },
  { value: 'access_point', label: 'WiFi Access Point' },
  { value: 'mesh_wifi', label: 'Mesh WiFi' },
  { value: 'network_switch', label: 'Network Switch' },
  { value: 'central_control', label: 'Central Control Screen' },
  { value: 'voice_assistant', label: 'Voice Assistant' },
  { value: 'nvr', label: 'NVR' },
  { value: 'cat6_cable', label: 'Cat6 Cable' },
  { value: 'custom_device', label: 'One-off item (custom device)' },
];

export default function AddPriceItemDialog({ open, onOpenChange, onAdded }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
}) {
  const { toast } = useToast();
  const [category, setCategory] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [units, setUnits] = useState('1');
  const [isSaving, setIsSaving] = useState(false);

  const reset = () => { setCategory(''); setName(''); setPrice(''); setUnits('1'); };

  async function save() {
    const cleanName = name.trim();
    const priceValue = Number(price);
    const unitValue = Number(units);

    if (!category) { toast({ title: 'Choose a category', description: 'An item needs a category from the list.', variant: 'destructive' }); return; }
    if (!cleanName) { toast({ title: 'Name the item', description: 'Type the name as it should appear on a quotation.', variant: 'destructive' }); return; }
    if (!Number.isFinite(priceValue) || priceValue <= 0) { toast({ title: 'Check the price', description: 'The price has to be a number above zero.', variant: 'destructive' }); return; }
    if (!Number.isFinite(unitValue) || unitValue < 0) { toast({ title: 'Check the units', description: 'Installation units have to be zero or more.', variant: 'destructive' }); return; }

    setIsSaving(true);
    let createdId: string | null = null;
    try {
      // The same name in the same category already exists: stop, so the list keeps one row per item.
      const existing = await devicePricesApi.findByCategoryAndName(category, cleanName);
      if (existing) {
        toast({
          title: 'That item is already in the list',
          description: `"${cleanName}" is already there in this category at EGP ${Number(existing.unit_price).toLocaleString()}. Change its price in the list instead of adding it again.`,
          variant: 'destructive',
        });
        return;
      }

      const created = await devicePricesApi.addItem({ category, device_name: cleanName, unit_price: priceValue });
      createdId = created.id;

      // The rule is pinned to the name: it prices this item and nothing else.
      await icuItemsApi.create({
        label: cleanName,
        device_category: category,
        device_name: cleanName,
        gang: null,
        switch_type: null,
        icu_value: unitValue,
        pricing_mode: 'formula',
        fixed_price: null,
        is_active: true,
        sort_order: 500,
        is_default: false,
      });

      toast({ title: 'Item added', description: `${cleanName}: EGP ${priceValue.toLocaleString()}, ${unitValue} installation unit${unitValue === 1 ? '' : 's'}.` });
      reset();
      onAdded();
      onOpenChange(false);
    } catch (error) {
      // Half an item is worse than none: if the rule could not be written, take the price row back out.
      if (createdId) {
        try { await devicePricesApi.deleteById(createdId); } catch { /* the row stays and he can delete it in the list */ }
      }
      toast({ title: 'Could not add the item', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add an item to the price list</DialogTitle>
          <DialogDescription>
            The item and its installation rule are saved together, and the rule is pinned to the item name.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5">
            <Label className="text-xs">Category <span className="text-destructive">*</span></Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="text-xs"><SelectValue placeholder="Choose a category" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {CATEGORY_CHOICES.map((c) => <SelectItem key={c.value} value={c.value} className="text-xs">{c.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Pick the category the item belongs to. "One-off item" is there when nothing fits, but it is never
              chosen for you.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs">Item name <span className="text-destructive">*</span></Label>
            <Input placeholder="e.g. Mechanical Light Switch" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-xs">Price (EGP) <span className="text-destructive">*</span></Label>
              <Input type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs">Installation units</Label>
              <Input type="number" min="0" step="0.25" value={units} onChange={(e) => setUnits(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>Cancel</Button>
          <Button onClick={save} disabled={isSaving}>{isSaving ? 'Adding…' : 'Add item'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
