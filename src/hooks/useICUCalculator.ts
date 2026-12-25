/**
 * useICUCalculator
 *
 * Pure calculation hook — reads ICU items + settings from Supabase,
 * matches each Device in a quotation to its ICU rule, and returns:
 *   - per-device breakdown rows
 *   - calculated total (auto)
 *   - final total (max of calculated vs minimum, or manual override)
 *
 * Completely isolated from existing commissioning_price / installation_price
 * / visit_price fields.
 */
import { useEffect, useState, useMemo, useCallback } from 'react';
import { icuItemsApi, icuSettingsApi } from '@/db/api';
import type { ICUItem, ICUSettings } from '@/db/api';
import type { Device } from '@/types/types';
import {
  directInstallationPrice,
  INSTALLATION_ONLY_TEXT,
  INSTALLATION_ONLY_NOTE,
  matchItem,
  ruleUnitCost,
  rulePricingNote,
  diagnoseMissingICURule,
} from '@/utils/installationShare';

interface ICULineItem {
  deviceId: string;
  label: string;
  category: string;
  quantity: number;
  icuValue: number;
  pricingMode: 'formula' | 'fixed';
  unitIcCost: number;   // per-unit I&C cost
  lineTotal: number;    // qty × unitIcCost
  matchedRule: string;  // human label of the ICU rule used
  isMatched: boolean;
  /** Why the rule prices the way it does when that is not obvious (a fixed rule with no fixed price). */
  pricingNote?: string | null;
  /** What to change when no rule matched, naming the exact Device Category to pick. */
  noRuleFix?: string | null;
}

export type ICUMode = 'auto' | 'manual';

interface ICUCalculationResult {
  lines: ICULineItem[];
  calculatedTotal: number;   // sum of all line totals
  finalTotal: number;        // max(calculated, minimum) or manual
  icuRate: number;
  icMinimum: number;
  mode: ICUMode;
  manualAmount: number;
  isLoading: boolean;
  /** Why the rules could not be read, or null when they loaded. */
  error: string | null;
  settings: ICUSettings | null;
  icuItems: ICUItem[];       // active rules, the ones the matching uses
  allIcuItems: ICUItem[];    // every rule, active or not, so a missing one can be diagnosed
  setMode: (m: ICUMode) => void;
  setManualAmount: (n: number) => void;
  reload: () => Promise<void>;
}

function lineFor(
  d: Device,
  icuItems: ICUItem[],
  icuRate: number,
  allIcuItems: ICUItem[],
): ICULineItem {
  const qty = d.quantity ?? 1;

  // Installation-only line with an amount typed on it: that amount is the line's installation
  // and it replaces the ICU rule for this line.
  const direct = directInstallationPrice(d);
  if (direct !== null) {
    return {
      deviceId: d.id,
      label: d.custom_name ?? d.device_name ?? `${INSTALLATION_ONLY_TEXT} (${INSTALLATION_ONLY_NOTE})`,
      category: d.category,
      quantity: qty,
      icuValue: 0,
      pricingMode: 'fixed',
      unitIcCost: qty > 0 ? direct / qty : direct,
      lineTotal: direct,
      matchedRule: 'Installation price set on the line',
      isMatched: true,
    };
  }

  const rule = matchItem(d, icuItems);

  if (!rule) {
    const diagnosis = diagnoseMissingICURule(d, allIcuItems);
    return {
      deviceId: d.id,
      label: d.custom_name ?? d.device_name ?? d.category,
      category: d.category,
      quantity: qty,
      icuValue: 0,
      pricingMode: 'formula',
      unitIcCost: 0,
      lineTotal: 0,
      matchedRule: 'No ICU rule',
      isMatched: false,
      noRuleFix: diagnosis?.text
        ?? `There is no ICU row with Device Category "${d.category}". Add one in the ICU Database panel.`,
    };
  }

  const unitIcCost = ruleUnitCost(rule, icuRate);

  return {
    deviceId: d.id,
    label: d.custom_name ?? d.device_name ?? rule.label,
    category: d.category,
    quantity: qty,
    icuValue: rule.icu_value,
    pricingMode: rule.pricing_mode,
    unitIcCost,
    lineTotal: qty * unitIcCost,
    matchedRule: rule.label,
    isMatched: true,
    pricingNote: rulePricingNote(rule, icuRate),
  };
}

/** Pure helper to compute ICU amounts from devices and ICU rules */
function computeICUFromDevices(
  devices: Device[],
  icuItems: ICUItem[],
  settings: ICUSettings | null,
  mode: ICUMode = 'auto',
  manualAmount: number = 0,
  allIcuItems: ICUItem[] = icuItems,
): {
  lines: ICULineItem[];
  calculatedTotal: number;
  finalTotal: number;
  icuRate: number;
  icMinimum: number;
} {
  const activeItems = icuItems.filter(i => i.is_active !== false);
  const icuRate = settings?.icu_rate ?? 250;
  const icMinimum = settings?.ic_minimum ?? 1500;

  const lines: ICULineItem[] = devices.map(d => lineFor(d, activeItems, icuRate, allIcuItems));

  const calculatedTotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const finalTotal = mode === 'manual' ? manualAmount : Math.max(calculatedTotal, icMinimum);

  return {
    lines,
    calculatedTotal,
    finalTotal,
    icuRate,
    icMinimum,
  };
}

/**
 * The installation rules or the ICU settings could not be read. Anything about to write an installation
 * fee must treat this as "no figure": substituting a default (1,500, or a 250 rate against his 300) writes
 * a fee that belongs to nobody and silently re-prices his quotation.
 */
export class ICURulesUnavailableError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'ICURulesUnavailableError';
    this.cause = cause;
  }
}

/**
 * Async helper to fetch active ICU settings & items, then compute the ICU total.
 * Throws ICURulesUnavailableError when the rules or the settings cannot be read, so the caller can refuse
 * to save instead of writing a made-up figure.
 */
export async function fetchAndComputeICUTotal(
  devices: Device[],
  mode: ICUMode = 'auto',
  manualAmount: number = 0
): Promise<{
  lines: ICULineItem[];
  calculatedTotal: number;
  finalTotal: number;
  icuRate: number;
  icMinimum: number;
}> {
  let settings: ICUSettings | null;
  let items: ICUItem[] | null;
  try {
    [settings, items] = await Promise.all([
      icuSettingsApi.get(),
      icuItemsApi.list().catch(() => icuItemsApi.listActive()),
    ]);
  } catch (error) {
    console.error('Error in fetchAndComputeICUTotal:', error);
    throw new ICURulesUnavailableError('The installation (ICU) rules could not be read.', error);
  }
  if (!settings) {
    throw new ICURulesUnavailableError('The ICU settings (rate and minimum) could not be read.');
  }
  return computeICUFromDevices(devices, items ?? [], settings, mode, manualAmount, items ?? []);
}

export function useICUCalculator(devices: Device[]): ICUCalculationResult {
  const [settings, setSettings] = useState<ICUSettings | null>(null);
  const [allIcuItems, setAllIcuItems] = useState<ICUItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // Set when the rules or the settings could not be read: the panel must not show a made-up fee.
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<ICUMode>('auto');
  const [manualAmount, setManualAmount] = useState(0);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const [s, rows] = await Promise.all([
        icuSettingsApi.get(),
        // Every row, active or not: the matching only uses the active ones, and an inactive row is
        // what the "no rule" warning has to be able to name.
        icuItemsApi.list().catch(() => icuItemsApi.listActive()),
      ]);
      setSettings(s);
      setAllIcuItems(rows ?? []);
      setError(s ? null : 'The ICU settings (rate and minimum) could not be read.');
    } catch (loadError) {
      console.error('Could not read the ICU rules:', loadError);
      setError('The installation (ICU) rules could not be read.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const icuItems = useMemo(() => allIcuItems.filter(i => i.is_active !== false), [allIcuItems]);

  const icuRate = settings?.icu_rate ?? 250;
  const icMinimum = settings?.ic_minimum ?? 1500;

  const lines = useMemo<ICULineItem[]>(() => {
    return devices.map(d => lineFor(d, icuItems, icuRate, allIcuItems));
  }, [devices, icuItems, allIcuItems, icuRate]);

  const calculatedTotal = useMemo(
    () => lines.reduce((s, l) => s + l.lineTotal, 0),
    [lines],
  );

  const finalTotal = useMemo(() => {
    if (mode === 'manual') return manualAmount;
    return Math.max(calculatedTotal, icMinimum);
  }, [mode, manualAmount, calculatedTotal, icMinimum]);

  return {
    lines,
    calculatedTotal,
    finalTotal,
    icuRate,
    icMinimum,
    mode,
    manualAmount,
    isLoading,
    error,
    settings,
    icuItems,
    allIcuItems,
    setMode,
    setManualAmount,
    reload: load,
  };
}
