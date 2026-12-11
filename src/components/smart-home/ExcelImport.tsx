import { useState } from 'react';
import { Upload, Download, FileSpreadsheet, AlertCircle, TrendingUp, TrendingDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { devicePricesApi, quotationsApi } from '@/db/api';
import { mapPriceRow, dedupeKey, misfiledPatch, nvrPatch, productLabel } from '@/utils/priceSheetMap';
import type { DevicePrice, Quotation } from '@/types/types';

interface ExcelImportProps {
  onImportComplete: () => void;
}

/** What the import will do with one sheet row, decided BEFORE anything is written. */
interface PlanItem {
  rowNum: number;
  label: string;
  record: any;
  existingId?: string;
  oldPrice?: number;
  newPrice: number;
  kind: 'new' | 'unchanged' | 'increase' | 'decrease' | 'cost';
}

type Scope = 'list' | 'all' | 'one';

/** Housekeeping found in the EXISTING price list: duplicate rows to delete, misfiled rows to move to the right product. */
interface Cleanup {
  remove: { id: string; label: string }[];
  fix: { id: string; label: string; patch: Record<string, string | null> }[];
}

interface ImportResults {
  added: number;
  updated: number;
  removed: number;
  fixed: number;
  skipped: number;
  failed: number;
  errors: string[];
  warnings: string[];
}

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
const SECTION_NAME: Record<string, string> = {
  switches: 'Switches', shading: 'Shading', 'smart-plugs': 'Smart Plugs', 'ir-remotes': 'IR Remotes', sensors: 'Sensors',
  valves: 'Valves', intercom: 'Intercom', 'smart-lock': 'Smart Lock', 'cctv-security': 'CCTV & Security', 'central-control': 'Central Control',
  'alexa-devices': 'Alexa Devices', 'central-control-screens': 'Central Control Screens',
  hubs: 'Hubs', networking: 'Networking', custom: 'Custom',
};
const sameMoney = (a: number, b: number) => Math.abs(Number(a) - Number(b)) < 0.005;
const fmtMoney = (n: number) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });

/** Supabase errors are plain objects, not Error instances: read their message (and details / hint / code) instead of 'Unknown error' */
const errText = (e: unknown): string => {
  if (e instanceof Error) return e.message;
  const o = e as { message?: string; details?: string; hint?: string; code?: string } | null;
  if (o && typeof o === 'object') {
    const t = [o.message, o.details, o.hint, o.code ? `(code ${o.code})` : ''].filter(Boolean).join(' - ');
    if (t) return t;
  }
  return typeof e === 'string' && e ? e : 'Unknown error';
};

export default function ExcelImport({ onImportComplete }: ExcelImportProps) {
  const [importing, setImporting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [importResults, setImportResults] = useState<ImportResults | null>(null);
  const [plan, setPlan] = useState<PlanItem[] | null>(null);
  const [cleanup, setCleanup] = useState<Cleanup>({ remove: [], fix: [] });
  const [doCleanup, setDoCleanup] = useState(true);
  const [planErrors, setPlanErrors] = useState<string[]>([]);
  const [planWarnings, setPlanWarnings] = useState<string[]>([]);
  const [scope, setScope] = useState<Scope>('list');
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [quotationId, setQuotationId] = useState<string>('');
  const { toast } = useToast();

  const downloadTemplate = async () => {
    const XLSX = await import('xlsx');
    // "Type" is a generic column: it is NOT tied to intercom. Use it for any product variant
    // (lan / wireless, flat / concave, wall_mount / ceiling_mount, doorbell, ...). Leave empty when not needed.
    const templateData = [
      { Category: 'mini_light_switch', Protocol: 'zigbee', Gang: '1', Type: 'flat', 'Unit Price': 150.0 },
      { Category: 'mini_light_switch', Protocol: 'zigbee', Gang: '1', Type: 'concave', 'Unit Price': 160.0 },
      { Category: 'touch_light_switch', Protocol: 'matter', Gang: '2', Type: 'flat', 'Unit Price': 200.0 },
      { Category: 'touch_light_switch', Protocol: 'matter', Gang: '2', Type: 'concave', 'Unit Price': 210.0 },
      { Category: 'smart_plug_16_amp', Protocol: 'wifi', Gang: '', Type: '', 'Unit Price': 120.0 },
      { Category: 'intercom', Protocol: 'lan', Gang: '', Type: 'lan', 'Unit Price': 500.0 },
      { Category: 'intercom', Protocol: 'wifi', Gang: '', Type: 'wireless', 'Unit Price': 650.0 },
      { Category: 'camera', Protocol: 'wifi', Gang: '', Type: '', 'Unit Price': 800.0 },
      // a product the app does not know yet: "Section" says in which quotation tab it is listed
      { Category: 'Video Doorbell Pro', Protocol: 'wifi', Gang: '', Type: 'wireless', 'Unit Price': 1200.0, Section: 'intercom' },
      // cameras: megapixels / indoor / outdoor in the Type column, the brand in the Brand column (optional)
      { Category: 'Camera', Protocol: 'lan', Gang: '', Type: '2mp indoor', 'Unit Price': 1550.0, Brand: 'Hikvision' },
      { Category: 'Camera', Protocol: 'lan', Gang: '', Type: '4mp outdoor', 'Unit Price': 2100.0, Brand: 'Hikvision' },
      { Category: 'Camera', Protocol: 'wifi', Gang: '', Type: '2mp indoor', 'Unit Price': 1650.0, Brand: 'Tapo' },
      // mesh systems: one row per model, they all appear in the Mesh dropdown
      { Category: 'TP-Link Deco Mesh 2-Pack', Protocol: 'lan', Gang: '', Type: '', 'Unit Price': 5200.0, Brand: 'TP-Link' },
      { Category: 'TP-Link Deco Mesh 3-Pack', Protocol: 'lan', Gang: '', Type: '', 'Unit Price': 7400.0, Brand: 'TP-Link' },
      // access points: one row per model, they all appear in the Access Point dropdown of the Networking tab
      { Category: 'Tenda AP i24', Protocol: 'lan', Gang: '', Type: '', 'Unit Price': 1800.0, Brand: 'Tenda', Section: 'networking' },
      { Category: 'TP-Link EAP245', Protocol: 'lan', Gang: '', Type: '', 'Unit Price': 2400.0, Brand: 'TP-Link', Section: 'networking' },
      { Category: 'Cisco AIR-CAP3702I', Protocol: 'lan', Gang: '', Type: '', 'Unit Price': 3100.0, Brand: 'Cisco', Section: 'networking' },
      // hubs: Type = wired or wireless
      { Category: 'Zigbee Hub', Protocol: 'zigbee', Gang: '', Type: 'wired', 'Unit Price': 1500.0 },
      { Category: 'Zigbee Hub', Protocol: 'zigbee', Gang: '', Type: 'wireless', 'Unit Price': 1300.0 },
      { Category: 'Matter Hub', Protocol: 'matter', Gang: '', Type: 'wired', 'Unit Price': 1800.0 },
      { Category: 'Matter Hub', Protocol: 'matter', Gang: '', Type: 'wireless', 'Unit Price': 1600.0 },
      // Smart locks are a section of their own: Section = smart-lock
      { Category: 'Smart Lock Pro', Protocol: 'zigbee', Gang: '', Type: '', 'Unit Price': 6500.0, Section: 'smart-lock' },
      // Central Control has two sections of its own: alexa-devices and central-control-screens
      { Category: 'Echo Show 5', Protocol: 'wifi', Gang: '', Type: '', 'Unit Price': 3500.0, Section: 'alexa-devices' },
      { Category: 'Wall Control Screen 8', Protocol: 'wifi', Gang: '', Type: '', 'Unit Price': 9000.0, Section: 'central-control-screens' },
      // a new switch family: Section = switches puts it in the "Switch Type" dropdown of the quotation
      { Category: 'Mechanical Light Switch', Protocol: 'zigbee', Gang: '1', Type: '', 'Unit Price': 350.0, Section: 'switches' },
      { Category: 'Mechanical Light Switch', Protocol: 'wifi', Gang: '1', Type: '', 'Unit Price': 330.0, Section: 'switches' },
      { Category: 'Mechanical Shutter Switch', Protocol: 'zigbee', Gang: '1', Type: '', 'Unit Price': 380.0, Section: 'switches' },
      { Category: 'Mechanical Shutter Switch', Protocol: 'wifi', Gang: '1', Type: '', 'Unit Price': 360.0, Section: 'switches' }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pricing Template');

    ws['!cols'] = [
      { wch: 24 },
      { wch: 15 },
      { wch: 10 },
      { wch: 18 },
      { wch: 15 },
      { wch: 24 },
      { wch: 16 }
    ];

    XLSX.writeFile(wb, 'Smart_Home_Pricing_Template.xlsx');

    toast({
      title: 'Template Downloaded',
      description: 'Excel template has been downloaded successfully.'
    });
  };

  /** Step 1: read the sheet and compare it with the price list. Nothing is written here. */
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setImportResults(null);

    try {
      const XLSX = await import('xlsx');
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];

      // the current price list. First it is cleaned in memory: misfiled rows ("Touch Switch 1G" saved as a custom
      // device) are moved to their real product, then rows with the same configuration are collapsed to the newest one.
      const existing: DevicePrice[] = await devicePricesApi.getAll();
      const labelOf = (r: Record<string, any>) =>
        [r.device_name || productLabel(String(r.category)), r.protocol, r.gang ? `${r.gang} gang` : '', r.intercom_type].filter(Boolean).join(' / ');
      const fix: Cleanup['fix'] = [];
      const effective = existing.map((r) => {
        const patch = misfiledPatch(r as any) ?? nvrPatch(r as any);
        if (!patch) return r;
        fix.push({ id: r.id, label: labelOf(r), patch });
        return { ...r, ...patch } as unknown as DevicePrice;
      });
      const groups = new Map<string, DevicePrice[]>();
      for (const e of effective) {
        const k = dedupeKey(e as unknown as Record<string, unknown>);
        groups.set(k, [...(groups.get(k) ?? []), e]);
      }
      const byKey = new Map<string, DevicePrice>(); // the row that stays for each configuration
      const remove: Cleanup['remove'] = [];
      for (const [k, rows] of groups) {
        const sorted = [...rows].sort((x, y) => String(y.updated_at).localeCompare(String(x.updated_at)));
        byKey.set(k, sorted[0]);
        for (const dup of sorted.slice(1)) remove.push({ id: dup.id, label: labelOf(dup as unknown as Record<string, any>) });
      }
      const removedIds = new Set(remove.map((x) => x.id));
      setCleanup({ remove, fix: fix.filter((f) => !removedIds.has(f.id)) });
      setDoCleanup(true);

      const errors: string[] = [];
      const warnings: string[] = [];
      const announced = new Set<string>();
      const notes: string[] = []; // where each new product will appear
      const items = new Map<string, PlanItem>(); // by configuration: a repeated row in the sheet replaces the earlier one
      const seen = new Map<string, { row: number; price: number }>();

      for (let i = 0; i < jsonData.length; i++) {
        const raw = jsonData[i];
        const rowNum = i + 2;
        // header names are matched loosely (case / spaces), e.g. " Type"
        const row: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(raw)) row[String(k).trim().toLowerCase().replace(/\s+/g, '_')] = v;
        if (row.category == null || String(row.category).trim() === '') continue; // empty line

        const mapped = mapPriceRow({
          category: row.category,
          protocol: row.protocol,
          gang: row.gang,
          variant: row.type ?? row.intercom_type ?? row.variant, // "Type" is the column name; old sheets with "Intercom Type" still work
          price: row.unit_price ?? row.price,
          cost: row.cost_price ?? row.cost,
          section: row.section ?? row.category_section ?? row.tab ?? row.section_name,
          brand: row.brand,
        });
        if (typeof mapped === 'string') {
          errors.push(`Row ${rowNum}: ${mapped}`);
          continue;
        }
        const priceData: any = { ...mapped };
        delete priceData.isNew;

        const key = dedupeKey(mapped as unknown as Record<string, unknown>);
        const prev = seen.get(key);
        if (prev) {
          warnings.push(`Rows ${prev.row} and ${rowNum} have the same configuration (${mapped.category}${mapped.protocol ? ' / ' + mapped.protocol : ''}${mapped.gang ? ' / ' + mapped.gang + ' gang' : ''}): ${prev.price} vs ${mapped.unit_price}. Only ${mapped.unit_price} is used. Give them a different Protocol / Gang / Type if both are needed.`);
        }
        seen.set(key, { row: rowNum, price: mapped.unit_price });

        // match against the cleaned list: same configuration (ignoring case) = the same row, never a new one
        const cur = byKey.get(dedupeKey(priceData));
        const label = [
          mapped.device_name || String(row.category).trim(),
          mapped.protocol,
          mapped.gang ? `${mapped.gang} gang` : '',
          mapped.intercom_type,
        ].filter(Boolean).join(' / ');
        if (!cur && mapped.category === 'access_point' && mapped.device_name && !announced.has(norm(mapped.device_name))) {
          announced.add(norm(mapped.device_name));
          notes.push(`"${mapped.device_name}" is a new access point: it will appear in the Access Point dropdown of the Networking tab.`);
        }
        if (mapped.isNew && mapped.device_name && !announced.has(norm(mapped.device_name))) {
          announced.add(norm(mapped.device_name));
          const sec = mapped.section;
          if (sec === 'switches') {
            notes.push(`"${mapped.device_name}" is a new product: it will appear in the Switch Type dropdown of the Switches tab.`);
          } else if (sec === 'alexa-devices' || sec === 'central-control-screens' || sec === 'smart-lock') {
            notes.push(`"${mapped.device_name}" is a new product: it will appear in the dropdown of the ${SECTION_NAME[sec]} tab.`);
          } else if (sec && sec !== 'custom') {
            notes.push(`"${mapped.device_name}" is a new product: it will appear in the ${SECTION_NAME[sec] ?? sec} tab, in "More products in this section".`);
          } else {
            notes.push(`"${mapped.device_name}" is a new product with no Section, so it goes to the Custom tab. Write a Section in the sheet (for example networking or switches) to place it in its own tab.`);
          }
        }

        let item: PlanItem;
        if (!cur) {
          item = { rowNum, label, record: priceData, newPrice: mapped.unit_price, kind: 'new' };
        } else {
          const priceSame = sameMoney(cur.unit_price, mapped.unit_price);
          const costSame = (mapped.cost_price == null || sameMoney(Number(cur.cost_price ?? 0), mapped.cost_price))
            && (mapped.section == null || mapped.section === cur.section) // a new Section also counts as a change;
          const kind: PlanItem['kind'] = !priceSame
            ? (mapped.unit_price > Number(cur.unit_price) ? 'increase' : 'decrease')
            : costSame ? 'unchanged' : 'cost';
          item = { rowNum, label, record: priceData, existingId: cur.id, oldPrice: Number(cur.unit_price), newPrice: mapped.unit_price, kind };
        }
        items.set(key, item);
      }

      const list = [...items.values()];
      setPlanErrors(errors);
      setPlanWarnings([...notes, ...warnings]);
      setScope('list');
      setQuotationId('');
      setPlan(list);

      const hasPriceChange = list.some((x) => x.kind === 'increase' || x.kind === 'decrease');
      if (hasPriceChange) {
        try {
          const all = await quotationsApi.getAll();
          setQuotations(all.filter((q) => (q.status === 'Draft' || q.status === 'Approved') && Number(q.total_paid) === 0));
        } catch {
          setQuotations([]);
        }
      }
    } catch (error) {
      console.error('Error reading Excel file:', error);
      toast({
        title: 'Import Failed',
        description: error instanceof Error ? error.message : 'Failed to read Excel file.',
        variant: 'destructive'
      });
    } finally {
      setImporting(false);
      event.target.value = '';
    }
  };

  /** Step 2: write only what changed. Unchanged rows are skipped, so nothing is duplicated. */
  const applyImport = async () => {
    if (!plan) return;
    setApplying(true);
    const results: ImportResults = {
      added: 0, updated: 0, removed: 0, fixed: 0, skipped: plan.filter((x) => x.kind === 'unchanged').length,
      failed: planErrors.length, errors: [...planErrors], warnings: [...planWarnings],
    };
    let priceChanged = false;

    // clean the price list first: move misfiled rows, then delete the duplicates (the newest row of each product stays)
    if (doCleanup) {
      for (const f of cleanup.fix) {
        try { await devicePricesApi.patch(f.id, f.patch); results.fixed++; }
        catch (error) { results.errors.push(`Could not fix "${f.label}": ${errText(error)}`); results.failed++; }
      }
      for (const d of cleanup.remove) {
        try { await devicePricesApi.delete(d.id); results.removed++; }
        catch (error) { results.errors.push(`Could not remove duplicate "${d.label}": ${errText(error)}`); results.failed++; }
      }
    }

    for (const item of plan) {
      if (item.kind === 'unchanged') continue;
      try {
        await devicePricesApi.upsert(
          { ...item.record, id: item.existingId ?? '' },
          { flagQuotations: scope === 'all' } // 'list' and 'one' never flag the other quotations
        );
        if (item.kind === 'new') results.added++;
        else results.updated++;
        if (item.kind === 'increase' || item.kind === 'decrease') priceChanged = true;
      } catch (error) {
        results.errors.push(`Row ${item.rowNum}: ${errText(error)}`);
        results.failed++;
      }
    }

    if (scope === 'one' && quotationId && priceChanged) {
      try {
        await quotationsApi.applyPriceIncrease(quotationId, 'Price sheet import');
        const q = quotations.find((x) => x.id === quotationId);
        results.warnings.push(`The new prices were applied to quotation ${q?.project_code ?? ''}.`);
      } catch (error) {
        results.errors.push(`Could not apply the prices to the quotation: ${errText(error)}`);
        results.failed++;
      }
    }

    setImportResults(results);
    setPlan(null);
    setApplying(false);

    if (results.added + results.updated + results.removed + results.fixed > 0) {
      toast({ title: 'Import Complete', description: `${results.added} added, ${results.updated} updated, ${results.removed} duplicates removed, ${results.skipped} unchanged.` });
      onImportComplete();
    } else if (results.failed === 0) {
      toast({ title: 'Nothing to import', description: 'Every row is already in the price list with the same price.' });
    }
    if (results.failed > 0) {
      toast({ title: 'Import Completed with Errors', description: `${results.failed} problem(s). Check the details below.`, variant: 'destructive' });
    }
  };

  const count = (k: PlanItem['kind']) => plan?.filter((x) => x.kind === k).length ?? 0;
  const priceChanges = plan?.filter((x) => x.kind === 'increase' || x.kind === 'decrease') ?? [];
  const hasCleanup = cleanup.remove.length + cleanup.fix.length > 0;
  const nothingToDo = plan ? plan.every((x) => x.kind === 'unchanged') && !hasCleanup : false;
  const needsQuotation = scope === 'one' && !quotationId && priceChanges.length > 0;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-primary" />
          <CardTitle>Excel Import</CardTitle>
        </div>
        <CardDescription>Import pricing data from Excel spreadsheet</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <Button
            variant="outline"
            onClick={downloadTemplate}
            className="flex-1"
          >
            <Download className="h-4 w-4 mr-2" />
            Download Template
          </Button>

          <div className="flex-1">
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileUpload}
              disabled={importing}
              className="hidden"
              id="excel-upload"
            />
            <label htmlFor="excel-upload" className="w-full">
              <Button
                variant="default"
                disabled={importing}
                className="w-full"
                asChild
              >
                <span>
                  <Upload className="h-4 w-4 mr-2" />
                  {importing ? 'Importing...' : 'Upload Excel File'}
                </span>
              </Button>
            </label>
          </div>
        </div>

        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Excel Format Requirements</AlertTitle>
          <AlertDescription className="space-y-2 mt-2">
            <p>Your Excel file should have the following columns:</p>
            <ul className="list-disc list-inside space-y-1 text-sm">
              <li><strong>Category</strong>: Device category or product name (e.g., touch_light_switch, hard_disk_drive, bullet_camera_2mp). A name that does not exist yet is added as a new product.</li>
              <li><strong>Protocol</strong>: Communication protocol (zigbee, matter, wifi, wired, lan)</li>
              <li><strong>Gang</strong>: Switch gang count (1, 2, 3, 4) - for switches only</li>
              <li><strong>Type</strong>: the device type / variant for ANY product, not only intercom (lan, wireless, flat, concave, wall_mount, ceiling_mount, doorbell ...) - optional</li>
              <li><strong>Unit Price</strong>: Price in EGP</li>
              <li><strong>Brand</strong> (optional): the brand of a camera, mesh system or any product. The same camera from two brands is two rows.</li>
              <li><strong>Access points</strong>: write the model in Category ("Tenda AP i24", "TP-Link EAP245", "Cisco AIR-CAP3702I"), the brand in Brand and the price in Unit Price (Section = networking). Every model becomes its own row in the Access Point dropdown. A row that says only "Access Point" is the generic access point price.</li>
              <li><strong>Section</strong> (optional, new products only): the quotation tab where the product appears - switches, shading, smart-plugs, ir-remotes, sensors, valves, intercom, smart-lock, cctv-security, central-control, alexa-devices, central-control-screens, hubs, networking (cables go here too) or custom. Empty = custom. A product with Section = switches is offered in the Switch Type dropdown of the Switches tab.</li>
            </ul>
            <p className="text-sm mt-2">Download the template to see the exact format.</p>
          </AlertDescription>
        </Alert>

        {importResults && (
          <Alert variant={importResults.failed > 0 ? 'destructive' : 'default'}>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Import Results</AlertTitle>
            <AlertDescription className="space-y-2 mt-2">
              <p>
                Added: <strong>{importResults.added}</strong> · Updated: <strong>{importResults.updated}</strong> · Duplicates removed: <strong>{importResults.removed}</strong> · Fixed: <strong>{importResults.fixed}</strong> · Unchanged (skipped): <strong>{importResults.skipped}</strong>
              </p>
              {importResults.warnings.length > 0 && (
                <div className="mt-2 max-h-40 overflow-y-auto">
                  <p className="font-semibold mb-1">Notes / warnings:</p>
                  <ul className="list-disc list-inside space-y-1 text-sm">
                    {importResults.warnings.map((w, index) => (<li key={index}>{w}</li>))}
                  </ul>
                </div>
              )}
              {importResults.failed > 0 && (
                <>
                  <p>Failed: <strong>{importResults.failed}</strong></p>
                  <div className="mt-2 max-h-40 overflow-y-auto">
                    <p className="font-semibold mb-1">Errors:</p>
                    <ul className="list-disc list-inside space-y-1 text-sm">
                      {importResults.errors.map((error, index) => (
                        <li key={index}>{error}</li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>

      <Dialog open={plan !== null} onOpenChange={(o) => { if (!o && !applying) setPlan(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Review the price sheet</DialogTitle>
            <DialogDescription>
              Nothing has been saved yet. Rows that already exist with the same price are skipped, so nothing is duplicated.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-sm">
            <div className="rounded-md border p-2"><div className="text-lg font-semibold">{count('new')}</div>New</div>
            <div className="rounded-md border p-2"><div className="text-lg font-semibold">{count('increase')}</div>Increased</div>
            <div className="rounded-md border p-2"><div className="text-lg font-semibold">{count('decrease')}</div>Decreased</div>
            <div className="rounded-md border p-2"><div className="text-lg font-semibold">{count('unchanged')}</div>Unchanged</div>
            <div className="rounded-md border p-2"><div className="text-lg font-semibold">{planErrors.length}</div>Errors</div>
          </div>

          {hasCleanup && (
            <div className="space-y-2 rounded-md border border-amber-500/60 p-3 text-sm">
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="checkbox" className="mt-1" checked={doCleanup} onChange={(e) => setDoCleanup(e.target.checked)} />
                <span>
                  <strong>Clean the price list</strong>
                  {cleanup.remove.length > 0 && <> - delete <strong>{cleanup.remove.length}</strong> duplicate row(s) (the newest row of each product stays)</>}
                  {cleanup.remove.length > 0 && cleanup.fix.length > 0 && ','}
                  {cleanup.fix.length > 0 && <> fix <strong>{cleanup.fix.length}</strong> row(s) saved with the wrong product or columns</>}
                </span>
              </label>
              <div className="max-h-28 overflow-y-auto text-xs text-muted-foreground space-y-0.5">
                {cleanup.remove.map((d) => (<p key={d.id}>Delete duplicate: {d.label}</p>))}
                {cleanup.fix.map((f) => (<p key={f.id}>Fix: {f.label} → {productLabel(String(f.patch.category))}{f.patch.gang ? ` / ${f.patch.gang} gang` : ''}{f.patch.nvr_channels ? ` / ${String(f.patch.nvr_channels).toUpperCase()}` : ''}</p>))}
              </div>
            </div>
          )}

          {priceChanges.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-md border divide-y text-sm">
              {priceChanges.map((x) => (
                <div key={x.rowNum} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="truncate">{x.label}</span>
                  <span className={`flex items-center gap-1 whitespace-nowrap ${x.kind === 'increase' ? 'text-green-600' : 'text-red-600'}`}>
                    {x.kind === 'increase' ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                    {fmtMoney(x.oldPrice ?? 0)} → {fmtMoney(x.newPrice)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {priceChanges.length > 0 && (
            <div className="space-y-2 rounded-md border p-3 text-sm">
              <p className="font-semibold">Apply the new prices to:</p>
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" name="scope" className="mt-1" checked={scope === 'list'} onChange={() => setScope('list')} />
                <span><strong>The price list only</strong> - quotations stay exactly as they are.</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" name="scope" className="mt-1" checked={scope === 'all'} onChange={() => setScope('all')} />
                <span><strong>The price list and all unpaid quotations</strong> - every unpaid quotation is flagged "price update pending", and you apply or ignore it on each one.</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="radio" name="scope" className="mt-1" checked={scope === 'one'} onChange={() => setScope('one')} />
                <span><strong>The price list and one specific quotation</strong> - the new prices are applied to it directly.</span>
              </label>
              {scope === 'one' && (
                <Select value={quotationId} onValueChange={setQuotationId}>
                  <SelectTrigger>
                    <SelectValue placeholder={quotations.length ? 'Choose a quotation' : 'No unpaid quotations found'} />
                  </SelectTrigger>
                  <SelectContent>
                    {quotations.map((q) => (
                      <SelectItem key={q.id} value={q.id}>
                        {q.project_code}{q.client_name ? ` - ${q.client_name}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          {(planErrors.length > 0 || planWarnings.length > 0) && (
            <div className="max-h-32 overflow-y-auto text-xs text-muted-foreground space-y-1">
              {planErrors.map((e, i) => (<p key={`e${i}`} className="text-red-600">{e}</p>))}
              {planWarnings.map((w, i) => (<p key={`w${i}`}>{w}</p>))}
            </div>
          )}

          {nothingToDo && (
            <p className="text-sm">Every row is already in the price list with the same price. There is nothing to import.</p>
          )}

          <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 border-t bg-background px-6 py-3 sm:items-center">
            <span className="mr-auto text-xs text-muted-foreground">Nothing is saved until you press Import.</span>
            <Button variant="outline" onClick={() => setPlan(null)} disabled={applying}>Cancel</Button>
            <Button onClick={applyImport} disabled={applying || nothingToDo || needsQuotation}>
              {applying ? 'Importing...' : 'Import'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
