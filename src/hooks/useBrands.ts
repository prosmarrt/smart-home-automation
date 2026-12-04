import { useEffect, useState } from 'react';
import { deviceBrandsApi } from '@/db/api';

export const BRANDS_CHANGED = 'prosmart-brands-changed';

/**
 * The brands of one tab (switches, sensors, shading, smart-plugs, intercom), from Pricing Management > Brands.
 * Until that list exists in the database (or when it is empty) the built-in list given as `fallback` is used.
 */
export function useBrands(section: string, fallback: string[]): string[] {
  const [names, setNames] = useState<string[] | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => {
      deviceBrandsApi
        .list()
        .then((rows) => { if (live) setNames(rows.filter((r) => r.section === section).map((r) => r.name)); })
        .catch(() => { if (live) setNames(null); });
    };
    load();
    window.addEventListener(BRANDS_CHANGED, load);
    return () => { live = false; window.removeEventListener(BRANDS_CHANGED, load); };
  }, [section]);

  return names && names.length > 0 ? names : fallback;
}
