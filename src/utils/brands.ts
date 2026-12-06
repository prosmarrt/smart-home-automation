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
 * The Brand dropdown of a product line: every brand the app knows for that line, the brands he keeps in
 * Pricing Management > Brands, and every brand his own price rows carry. One entry per brand, however it is spelled,
 * "Other" last. The list never depends on the import: it is full even before he re-imports a sheet.
 */
export function brandOptionsFor(rows: BrandRow[], managed: string[] = [], known: string[] = []): string[] {
  const seen = new Map<string, string>();
  const add = (raw: unknown) => {
    const b = canonicalBrand(raw);
    if (b && !seen.has(brandKey(b))) seen.set(brandKey(b), b);
  };
  known.forEach(add); // the full list the app knows: the dropdown never depends on what the sheet happens to carry
  managed.forEach(add); // Pricing Management > Brands
  rows.forEach((r) => add(brandOfRow(r))); // his own rows, including a brand no list has
  const all = Array.from(seen.values());
  return [
    ...all.filter((b) => brandKey(b) !== 'other').sort((a, b) => a.localeCompare(b)),
    ...all.filter((b) => brandKey(b) === 'other'),
  ];
}

/** Does this row belong to the chosen brand? No brand chosen (or "none") matches every row. */
export const rowIsBrand = (r: BrandRow, brand: string): boolean =>
  !brand || brand === 'none' || brandKey(brandOfRow(r)) === brandKey(brand);

/** The rows of one brand, for narrowing a model / type dropdown to it. */
export const rowsOfBrand = <T extends BrandRow>(rows: T[], brand: string): T[] =>
  brand && brand !== 'none' ? rows.filter((r) => rowIsBrand(r, brand)) : rows;
