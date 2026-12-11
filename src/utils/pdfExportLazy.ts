// Lazy-loading wrapper for PDF export to reduce initial bundle size
// The options type is the one the export module defines, so the wrapper cannot drift from it.
import type { PDFExportOptions } from './pdfExport';

export type { PDFExportOptions } from './pdfExport';

// Lazy load the PDF export module only when needed
export async function exportToPDF(options: PDFExportOptions): Promise<void> {
  const { exportToPDF: actualExport } = await import('./pdfExport');
  return actualExport(options);
}

export type { BriefPDFOptions } from './pdfBriefExport';

export async function exportBriefToPDF(options: import('./pdfBriefExport').BriefPDFOptions): Promise<void> {
  const { exportBriefToPDF: actualExport } = await import('./pdfBriefExport');
  return actualExport(options);
}

export type { CostAnalysisPDFOptions } from './pdfCostAnalysisExport';

export async function exportCostAnalysisToPDF(options: import('./pdfCostAnalysisExport').CostAnalysisPDFOptions): Promise<void> {
  const { exportCostAnalysisToPDF: actualExport } = await import('./pdfCostAnalysisExport');
  return actualExport(options);
}
