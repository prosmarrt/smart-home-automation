import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { deviceBrandsApi, type DeviceBrand } from '@/db/api';
import { BRANDS_CHANGED } from '@/hooks/useBrands';

const SECTIONS: { value: string; label: string }[] = [
  { value: 'switches', label: 'Switches' },
  { value: 'sensors', label: 'Sensors' },
  { value: 'shading', label: 'Shading' },
  { value: 'smart-plugs', label: 'Smart Plugs' },
  { value: 'intercom', label: 'Intercom' },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** One place to add or remove the brands of each quotation tab. The Brand dropdowns read from here. */
export default function BrandsManager({ open, onOpenChange }: Props) {
  const { toast } = useToast();
  const [section, setSection] = useState('switches');
  const [rows, setRows] = useState<DeviceBrand[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await deviceBrandsApi.list());
      setError(null);
    } catch (e) {
      setError(
        /device_brands|relation|schema cache/i.test(e instanceof Error ? e.message : String(e))
          ? 'The brands table is missing. Run the SQL file run-in-supabase-brands.sql in Supabase first.'
          : (e instanceof Error ? e.message : 'Could not load the brands.')
      );
    }
  }, []);

  useEffect(() => { if (open) load(); }, [open, load]);

  const shown = rows.filter((r) => r.section === section);

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    if (shown.some((r) => r.name.toLowerCase() === n.toLowerCase())) {
      toast({ title: 'Already there', description: `${n} is already in this list.`, variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      await deviceBrandsApi.add(section, n);
      setName('');
      await load();
      window.dispatchEvent(new Event(BRANDS_CHANGED));
    } catch (e) {
      toast({ title: 'Could not add the brand', description: e instanceof Error ? e.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (b: DeviceBrand) => {
    setBusy(true);
    try {
      await deviceBrandsApi.remove(b.id);
      await load();
      window.dispatchEvent(new Event(BRANDS_CHANGED));
    } catch (e) {
      toast({ title: 'Could not remove the brand', description: e instanceof Error ? e.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Brands</DialogTitle>
          <DialogDescription>The brands offered in the Brand dropdown of each quotation tab.</DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
        )}

        <div className="space-y-2">
          <Label>Tab</Label>
          <Select value={section} onValueChange={setSection}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {SECTIONS.map((s) => (<SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>))}
            </SelectContent>
          </Select>
        </div>

        <div className="rounded-md border divide-y max-h-64 overflow-y-auto">
          {shown.length === 0 && !error && (
            <p className="p-3 text-sm text-muted-foreground">No brands saved for this tab yet. It uses the built-in list until you add one.</p>
          )}
          {shown.map((b) => (
            <div key={b.id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>{b.name}</span>
              <Button size="icon" variant="ghost" disabled={busy} onClick={() => remove(b)}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <Input
            value={name}
            placeholder="New brand name"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
          />
          <Button onClick={add} disabled={busy || !name.trim()}>
            <Plus className="h-4 w-4 mr-1" />
            Add
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The brand is a label on the device. It does not change the price: set the price in the price list or on the device.
        </p>
      </DialogContent>
    </Dialog>
  );
}
