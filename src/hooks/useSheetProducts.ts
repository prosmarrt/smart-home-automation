import { useEffect, useMemo, useState } from 'react';
import { devicePricesApi } from '@/db/api';
import { findPrice } from '@/utils/priceResolver';
import { typeOf } from '@/utils/priceSheetMap';
import type { DevicePrice, Protocol, SwitchGang } from '@/types/types';

const key = (n?: string | null) => String(n ?? '').trim().toLowerCase();
const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();

/**
 * Products that came from the price sheet with a Section (e.g. a "Mechanical Light Switch" with Section = switches).
 * They are priced from the sheet by protocol, gang and Type, exactly like the built-in switches, so a section can
 * offer them in its own dropdown.
 */
export function useSheetProducts(section: string, refreshKey = 0) {
  const [rows, setRows] = useState<DevicePrice[]>([]);

  useEffect(() => {
    let live = true;
    devicePricesApi
      .getAll()
      .then((all) => { if (live) setRows(all.filter((r) => r.category === 'custom_device' && r.device_name && r.section === section)); })
      .catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [section, refreshKey]);

  const products = useMemo(
    () => Array.from(new Map(rows.map((r) => [key(r.device_name), r.device_name as string])).entries())
      .map(([k, name]) => ({ key: k, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [rows]
  );

  /** the rows of one product, with the Type cleaned of the product-name prefix the import adds */
  const rowsOf = (k: string) =>
    rows.filter((r) => key(r.device_name) === k).map((r) => ({ ...r, intercom_type: (typeOf(r) || undefined) as DevicePrice['intercom_type'] }));

  const nameOf = (k: string) => products.find((p) => p.key === k)?.name ?? '';

  const typesOf = (k: string, protocol?: Protocol | null, gang?: SwitchGang | null): string[] =>
    Array.from(new Set(
      rowsOf(k)
        .filter((r) => r.intercom_type && Number(r.unit_price) > 0)
        .filter((r) => !protocol || !r.protocol || lc(r.protocol) === lc(protocol))
        .filter((r) => !gang || !r.gang || lc(r.gang) === lc(gang))
        .map((r) => String(r.intercom_type))
    )).sort();

  const priceOf = (k: string, protocol?: Protocol | null, gang?: SwitchGang | string | null, type?: string | null): number =>
    findPrice(rowsOf(k), { category: 'custom_device', protocol, gang: gang as SwitchGang | null | undefined, intercom_type: type || null });

  return { rows, products, rowsOf, nameOf, typesOf, priceOf };
}
