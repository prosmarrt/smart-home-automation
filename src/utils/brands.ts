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

/** A device as the brand helpers need it: the brand the picker saved, and the text an older device kept it in. */
export type BrandedDevice = {
  brand?: unknown;
  device_name?: unknown;
  model?: unknown;
  custom_name?: unknown;
  config?: unknown;
};

/** Values a dropdown can hold that are not a brand, so they never go on a device line. */
const NOT_A_BRAND = new Set(['other', 'none', 'custom', 'clientsupplied', 'client', 'generic', 'unknown']);

const usableBrand = (raw: unknown): string => {
  const b = canonicalBrand(raw);
  return b && !NOT_A_BRAND.has(brandKey(b)) ? b : '';
};

/**
 * The brand saved on a device. A device added before its picker recorded the brand keeps it only inside its name or
 * model, so that text is read as a fallback. A device with no brand anywhere returns ''.
 */
export function deviceBrandOf(device: BrandedDevice): string {
  const own = usableBrand(device.brand);
  if (own) return own;
  const inConfig = usableBrand((device.config as { brand?: unknown } | null | undefined)?.brand);
  if (inConfig) return inConfig;
  return brandFromText([device.device_name, device.model, device.custom_name].filter(Boolean).join(' '));
}

/** The brand to show on a device line: nothing when the line already names it. */
export function brandForLine(device: BrandedDevice, line: string): string {
  const brand = deviceBrandOf(device);
  if (!brand) return '';
  return brandKey(line).includes(brandKey(brand)) ? '' : brand;
}

/** A device line with its brand: "Mini Light Switch 1G - Tenda". */
export function withDeviceBrand(device: BrandedDevice, line: string): string {
  const brand = brandForLine(device, line);
  return brand ? `${line} - ${brand}` : line;
}
