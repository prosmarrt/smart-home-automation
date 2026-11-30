import { useState } from 'react';
import { Upload, Download, FileSpreadsheet, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { devicePricesApi } from '@/db/api';
import * as XLSX from 'xlsx';
import { mapPriceRow, configKey } from '@/utils/priceSheetMap';

interface ExcelImportProps {
  onImportComplete: () => void;
}

interface PriceRow {
  category: string;
  protocol?: string;
  gang?: string;
  intercom_type?: string;
  unit_price: number;
}

export default function ExcelImport({ onImportComplete }: ExcelImportProps) {
  const [importing, setImporting] = useState(false);
  const [importResults, setImportResults] = useState<{
    success: number;
    failed: number;
    errors: string[];
    warnings: string[];
  } | null>(null);
  const { toast } = useToast();

  const downloadTemplate = () => {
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
      { Category: 'camera', Protocol: 'wifi', Gang: '', Type: '', 'Unit Price': 800.0 }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pricing Template');

    ws['!cols'] = [
      { wch: 24 },
      { wch: 15 },
      { wch: 10 },
      { wch: 18 },
      { wch: 15 }
    ];

    XLSX.writeFile(wb, 'Smart_Home_Pricing_Template.xlsx');

    toast({
      title: 'Template Downloaded',
      description: 'Excel template has been downloaded successfully.'
    });
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setImportResults(null);

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];

      const results = {
        success: 0,
        failed: 0,
        errors: [] as string[],
        warnings: [] as string[]
      };
      const seen = new Map<string, { row: number; price: number }>();

      for (let i = 0; i < jsonData.length; i++) {
        const raw = jsonData[i];
        const rowNum = i + 2;
        // header names are matched loosely (case / spaces), e.g. " Type"
        const row: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(raw)) row[String(k).trim().toLowerCase().replace(/\s+/g, '_')] = v;
        if (row.category == null || String(row.category).trim() === '') continue; // empty line

        try {
          const mapped = mapPriceRow({
            category: row.category,
            protocol: row.protocol,
            gang: row.gang,
            variant: row.type ?? row.intercom_type ?? row.variant, // "Type" is the column name; old sheets with "Intercom Type" still work
            price: row.unit_price ?? row.price,
            cost: row.cost_price ?? row.cost,
          });
          if (typeof mapped === 'string') {
            results.errors.push(`Row ${rowNum}: ${mapped}`);
            results.failed++;
            continue;
          }
          const priceData: any = { ...mapped };
          delete priceData.isNew;
          if (mapped.isNew) results.warnings.push(`Row ${rowNum}: "${mapped.device_name}" is a new product - added to the price list as a Custom device. Add it to a quotation from Devices > Custom > saved templates.`);

          // two rows with the same configuration overwrite each other in the database: tell the user
          const key = configKey(mapped);
          const prev = seen.get(key);
          if (prev) {
            results.warnings.push(`Rows ${prev.row} and ${rowNum} have the same configuration (${mapped.category}${mapped.protocol ? ' / ' + mapped.protocol : ''}${mapped.gang ? ' / ' + mapped.gang + ' gang' : ''}): ${prev.price} vs ${mapped.unit_price}. Only ${mapped.unit_price} is kept. Give them a different Protocol / Gang / variant if both are needed.`);
          }
          seen.set(key, { row: rowNum, price: mapped.unit_price });

          await devicePricesApi.upsert(priceData);
          results.success++;
        } catch (error) {
          results.errors.push(`Row ${rowNum}: ${error instanceof Error ? error.message : 'Unknown error'}`);
          results.failed++;
        }
      }

      setImportResults(results);

      if (results.success > 0) {
        toast({
          title: 'Import Complete',
          description: `Successfully imported ${results.success} price records.`
        });
        onImportComplete();
      }

      if (results.failed > 0) {
        toast({
          title: 'Import Completed with Errors',
          description: `${results.failed} records failed to import. Check details below.`,
          variant: 'destructive'
        });
      }
    } catch (error) {
      console.error('Error importing Excel file:', error);
      toast({
        title: 'Import Failed',
        description: error instanceof Error ? error.message : 'Failed to import Excel file.',
        variant: 'destructive'
      });
    } finally {
      setImporting(false);
      event.target.value = '';
    }
  };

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
            </ul>
            <p className="text-sm mt-2">Download the template to see the exact format.</p>
          </AlertDescription>
        </Alert>

        {importResults && (
          <Alert variant={importResults.failed > 0 ? 'destructive' : 'default'}>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Import Results</AlertTitle>
            <AlertDescription className="space-y-2 mt-2">
              <p>Successfully imported: <strong>{importResults.success}</strong> records</p>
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
                  <p>Failed: <strong>{importResults.failed}</strong> records</p>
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
    </Card>
  );
}
