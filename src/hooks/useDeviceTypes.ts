import { useState, useEffect } from 'react';
import { devicePricesApi } from '@/db/api';
import type { DevicePrice, DeviceCategory, Protocol, SwitchGang } from '@/types/types';

/**
 * The "Type" values (lan, wireless, flat, concave ...) that exist in the price list for a product.
 * A type is only offered when the price list has a row for it, so a quotation can never pick a type without a price.
 * Also returns the price rows so the caller can price the chosen type without another request.
 */
export function useDeviceTypes(
  category: DeviceCategory,
  protocol?: Protocol | null,
  gang?: SwitchGang | null,
  refreshKey: number = 0
) {
  const [rows, setRows] = useState<DevicePrice[]>([]);

  useEffect(() => {
    let cancelled = false;
    devicePricesApi
      .getAll()
      .then((all) => { if (!cancelled) setRows(all); })
      .catch(() => { if (!cancelled) setRows([]); });
    return () => { cancelled = true; };
  }, [category, refreshKey]);

  const types = Array.from(
    new Set(
      rows
        .filter((r) => r.category === category && r.intercom_type && Number(r.unit_price) > 0)
        .filter((r) => !protocol || !r.protocol || r.protocol === protocol)
        .filter((r) => !gang || !r.gang || r.gang === gang)
        .map((r) => String(r.intercom_type))
    )
  ).sort();

  return { types, rows };
}

export const typeLabel = (t: string) =>
  t === 'doorbell' ? 'Doorbell'
  : t === 'indoor_station' ? 'Indoor Station'
  : t.replace(/[_-]+/g, ' ').replace(/\b([a-z])/g, (c) => c.toUpperCase());
