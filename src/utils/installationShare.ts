import { icuItemsApi, icuSettingsApi } from '@/db/api';
import type { ICUItem } from '@/db/api';
import type { Device } from '@/types/types';
import { CATEGORY_LABELS } from '@/utils/categoryLabels';

// Items that never carry installation (they go inside another device, e.g. the hard disk in the NVR).
const NO_INSTALLATION_SHARE_CATEGORIES: string[] = ['hdd', 'memory_card'];

function carriesInstallation(category: string): boolean {
  return !NO_INSTALLATION_SHARE_CATEGORIES.includes(category);
}

export interface InstallWeightData {
  items: ICUItem[];
  rate: number;
  /** Every ICU row, active or not, so a line with no rule can be diagnosed (an inactive row is a common cause). */
  allItems?: ICUItem[];
}

// installation units (ICU) the same way the ICU calculator defines them: the ICU list decides
export async function loadInstallWeightData(): Promise<InstallWeightData> {
  try {
    const [all, settings] = await Promise.all([
      icuItemsApi.list().catch(() => icuItemsApi.listActive()),
      icuSettingsApi.get(),
    ]);
    const rows = all ?? [];
    return {
      items: rows.filter((i) => i.is_active !== false),
      rate: Number(settings?.icu_rate) || 0,
      allItems: rows,
    };
  } catch {
    return { items: [], rate: 0, allItems: [] };
  }
}

// ── Matching a device to its ICU rule ──────────────────────────────────────
// A rule's Gang / Switch Type only narrows the match when the device itself carries that field. The
// ICU form offers a Gang dropdown for every category, so a smart lock row can be saved with Gang 1
// while the smart lock device has no gang; that row used to be rejected and the line read "No ICU
// rule" even though the row was there. A field the device does not have cannot tell two rules apart,
// so it is ignored on the rule. When the device does have the value, it still has to match.
function cleanMatchValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function deviceGangValue(device: Device): string | null {
  return cleanMatchValue(device.gang);
}

function deviceSwitchTypeValue(device: Device): string | null {
  const config = device.config as Record<string, unknown> | null | undefined;
  return cleanMatchValue(config?.switch_type) ?? cleanMatchValue(device.switch_type);
}

function normaliseName(value: unknown): string | null {
  const text = cleanMatchValue(value);
  return text === null ? null : text.toLowerCase().replace(/\s+/g, ' ');
}

/**
 * The item's name as the line carries it. A line added from the price list keeps the name in
 * device_name; a line entered as a custom item keeps it in custom_name. Reading only device_name
 * left every custom-entered line nameless, so the rules pinned to its name could not match it and
 * its installation read as nothing.
 */
function deviceNameOf(device: Device): string | null {
  const own = normaliseName(device.device_name) ?? normaliseName(device.custom_name);
  if (own !== null) return own;
  // A line saved before the name was written onto it carries no name at all. Its category label is the
  // item it was added as ("Mechanical Light Switch"), so use that rather than leaving it nameless: the
  // gang still has to agree, so this cannot pick a rule for a different item.
  return normaliseName(CATEGORY_LABELS[device.category]);
}

/** "Any", "N/A", a dash or nothing at all is a wildcard, on the device or on the rule. */
function isWildcard(value: string | null): boolean {
  if (value === null) return true;
  const text = value.toLowerCase();
  return text === 'any' || text === 'n/a' || text === 'na' || text === 'none' || text === '-' || text === 'all';
}

/**
 * A rule can be pinned to one item by name (icu_items.device_name), which is what the catch-all
 * custom_device category needs: thirty-odd price items share that category, so category alone cannot
 * tell a mechanical switch from an Echo Dot or a hard disk. A pinned rule matches only the item whose
 * name it carries; it never catches anything else.
 */
export function matchItem(device: Device, items: ICUItem[]): ICUItem | undefined {
  const gang = deviceGangValue(device);
  const switchType = deviceSwitchTypeValue(device);
  const name = deviceNameOf(device);

  // One pass over the rules that are allowed to price this device.
  const bestIn = (allowed: (it: ICUItem) => boolean): ICUItem | undefined => {
    let best: ICUItem | undefined;
    let bestScore = Number.NEGATIVE_INFINITY;
    let bestRank = Number.NEGATIVE_INFINITY;

    for (const it of items) {
      if (!allowed(it)) continue;

      const ruleName = normaliseName(it.device_name);
      // A rule pinned to a name is for that item only. Everything else skips it, which is what stops a
      // mechanical switch rule from pricing an Echo Dot, and the other way round.
      const nameRank = ruleName === null ? 0 : ruleName === name ? 2 : -1;
      if (nameRank < 0) continue;

      const ruleGang = cleanMatchValue(it.gang);
      const ruleSwitchType = cleanMatchValue(it.switch_type);
      // A wildcard on either side constrains nothing: "Any" on the rule means it takes every gang or
      // switch type, and a device with none of its own cannot be told apart by that field.
      if (!isWildcard(gang) && !isWildcard(ruleGang) && ruleGang !== gang) continue;
      if (!isWildcard(switchType) && !isWildcard(ruleSwitchType) && ruleSwitchType !== switchType) continue;

      // Prefer the rule that pins the fields this device actually has. A rule that pins a field the
      // device does not have is the vaguer match, so the plain row wins over it.
      const score =
        (!isWildcard(gang) && !isWildcard(ruleGang) ? 4 : 0) +
        (!isWildcard(switchType) && !isWildcard(ruleSwitchType) ? 2 : 0) -
        (isWildcard(gang) && !isWildcard(ruleGang) ? 1 : 0) -
        (isWildcard(switchType) && !isWildcard(ruleSwitchType) ? 1 : 0);

      // A name pin beats everything: the item's own rule is the most specific match there is.
      if (nameRank > bestRank || (nameRank === bestRank && score > bestScore)) {
        best = it;
        bestScore = score;
        bestRank = nameRank;
      }
    }
    return best;
  };

  const inOwnCategory = bestIn((it) => it.device_category === device.category);
  // The item's own rule, pinned to its name, is the best match there is. Nothing may override it.
  if (inOwnCategory && normaliseName(inOwnCategory.device_name) !== null) return inOwnCategory;

  // Otherwise the only rule the line's own category offers is a catch-all, or there is none at all.
  // That is what happens when an item entered under one category is later filed under another: the
  // line keeps the category it was entered with, the rule moves with the item, and the line is left
  // priced by a catch-all (a quarter unit for a cable, say) or by nothing. A rule pinned to this
  // exact item name in any category is more specific than a catch-all, so it wins. Only a name pin
  // carries across categories - another category's catch-all is never borrowed.
  if (name !== null) {
    const pinnedElsewhere = bestIn(
      (it) => it.device_category !== device.category && normaliseName(it.device_name) === name,
    );
    if (pinnedElsewhere) return pinnedElsewhere;
  }
  return inOwnCategory;
}

// ── What a rule charges ───────────────────────────────────────────────────
// A fixed rule with no fixed price saved cannot price anything. It used to price at EGP 0, which made
// the line look priceless; it now falls back to its ICU value (the units entered on the rule) x rate.
function ruleHasFixedPrice(rule: ICUItem): boolean {
  const fixed = Number(rule.fixed_price ?? 0);
  return rule.pricing_mode === 'fixed' && Number.isFinite(fixed) && fixed > 0;
}

/** Per-unit installation cost of a rule, in EGP. */
export function ruleUnitCost(rule: ICUItem, rate: number): number {
  if (ruleHasFixedPrice(rule)) return Number(rule.fixed_price ?? 0);
  const units = Number(rule.icu_value) || 0;
  return units * (rate > 0 ? rate : 1);
}

/** Why a rule prices the way it does, when that is not obvious. null when the rule prices normally. */
export function rulePricingNote(rule: ICUItem, rate: number): string | null {
  const units = Number(rule.icu_value) || 0;
  const fixed = Number(rule.fixed_price ?? 0) || 0;
  if (rule.pricing_mode === 'fixed' && fixed <= 0) {
    if (units > 0) {
      return `This rule is set to Fixed price but has no fixed price saved, so it prices from its ICU value instead: ${units} ICU × EGP ${rate.toFixed(2)}/ICU = EGP ${(units * rate).toFixed(2)} per unit. Enter a fixed price on the rule to charge a fixed amount.`;
    }
    return 'This rule is set to Fixed price but has no fixed price and no ICU value, so it prices at EGP 0. Enter a fixed price or an ICU value on the rule.';
  }
  if (rule.pricing_mode !== 'fixed' && units <= 0) {
    return 'This rule has no ICU value, so it prices at EGP 0. Enter its ICU value in the ICU Database panel.';
  }
  return null;
}

// ── Diagnosing a line that has no rule ────────────────────────────────────
function icuCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

type ICURuleDiagnosisKind = 'no-row' | 'inactive' | 'filtered';

interface ICURuleDiagnosis {
  kind: ICURuleDiagnosisKind;
  /** The exact Device Category value the ICU row must carry. */
  category: string;
  categoryLabel: string;
  ruleLabel?: string;
  /** One or two sentences saying exactly what to change, in the ICU Database panel. */
  text: string;
}

/**
 * Why a device has no ICU rule, and what to do about it. null when a rule does match.
 * Needs every ICU row (active and inactive): an inactive row is invisible to the matching, so it
 * would otherwise look like a missing row.
 */
export function diagnoseMissingICURule(device: Device, allItems: ICUItem[]): ICURuleDiagnosis | null {
  const active = allItems.filter((i) => i.is_active !== false);
  if (matchItem(device, active)) return null;

  const category = device.category;
  const categoryLabel = icuCategoryLabel(category);
  const sameCategory = allItems.filter((i) => i.device_category === category);
  const activeSame = sameCategory.filter((i) => i.is_active !== false);
  const inactiveSame = sameCategory.filter((i) => i.is_active === false);
  const inactiveNote = inactiveSame.length > 0
    ? ` ${inactiveSame.length === 1 ? 'Another row for this category is' : 'Other rows for this category are'} switched off (${inactiveSame.map((i) => `"${i.label}"`).join(', ')}).`
    : '';

  if (sameCategory.length === 0) {
    return {
      kind: 'no-row',
      category,
      categoryLabel,
      text: `There is no ICU row with Device Category "${category}". In the ICU Database panel add a row and set its Device Category to "${category}" (leave Gang on Any / N/A and Switch Type empty).`,
    };
  }

  if (activeSame.length === 0) {
    return {
      kind: 'inactive',
      category,
      categoryLabel,
      ruleLabel: inactiveSame[0]?.label,
      text: `The ICU row for "${category}" exists (${inactiveSame.map((i) => `"${i.label}"`).join(', ')}) but it is switched off (inactive), so the app ignores it. Turn it on in the ICU Database panel (Show inactive).`,
    };
  }

  // Rows for this category are active, but their Gang / Switch Type does not match this device.
  const gang = deviceGangValue(device);
  const switchType = deviceSwitchTypeValue(device);
  const rows = activeSame.map((i) => {
    const bits = [i.gang ? `Gang ${i.gang}` : 'Gang any', i.switch_type ? `Switch Type ${i.switch_type}` : 'Switch Type any'];
    return `"${i.label}" (${bits.join(', ')})`;
  }).join(', ');
  const deviceBits = [gang ? `Gang ${gang}` : 'no Gang', switchType ? `Switch Type ${switchType}` : 'no Switch Type'].join(', ');
  return {
    kind: 'filtered',
    category,
    categoryLabel,
    ruleLabel: activeSame[0]?.label,
    text: `The ICU row for "${category}" exists (${rows}) but its Gang / Switch Type does not match this device (${deviceBits}). Set that row's Gang and Switch Type to Any / N/A, or add a row for this device's Gang and Switch Type.${inactiveNote}`,
  };
}

// Installation weight of a device, in EGP so a typed installation amount can sit in the same split:
// ICU value x quantity x rate (a fixed-price item counts as its fixed price), or the amount typed on
// an installation-only line. Not price of the device. 0 = this device carries no installation.
function installWeight(device: Device, data: InstallWeightData): number {
  if (!carriesInstallation(device.category)) return 0;
  const direct = directInstallationPrice(device);
  if (direct !== null) return direct;
  const item = matchItem(device, data.items);
  if (!item) return 0;
  const qty = device.category === 'cat6_cable' && device.cable_length ? device.cable_length : device.quantity;
  const rate = data.rate > 0 ? data.rate : 1;
  const units = ruleHasFixedPrice(item)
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
const INSTALLATION_ONLY_PRICE_KEY = 'installation_price';

export function directInstallationPrice(device: Device): number | null {
  if (!isInstallationOnly(device)) return null;
  const config = device?.config as Record<string, unknown> | null | undefined;
  const raw = config ? config[INSTALLATION_ONLY_PRICE_KEY] : null;
  if (raw === null || raw === undefined || raw === '') return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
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
type LineInstallationSource = 'typed' | 'icu' | 'none';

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

// ── A line that ends up with no installation at all ───────────────────────
// The row used to read "No ICU rule" for two different problems: no rule at all, or a rule that
// prices at EGP 0. It now says which, and what to change.
export interface LineInstallationProblem {
  /** Short amber label for a table cell. */
  short: string;
  /** What to change, in the ICU Database panel, and why the line is empty. */
  fix: string;
}

export function lineInstallationProblem(device: Device, data: InstallWeightData): LineInstallationProblem | null {
  if (!carriesInstallation(device.category)) return null;
  if (directInstallationPrice(device) !== null) return null;
  if (installWeight(device, data) > 0) return null;
  const rule = matchItem(device, data.items);
  if (rule) {
    return {
      short: 'ICU rule has no price',
      fix: rulePricingNote(rule, data.rate)
        ?? `The ICU rule "${rule.label}" prices at EGP 0. Enter its price in the ICU Database panel.`,
    };
  }
  const diagnosis = diagnoseMissingICURule(device, data.allItems ?? data.items);
  return {
    short: 'No ICU rule',
    fix: diagnosis?.text
      ?? `There is no ICU row with Device Category "${device.category}". Add one in the ICU Database panel.`,
  };
}

// Name for an installation-only line that has no name of its own.
export function installationOnlyLabel(categoryLabel: string): string {
  return `${categoryLabel} — ${INSTALLATION_ONLY_TEXT} (${INSTALLATION_ONLY_NOTE})`;
}
