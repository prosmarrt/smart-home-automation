import { devicePricesApi } from '@/db/api';
import type { DevicePrice } from '@/types/types';

/**
 * Price lookup against the whole price list (device_prices), done in memory.
 *
 * Why not one query per device: the price list can hold several rows for the same configuration (older Excel
 * uploads created duplicates), and a single-row query then fails and silently returns 0. Here every candidate is
 * scored and the best / newest one wins, so a duplicate can never zero a price.
 */
export interface PriceSpec {
  category: string;
  protocol?: string | null;
  gang?: string | null;
  intercom_type?: string | null;
  camera_resolution?: string | null;
  nvr_channels?: string | null;
  hdd_capacity?: string | null;
  switch_ports?: string | null;
  switch_type?: string | null;
  /** attributes the price row must NOT have (used to find a "base" row, e.g. a camera price without a resolution) */
  empty?: string[];
}

const ATTRS = ['protocol', 'gang', 'intercom_type', 'camera_resolution', 'nvr_channels', 'hdd_capacity', 'switch_ports', 'switch_type'] as const;

const val = (v: unknown): string | null => (v == null || v === '' ? null : String(v).toLowerCase());

export function findPrice(rows: DevicePrice[], spec: PriceSpec): number {
  let best: DevicePrice | null = null;
  let bestScore = -Infinity;
  for (const c of rows) {
    if (c.category !== spec.category) continue;
    const price = Number(c.unit_price);
    if (!(price > 0)) continue;
    let score = 0;
    let ok = true;
    if (spec.empty?.some((a) => val((c as unknown as Record<string, unknown>)[a]) !== null)) continue;
    for (const a of ATTRS) {
      const sv = val(spec[a]);
      const cv = val((c as unknown as Record<string, unknown>)[a]);
      if (sv !== null && cv !== null) {
        if (sv !== cv) { ok = false; break; }
        score += 2; // exact match on this attribute
      } else if (sv === null && cv !== null) {
        score -= 1; // the row is more specific than what was asked
      }
      // sv set + cv empty: the row applies to any value of this attribute (wildcard) → neutral
    }
    if (!ok) continue;
    if (score > bestScore || (score === bestScore && best && c.updated_at > best.updated_at)) {
      best = c;
      bestScore = score;
    }
  }
  return best ? Number(best.unit_price) : 0;
}

/** Protocols to try, in order, when the exact one has no price (non-switch devices only; reported to the user). */
const PROTOCOL_ORDER = ['wifi', 'zigbee', 'matter', 'wired', 'lan', 'knx'];

export interface Priced { price: number; note?: 'derived' | 'protocol-fallback' }

export function priceWithFallback(rows: DevicePrice[], spec: PriceSpec, allowProtocolFallback: boolean): Priced {
  const exact = findPrice(rows, spec);
  if (exact > 0) return { price: exact };
  if (spec.protocol != null) {
    const anyProto = findPrice(rows, { ...spec, protocol: null });
    if (anyProto > 0) return { price: anyProto };
    if (allowProtocolFallback) {
      for (const p of PROTOCOL_ORDER) {
        if (p === spec.protocol) continue;
        const v = findPrice(rows, { ...spec, protocol: p });
        if (v > 0) return { price: v, note: 'protocol-fallback' };
      }
    }
  }
  return { price: 0 };
}

export async function loadPriceRows(): Promise<DevicePrice[]> {
  return devicePricesApi.getAll();
}
