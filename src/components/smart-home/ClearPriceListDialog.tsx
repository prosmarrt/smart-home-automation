import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { devicePricesApi } from '@/db/api';
import { typeOf } from '@/utils/priceSheetMap';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCleared: () => void;
}

const WORD = 'CLEAR';

/** Empties the whole price list so a fresh sheet can be uploaded. Offers an Excel backup first and asks to type CLEAR. */
export default function ClearPriceListDialog({ open, onOpenChange, onCleared }: Props) {
  const { toast } = useToast();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [backedUp, setBackedUp] = useState(false);

  const close = (o: boolean) => {
    if (busy) return;
    if (!o) { setTyped(''); setBackedUp(false); }
    onOpenChange(o);
  };

  const backup = async () => {
    try {
      const XLSX = await import('xlsx');
      const rows = await devicePricesApi.getAll();
      const wb = XLSX.utils.book_new();
      // the same columns as the upload template, so it can be uploaded again
      const sheet = rows.map((r) => ({
        Category: r.category === 'custom_device' ? (r.device_name ?? 'custom_device') : r.category,
        Protocol: r.protocol ?? '',
        Gang: r.gang ?? '',
        Type: typeOf(r),
        'Unit Price': Number(r.unit_price ?? 0),
        'Cost Price': Number(r.cost_price ?? 0),
        Section: r.section ?? '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet.length ? sheet : [{ Note: 'Price list is empty' }]), 'Price List');
      // every column of every row, for a complete record
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? (rows as unknown as Record<string, unknown>[]) : [{ Note: 'Price list is empty' }]), 'All columns');
      XLSX.writeFile(wb, `Price_List_Backup_${new Date().toISOString().slice(0, 10)}.xlsx`);
      setBackedUp(true);
    } catch (e) {
      toast({ title: 'Backup failed', description: e instanceof Error ? e.message : 'Could not read the price list.', variant: 'destructive' });
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      const n = await devicePricesApi.deleteAll();
      toast({ title: 'Price list cleared', description: `${n} price row(s) deleted. Upload your new price sheet now.` });
      onCleared();
      setTyped(''); setBackedUp(false);
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Could not clear the price list', description: e instanceof Error ? e.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive"><Trash2 className="h-5 w-5" />Clear the whole price list</DialogTitle>
          <DialogDescription>Deletes every price. Then upload your new price sheet to start clean.</DialogDescription>
        </DialogHeader>

        <Alert variant="destructive">
          <AlertTitle>This cannot be undone</AlertTitle>
          <AlertDescription>
            Quotations keep the prices they already have, but the price list becomes empty until you upload a sheet.
            Pending price-approval requests are removed too.
          </AlertDescription>
        </Alert>

        <div className="space-y-3 text-sm">
          <div>
            <p className="mb-2">1. Download a backup of the current price list (recommended):</p>
            <Button variant="outline" onClick={backup} disabled={busy}>
              <Download className="h-4 w-4 mr-2" />
              {backedUp ? 'Backup downloaded - download again' : 'Download backup (Excel)'}
            </Button>
          </div>
          <div>
            <p className="mb-2">2. Type <strong>{WORD}</strong> to confirm:</p>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={WORD} disabled={busy} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={clear} disabled={busy || typed.trim().toUpperCase() !== WORD}>
            {busy ? 'Clearing...' : 'Clear price list'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
