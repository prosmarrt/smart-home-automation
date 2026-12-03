/** Brands that are offered in every Brand dropdown on top of each section's own list, in case a client asks for them. */
export const EXTRA_BRANDS = ['Avatto', 'Moes', 'Hazer'];

/** Adds the extra brands before "Other" (and skips any that the list already has). */
export function withExtraBrands(list: string[]): string[] {
  const have = new Set(list.map((b) => b.toLowerCase()));
  const extras = EXTRA_BRANDS.filter((b) => !have.has(b.toLowerCase()));
  const i = list.indexOf('Other');
  return i < 0 ? [...list, ...extras] : [...list.slice(0, i), ...extras, ...list.slice(i)];
}
