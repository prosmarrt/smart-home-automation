// Lazy-loading wrapper for the device-price Excel template and importer: the xlsx library is big and
// is only needed when a file is read or written, so it stays out of the page bundles.
type DevicePriceExcelModule = typeof import('./devicePriceExcel');

export async function generateDevicePriceTemplate(
  ...args: Parameters<DevicePriceExcelModule['generateDevicePriceTemplate']>
) {
  const mod = await import('./devicePriceExcel');
  return mod.generateDevicePriceTemplate(...args);
}

export async function parseDevicePriceExcel(
  ...args: Parameters<DevicePriceExcelModule['parseDevicePriceExcel']>
) {
  const mod = await import('./devicePriceExcel');
  return mod.parseDevicePriceExcel(...args);
}
