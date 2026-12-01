import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { devicesApi } from '@/db/api';
import { findPrice, loadPriceRows } from '@/utils/priceResolver';
import type { Device, DevicePrice, IntercomType, Protocol } from '@/types/types';
import { productLabel } from '@/utils/priceSheetMap';

interface Props {
  devices: Device[];
  onDevicesChange: (devices: Device[]) => void;
  isEditMode?: boolean;
}

const SWITCH_CATS = ['touch_switch', 'mini_switch'];
// every switch family is always offered in Wi-Fi and Zigbee; Matter / KNX / ... appear when the price list has a price for them
const BASE_PROTOCOLS: Protocol[] = ['wifi', 'zigbee'];
const PROTOCOL_ORDER: string[] = ['wifi', 'zigbee', 'matter', 'knx', 'wired', 'lan'];
const PROTOCOL_LABEL: Record<string, string> = { wifi: 'Wi-Fi', zigbee: 'Zigbee', matter: 'Matter', knx: 'KNX', wired: 'Wired', lan: 'LAN' };
const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();
const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });

/**
 * Same switch quantities, priced every way the price list allows: Touch / Mini, each in Wi-Fi / Zigbee (and Matter, KNX ...).
 * Shows the total of each option; "Apply" converts every switch in the quotation to that option.
 * The hub follows the choice: Zigbee and Matter devices share one hub, which is added when one of them needs it
 * and removed when no device is left on Zigbee or Matter.
 */
export default function SwitchPricingOptions({ devices, onDevicesChange, isEditMode = false }: Props) {
  const { toast } = useToast();
  const [rows, setRows] = useState<DevicePrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState<string | null>(null);
  const switches = useMemo(() => devices.filter((d) => SWITCH_CATS.includes(d.category)), [devices]);

  useEffect(() => {
    let live = true;
    loadPriceRows()
      .then((r) => live && setRows(r))
      .catch(() => live && setRows([]))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  if (switches.length === 0) return null;

  // one card per switch family x protocol
  const opts: { key: string; label: string; category: string; protocol: Protocol }[] = [];
  for (const category of SWITCH_CATS) {
    const protocols = new Set<string>(BASE_PROTOCOLS);
    for (const r of rows) {
      if (r.category === category && r.protocol && Number(r.unit_price) > 0) protocols.add(String(r.protocol));
    }
    const ordered = [...protocols].sort((x, y) => {
      const ix = PROTOCOL_ORDER.indexOf(x); const iy = PROTOCOL_ORDER.indexOf(y);
      return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy);
    });
    for (const protocol of ordered) {
      opts.push({
        key: `${category}:${protocol}`,
        label: `${productLabel(category)} — ${PROTOCOL_LABEL[protocol] ?? protocol.toUpperCase()}`,
        category,
        protocol: protocol as Protocol,
      });
    }
  }

  const gangLabel = (d: Device) => `${d.gang ?? '1'} Gang`;
  const currentTotal = switches.reduce((s, d) => s + d.unit_price * d.quantity, 0);
  const qtyTotal = switches.reduce((s, d) => s + d.quantity, 0);

  const priceOf = (o: (typeof opts)[number], d: Device) => {
    // keep the device's Type (flat / concave ...) when the target product has it, else take the base price
    const keepType = !!d.intercom_type && rows.some(
      (r) => r.category === o.category && (!r.protocol || r.protocol === o.protocol) && lc(r.intercom_type) === lc(d.intercom_type) && Number(r.unit_price) > 0
    );
    const price = findPrice(rows, { category: o.category, protocol: o.protocol, gang: d.gang ?? '1', intercom_type: keepType ? d.intercom_type : null });
    return { price, keepType };
  };

  const evaluate = (o: (typeof opts)[number]) => {
    let total = 0;
    const missing = new Set<string>();
    for (const d of switches) {
      const { price } = priceOf(o, d);
      if (price > 0) total += price * d.quantity;
      else missing.add(gangLabel(d));
    }
    return { total, missing: [...missing] };
  };

  const apply = async (o: (typeof opts)[number]) => {
    setApplying(o.key);
    try {
      // 1) convert every switch
      let updated: Device[] = devices.map((d) => {
        if (!SWITCH_CATS.includes(d.category)) return d;
        const { price, keepType } = priceOf(o, d);
        return { ...d, category: o.category as Device['category'], protocol: o.protocol, unit_price: price, intercom_type: keepType ? d.intercom_type : undefined };
      });
      if (!isEditMode) {
        // normal mode: the devices live in the database draft
        await Promise.all(
          updated
            .filter((d, i) => d !== devices[i])
            .map((d) => devicesApi.update(d.id, {
              category: d.category, protocol: d.protocol, unit_price: d.unit_price,
              intercom_type: (d.intercom_type ?? null) as IntercomType | undefined,
            })),
        );
      }

      // 2) the hub: Zigbee and Matter devices share one hub, so both count together.
      //    A hub is needed while any device still talks Zigbee or Matter; when none does, every hub goes.
      const isHub = (d: Device) => d.category === 'zigbee_hub' || d.category === 'matter_hub';
      const needsHub = (d: Device) => !isHub(d) && (d.protocol === 'zigbee' || d.protocol === 'matter');
      const hubUsers = updated.filter(needsHub);
      const hubs = updated.filter(isHub);
      let hubNote = '';
      if (hubUsers.length > 0 && hubs.length === 0) {
        const kind = hubUsers.some((d) => d.protocol === 'zigbee') ? 'zigbee' : 'matter';
        const hubCategory = kind === 'zigbee' ? 'zigbee_hub' : 'matter_hub';
        const hubPrice = findPrice(rows, { category: hubCategory, protocol: kind });
        const hubData = { room_id: null, category: hubCategory as Device['category'], protocol: kind as Protocol, quantity: 1, unit_price: hubPrice, vat_rate: 0 };
        const hub: Device = isEditMode
          ? ({ id: `temp-${Date.now()}-${Math.random()}`, user_id: 'temp', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...hubData } as Device)
          : await devicesApi.create(hubData);
        updated = [...updated, hub];
        hubNote = hubPrice > 0 ? `اتضاف ${kind === 'zigbee' ? 'Zigbee' : 'Matter'} Hub.` : 'اتضاف Hub بسعر 0 (مفيش سعر ليه في القايمة).';
      } else if (hubUsers.length === 0 && hubs.length > 0) {
        if (!isEditMode) await Promise.all(hubs.map((h) => devicesApi.delete(h.id)));
        const hubIds = new Set(hubs.map((h) => h.id));
        updated = updated.filter((d) => !hubIds.has(d.id));
        hubNote = 'اتشال الـ Hub (Zigbee / Matter) لأنه ملوش لازمة دلوقتي.';
      } else if (hubUsers.length > 0 && hubs.length > 0 && o.protocol !== 'zigbee' && o.protocol !== 'matter') {
        hubNote = `الـ Hub فضل لأن لسه في ${hubUsers.length} جهاز Zigbee / Matter تاني.`;
      }

      onDevicesChange(updated);
      const miss = evaluate(o).missing;
      const parts = [
        miss.length ? `مفيش سعر في القايمة لـ: ${miss.join('، ')} (اتحطت بسعر 0، سعّرها من Pricing).` : 'دوس Save Quotation عشان تحفظ التغيير.',
        hubNote,
      ].filter(Boolean);
      toast({
        title: `اتسعّرت السويتشات: ${o.label}`,
        description: parts.join(' '),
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
        {loading && <p className="text-sm text-muted-foreground">جاري تحميل الأسعار...</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
