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

export interface ICULineItem {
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

export interface ICUCalculationResult {
  lines: ICULineItem[];
  calculatedTotal: number;   // sum of all line totals
  finalTotal: number;        // max(calculated, minimum) or manual
  icuRate: number;
  icMinimum: number;
  mode: ICUMode;
  manualAmount: number;
  isLoading: boolean;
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
export function computeICUFromDevices(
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

/** Async helper to fetch active ICU settings & items, then compute ICU total */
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
  try {
    const [settings, items] = await Promise.all([
      icuSettingsApi.get(),
      icuItemsApi.list().catch(() => icuItemsApi.listActive()),
    ]);
    return computeICUFromDevices(devices, items ?? [], settings, mode, manualAmount, items ?? []);
  } catch (error) {
    console.error('Error in fetchAndComputeICUTotal:', error);
    return {
      lines: [],
      calculatedTotal: 0,
      finalTotal: mode === 'manual' ? manualAmount : 1500,
      icuRate: 250,
      icMinimum: 1500,
    };
  }
}

export function useICUCalculator(devices: Device[]): ICUCalculationResult {
  const [settings, setSettings] = useState<ICUSettings | null>(null);
  const [allIcuItems, setAllIcuItems] = useState<ICUItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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
    settings,
    icuItems,
    allIcuItems,
    setMode,
    setManualAmount,
    reload: load,
  };
}
