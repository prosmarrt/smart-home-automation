import { icuItemsApi, icuSettingsApi } from '@/db/api';
import type { ICUItem } from '@/db/api';
import type { Device } from '@/types/types';

// Items that never carry installation (they go inside another device, e.g. the hard disk in the NVR).
export const NO_INSTALLATION_SHARE_CATEGORIES: string[] = ['hdd', 'memory_card'];

export function carriesInstallation(category: string): boolean {
  return !NO_INSTALLATION_SHARE_CATEGORIES.includes(category);
}

export interface InstallWeightData {
  items: ICUItem[];
  rate: number;
}

// installation units (ICU) the same way the ICU calculator defines them: the ICU list decides
export async function loadInstallWeightData(): Promise<InstallWeightData> {
  try {
    const [items, settings] = await Promise.all([icuItemsApi.listActive(), icuSettingsApi.get()]);
    return { items: items ?? [], rate: Number(settings?.icu_rate) || 0 };
  } catch {
    return { items: [], rate: 0 };
  }
}

function matchItem(device: Device, items: ICUItem[]): ICUItem | undefined {
  let best: ICUItem | undefined;
  let bestScore = -1;
  for (const it of items) {
    if (it.device_category !== device.category) continue;
    if (it.gang && String(it.gang) !== String(device.gang ?? '')) continue;
    if (it.switch_type && String(it.switch_type) !== String(device.switch_type ?? '')) continue;
    const score = (it.gang ? 1 : 0) + (it.switch_type ? 1 : 0);
    if (score > bestScore) { best = it; bestScore = score; }
  }
  return best;
}

// Installation weight of a device: ICU value x quantity (a fixed-price item counts as price / ICU rate).
// Not price of the device. 0 = this device carries no installation.
export function installWeight(device: Device, data: InstallWeightData): number {
  if (!carriesInstallation(device.category)) return 0;
  const item = matchItem(device, data.items);
  if (!item) return 0;
  const qty = device.category === 'cat6_cable' && device.cable_length ? device.cable_length : device.quantity;
  const units = item.pricing_mode === 'fixed'
    ? (data.rate > 0 ? Number(item.fixed_price ?? 0) / data.rate : 0)
    : Number(item.icu_value) || 0;
  return units * qty;
}

// Weight used for splitting. If the ICU list gives nothing at all (no list, or nothing matches),
// fall back to price over the items that carry installation, so the fee is still shown somewhere.
export function makeWeightOf(devices: Device[], data: InstallWeightData): (d: Device) => number {
  const total = devices.reduce((s, d) => s + installWeight(d, data), 0);
  if (total > 0) return (d) => installWeight(d, data);
  return (d) => {
    if (!carriesInstallation(d.category)) return 0;
    const qty = d.category === 'cat6_cable' && d.cable_length ? d.cable_length : d.quantity;
    return d.unit_price * qty;
  };
}
