import { useRef, useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { buildQuotationFromSurvey, parseSurveyFile, type BuiltQuotation } from '@/utils/surveyImport';
import { loadPriceRows } from '@/utils/priceResolver';
import type { ClientInfoSectionRef } from './ClientInfoSection';

interface Props {
  clientInfoRef: React.RefObject<ClientInfoSectionRef | null>;
  /** Receives the finished quotation (rooms, devices, client). The page saves it as a Draft that waits for approval. */
  onImported: (built: BuiltQuotation) => Promise<void> | void;
  disabled?: boolean;
}

const list = (label: string, a: string[]) => (a.length ? `${label} (${a.length}): ${a.slice(0, 6).join('، ')}${a.length > 6 ? '…' : ''}` : '');

// "رفع معاينة": reads a PROSMART_SURVEY .xlsx from prosmart-field and builds a normal quotation:
// one room per surveyed room, categorised devices priced from the price list, client data from the survey.
// The result is saved as a Draft quotation and waits for the admin's approval.
export default function SurveyImportButton({ clientInfoRef, onImported, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const handle = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await parseSurveyFile(file);
      if (!parsed.rows.length) throw new Error('الملف مفيهوش أي أجهزة.');

      // whole price list once (so a duplicate / missing row can never silently give 0)
      const priceRows = await loadPriceRows();
      if (!priceRows.length) throw new Error('قايمة الأسعار فاضية. ارفع ملف الأسعار من Pricing الأول.');

      const cur = clientInfoRef.current?.getClientInfo();
      const built = buildQuotationFromSurvey(parsed, priceRows, { phone_number: cur?.phone_number, project_code: cur?.project_code });
      await onImported(built);

      const r = built.report;
      const lines = [
        `${built.rooms.length} غرفة · ${built.devices.length} صنف — اتحفظت كمقايسة مستنية الموافقة`,
        list('من غير سعر في القايمة', r.unpriced),
        list('مالهاش فئة (Custom)', r.custom),
        list('سعرها محسوب من سعر أساسي', r.derived),
        list('سعرها من بروتوكول تاني', r.fallback),
        ...r.assumed,
        ...r.notes,
      ].filter(Boolean);
      toast({ title: 'تم استيراد المعاينة', description: lines.join('\n') });
    } catch (err) {
      toast({ title: 'فشل استيراد المعاينة', description: err instanceof Error ? err.message : 'حصل خطأ', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={handle} />
      <Button type="button" variant="outline" disabled={busy || disabled} onClick={() => inputRef.current?.click()}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
        رفع معاينة
      </Button>
    </>
  );
}
