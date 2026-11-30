import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { devicesApi } from '@/db/api';
import { findPrice, loadPriceRows } from '@/utils/priceResolver';
import type { Device, DevicePrice, Protocol } from '@/types/types';

interface Props {
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
}

type OptKey = 'touch' | 'mini_wifi' | 'mini_zigbee';
const SWITCH_CATS = ['touch_switch', 'mini_switch'];
const TOUCH_PROTOCOLS: Protocol[] = ['wifi', 'zigbee', 'matter', 'knx'];
const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });

/**
 * Same switch quantities, priced three ways: Touch / Mini Switch (Wi-Fi) / Mini Switch (Zigbee).
 * Shows the total of each option from the price list; "Apply" converts every switch in the quotation to that option.
 */
export default function SwitchPricingOptions({ devices, onDevicesChange, isEditMode = false }: Props) {
  const { toast } = useToast();
  const [rows, setRows] = useState<DevicePrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState<OptKey | null>(null);
  const switches = useMemo(() => devices.filter((d) => SWITCH_CATS.includes(d.category)), [devices]);
  const firstTouch = switches.find((d) => d.category === 'touch_switch')?.protocol ?? null;
  const [touchProtocol, setTouchProtocol] = useState<Protocol>((firstTouch as Protocol) ?? 'wifi');

  useEffect(() => {
    let live = true;
    loadPriceRows()
      .then((r) => live && setRows(r))
      .catch(() => live && setRows([]))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  if (switches.length === 0) return null;

  const opts: { key: OptKey; label: string; category: string; protocol: Protocol }[] = [
    { key: 'touch', label: `Touch Light Switch (${touchProtocol.toUpperCase()})`, category: 'touch_switch', protocol: touchProtocol },
    { key: 'mini_wifi', label: 'Mini Light Switch — Wi-Fi', category: 'mini_switch', protocol: 'wifi' },
    { key: 'mini_zigbee', label: 'Mini Light Switch — Zigbee', category: 'mini_switch', protocol: 'zigbee' },
  ];

  const gangLabel = (d: Device) => `${d.gang ?? '1'} Gang`;
  const currentTotal = switches.reduce((s, d) => s + d.unit_price * d.quantity, 0);
  const qtyTotal = switches.reduce((s, d) => s + d.quantity, 0);

  const evaluate = (o: (typeof opts)[number]) => {
    let total = 0;
    const missing = new Set<string>();
    for (const d of switches) {
      const p = findPrice(rows, { category: o.category, protocol: o.protocol, gang: d.gang ?? '1' });
      if (p > 0) total += p * d.quantity;
      else missing.add(gangLabel(d));
    }
    return { total, missing: [...missing] };
  };

  const apply = async (o: (typeof opts)[number]) => {
    setApplying(o.key);
    try {
      const updated = devices.map((d) => {
        if (!SWITCH_CATS.includes(d.category)) return d;
        const p = findPrice(rows, { category: o.category, protocol: o.protocol, gang: d.gang ?? '1' });
        return { ...d, category: o.category, protocol: o.protocol, unit_price: p };
      });
      if (!isEditMode) {
        // normal mode: the devices live in the database draft
        await Promise.all(
          updated
            .filter((d, i) => d !== devices[i])
            .map((d) => devicesApi.update(d.id, { category: d.category, protocol: d.protocol, unit_price: d.unit_price })),
        );
      }
      onDevicesChange(updated);
      const miss = evaluate(o).missing;
      toast({
        title: `اتسعّرت السويتشات: ${o.label}`,
        description: miss.length ? `مفيش سعر في القايمة لـ: ${miss.join('، ')} (اتحطت بسعر 0، سعّرها من Pricing).` : 'دوس Save Quotation عشان تحفظ التغيير.',
        variant: miss.length ? 'destructive' : undefined,
      });
    } catch (err) {
      toast({ title: 'فشل تغيير التسعير', description: err instanceof Error ? err.message : 'حصل خطأ', variant: 'destructive' });
    } finally {
      setApplying(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base sm:text-lg">تسعير السويتشات بأكتر من طريقة</CardTitle>
        <CardDescription>
          {qtyTotal} سويتش في المقايسة (إجمالي حالي {money(currentTotal)} EGP). قارن بين الأنواع وبعدين اضغط تطبيق على اللي العميل يختاره.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>بروتوكول التاتش:</span>
          <Select value={touchProtocol} onValueChange={(v) => setTouchProtocol(v as Protocol)}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TOUCH_PROTOCOLS.map((p) => (<SelectItem key={p} value={p}>{p.toUpperCase()}</SelectItem>))}
            </SelectContent>
          </Select>
        </div>
        {loading && <p className="text-sm text-muted-foreground">جاري تحميل الأسعار...</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          {opts.map((o) => {
            const ev = evaluate(o);
            const active = switches.every((d) => d.category === o.category && d.protocol === o.protocol);
            return (
              <div key={o.key} className={`rounded-lg border p-3 space-y-2 ${active ? 'border-primary bg-primary/5' : ''}`}>
                <div className="font-semibold text-sm">{o.label}</div>
                <div className="text-xl font-bold">{ev.missing.length === switches.length ? '—' : `${money(ev.total)} EGP`}</div>
                {ev.missing.length > 0 && (
                  <p className="text-xs text-destructive">مفيش سعر لـ: {ev.missing.join('، ')}</p>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={active ? 'secondary' : 'default'}
                  disabled={loading || active || applying !== null || ev.missing.length === switches.length}
                  onClick={() => apply(o)}
                  className="w-full"
                >
                  {applying === o.key ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : active ? <Check className="mr-2 h-4 w-4" /> : null}
                  {active ? 'مطبّق حاليًا' : 'تطبيق'}
                </Button>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
