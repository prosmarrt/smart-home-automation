import { brandFromText, brandKey, canonicalBrand } from './priceSheetMap';

export type BrandRow = { brand?: unknown; device_name?: unknown; model?: unknown };

/** The brand of one price row: the Brand column when it is filled, otherwise a brand named in the product name. */
export const brandOfRow = (r: BrandRow): string =>
  canonicalBrand(r.brand) || brandFromText(`${r.device_name ?? ''} ${r.model ?? ''}`);

/** Every brand these rows have, one spelling each, sorted. */
export function brandsFromRows(rows: BrandRow[]): string[] {
  const seen = new Map<string, string>();
  rows.forEach((r) => {
    const b = brandOfRow(r);
    if (b && !seen.has(brandKey(b))) seen.set(brandKey(b), b);
  });
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

/**
 * The Brand dropdown of a product line: the brands his own price list rows carry for that product first, then the
 * brands he keeps in Pricing Management > Brands. One entry per brand, however the sheet spells it.
 */
export function brandOptionsFor(rows: BrandRow[], managed: string[]): string[] {
  const seen = new Map<string, string>();
  const add = (raw: unknown) => {
    const b = canonicalBrand(raw);
    if (b && !seen.has(brandKey(b))) seen.set(brandKey(b), b);
  };
  rows.forEach((r) => add(brandOfRow(r)));
  managed.forEach(add);
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

/** Does this row belong to the chosen brand? No brand chosen (or "none") matches every row. */
export const rowIsBrand = (r: BrandRow, brand: string): boolean =>
  !brand || brand === 'none' || brandKey(brandOfRow(r)) === brandKey(brand);

/** The rows of one brand, for narrowing a model / type dropdown to it. */
export const rowsOfBrand = <T extends BrandRow>(rows: T[], brand: string): T[] =>
  brand && brand !== 'none' ? rows.filter((r) => rowIsBrand(r, brand)) : rows;
