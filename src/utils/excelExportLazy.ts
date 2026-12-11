// Lazy-loading wrapper for the Excel writers: the xlsx library is big and is only needed when a file
// is actually written, so it stays out of the page bundles. Same pattern as pdfExportLazy.
type ExcelExportModule = typeof import('./excelExport');

export async function exportDevicesToExcel(
  ...args: Parameters<ExcelExportModule['exportDevicesToExcel']>
) {
  const mod = await import('./excelExport');
  return mod.exportDevicesToExcel(...args);
}

export async function exportExpensesToExcel(
  ...args: Parameters<ExcelExportModule['exportExpensesToExcel']>
) {
  const mod = await import('./excelExport');
  return mod.exportExpensesToExcel(...args);
}

export async function exportAnalyticsToExcel(
  ...args: Parameters<ExcelExportModule['exportAnalyticsToExcel']>
) {
  const mod = await import('./excelExport');
  return mod.exportAnalyticsToExcel(...args);
}

export async function exportFullFinancialReportToExcel(
  ...args: Parameters<ExcelExportModule['exportFullFinancialReportToExcel']>
) {
  const mod = await import('./excelExport');
  return mod.exportFullFinancialReportToExcel(...args);
}
