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
  // The ICU rule's switch type may be carried on the device itself or in its config (the ICU
  // calculator reads it from the config), so accept both.
  const deviceSwitchType = (device.config?.switch_type as string | undefined) ?? device.switch_type ?? null;
  let best: ICUItem | undefined;
  let bestScore = -1;
  for (const it of items) {
    if (it.device_category !== device.category) continue;
    if (it.gang && String(it.gang) !== String(device.gang ?? '')) continue;
    if (it.switch_type && String(it.switch_type) !== String(deviceSwitchType ?? '')) continue;
    const score = (it.gang ? 1 : 0) + (it.switch_type ? 1 : 0);
    if (score > bestScore) { best = it; bestScore = score; }
  }
  return best;
}

// True when the device carries installation and its installation is settled: either an amount typed
// on the line, or an ICU rule for it. Items that never carry installation (hard disk, memory card)
// need no rule.
export function hasICURule(device: Device, data: InstallWeightData): boolean {
  if (!carriesInstallation(device.category)) return true;
  if (directInstallationPrice(device) !== null) return true;
  return matchItem(device, data.items) !== undefined;
}

// The devices that need installation but have no matching ICU rule. They carry zero installation
// until the rule is added, so the app shows them to whoever builds the quotation. A line with an
// amount typed on it is settled, so it is not listed.
export function devicesWithoutICURule(devices: Device[], data: InstallWeightData): Device[] {
  return devices.filter((d) => carriesInstallation(d.category) && directInstallationPrice(d) === null && !matchItem(d, data.items));
}

// Installation weight of a device, in EGP so a typed installation amount can sit in the same split:
// ICU value x quantity x rate (a fixed-price item counts as its fixed price), or the amount typed on
// an installation-only line. Not price of the device. 0 = this device carries no installation.
export function installWeight(device: Device, data: InstallWeightData): number {
  if (!carriesInstallation(device.category)) return 0;
  const direct = directInstallationPrice(device);
  if (direct !== null) return direct;
  const item = matchItem(device, data.items);
  if (!item) return 0;
  const qty = device.category === 'cat6_cable' && device.cable_length ? device.cable_length : device.quantity;
  const rate = data.rate > 0 ? data.rate : 1;
  const units = item.pricing_mode === 'fixed'
    ? Number(item.fixed_price ?? 0) / rate
    : Number(item.icu_value) || 0;
  return units * qty * rate;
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

// Installation amount typed on an installation-only line (the line's own installation, in EGP).
// When it is set it is that line's installation and the ICU rule is not used for the line;
// when it is empty the line falls back to the smart lock ICU rule.
export const INSTALLATION_ONLY_PRICE_KEY = 'installation_price';

export function directInstallationPrice(device: Device): number | null {
  if (!isInstallationOnly(device)) return null;
  const config = device?.config as Record<string, unknown> | null | undefined;
  const raw = config ? config[INSTALLATION_ONLY_PRICE_KEY] : null;
  if (raw === null || raw === undefined || raw === '') return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

// What the line's installation reads as: the amount typed on it, or the ICU rule it falls back to.
export function installationOnlyPriceText(device: Device): string {
  const direct = directInstallationPrice(device);
  return direct !== null ? `EGP ${direct.toFixed(2)}` : 'from the ICU rule';
}

// ── The installation amount shown on the line itself ───────────────────────
// An installation-only line carries no equipment price, so its row has no number of its own unless the
// installation is printed on it. This is that number, in EGP: the amount typed on the line, or the smart
// lock ICU rule it falls back to (ICU value x quantity x rate, a fixed-price rule counting as its fixed
// price). 0 means neither, so the line still has no installation.
export function lineInstallationAmount(device: Device, data: InstallWeightData): number {
  return installWeight(device, data);
}

// Where that amount comes from, so the row can say it next to the number.
export type LineInstallationSource = 'typed' | 'icu' | 'none';

export function lineInstallationSource(device: Device, data: InstallWeightData): LineInstallationSource {
  if (directInstallationPrice(device) !== null) return 'typed';
  return matchItem(device, data.items) ? 'icu' : 'none';
}

// Short caption printed under the amount: "set on the line" / "from the ICU rule" / "no ICU rule yet".
export function lineInstallationSourceText(device: Device, data: InstallWeightData): string {
  const source = lineInstallationSource(device, data);
  if (source === 'typed') return 'set on the line';
  if (source === 'icu') return 'from the ICU rule';
  return 'no ICU rule yet';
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
