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

export function matchItem(device: Device, items: ICUItem[]): ICUItem | undefined {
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

// True when the device carries installation and the ICU list has a rule for it.
// Items that never carry installation (hard disk, memory card) need no rule.
export function hasICURule(device: Device, data: InstallWeightData): boolean {
  if (!carriesInstallation(device.category)) return true;
  return matchItem(device, data.items) !== undefined;
}

// The devices that need installation but have no matching ICU rule. They carry zero installation
// until the rule is added, so the app shows them to whoever builds the quotation.
export function devicesWithoutICURule(devices: Device[], data: InstallWeightData): Device[] {
  return devices.filter((d) => carriesInstallation(d.category) && !matchItem(d, data.items));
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

// Weight used for splitting the installation / service fee across items and rooms: ICU units x quantity.
// A device with no matching ICU rule carries 0. Never falls back to device price.
export function makeWeightOf(_devices: Device[], data: InstallWeightData): (d: Device) => number {
  return (d) => installWeight(d, data);
}

// ── Client-supplied devices (installation only) ─────────────────────────────
// Some clients bring their own smart lock and ProSmart only installs it. Such a line carries no
// equipment price and no equipment VAT; it still takes its installation from the ICU rule, so it
// appears in the room service fee split like any other device. The flag lives in the device's
// existing config JSON, so no database migration is needed and saved quotations keep it.
export const INSTALLATION_ONLY_TEXT = 'Installation only';
export const INSTALLATION_ONLY_NOTE = 'client supplies the lock';

export function isInstallationOnly(device: Device): boolean {
  const config = device?.config as Record<string, unknown> | null | undefined;
  return !!config && typeof config === 'object' && (config as Record<string, unknown>).installation_only === true;
}

// Equipment price of a line: zero for an installation-only line, whatever the row carries.
export function equipmentPrice(device: Device): number {
  return isInstallationOnly(device) ? 0 : Number(device.unit_price) || 0;
}

export function equipmentLineTotal(device: Device): number {
  const qty = device.category === 'cat6_cable' && device.cable_length ? device.cable_length : device.quantity;
  return equipmentPrice(device) * (Number(qty) || 0);
}

// Name for an installation-only line that has no name of its own.
export function installationOnlyLabel(categoryLabel: string): string {
  return `${categoryLabel} — ${INSTALLATION_ONLY_TEXT} (${INSTALLATION_ONLY_NOTE})`;
}
