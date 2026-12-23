import type { jsPDF } from 'jspdf';

/**
 * The preliminary-quotation note printed on every quotation PDF: Arabic first, English directly under it.
 * To change the wording, edit these two strings only - nothing else in the PDF holds this text.
 */
const QUOTATION_NOTE_AR =
  'ملاحظة مهمة: هذا العرض مبدئي بناءً على المعاينة التي تمت وقت الزيارة، وقد تزيد الكميات أو تقل وقت التركيب الفعلي، ويتم المحاسبة على ما تم تركيبه.';

/** The validity clause, printed in the Terms & Conditions page under "Offer Validity". */
export const QUOTATION_NOTE_AR_VALIDITY =
  'هذا العرض ساري لمدة أسبوع من تاريخه، وفقاً لتذبذب الأسعار.';

export const QUOTATION_NOTE_EN_VALIDITY =
  'Offer is valid for 1 week from the above date, subject to price fluctuation.';

const QUOTATION_NOTE_EN =
  'Important note: this quotation is preliminary and based on the survey carried out during the site visit. Quantities may increase or decrease at actual installation, and billing is for what is actually installed.';

/** The quotation PDFs are laid out in millimetres; font sizes are in points. */
const PT_TO_MM = 0.352778;

/**
 * The note is set as a warning: bold, in the red the quotation already uses for its Security section, inside a
 * bordered box. Bold plus the border keeps it readable when the PDF is printed in black and white.
 */
const NOTE_RED = '#b3271e';        // text
const NOTE_RED_RGB = [179, 39, 30];
const NOTE_BOX_FILL = [255, 244, 242];
const NOTE_BOX_FILL_HEX = '#fff4f2';

/**
 * Arabic cannot be written with jsPDF's built-in fonts: they carry no Arabic glyphs and jsPDF draws letters
 * left to right without joining them, so the line would print as disconnected, reversed letters. The browser
 * shapes Arabic correctly, so the line is drawn on a canvas (6x, about 430 dpi) and placed in the PDF as an
 * image, which keeps it sharp on paper. Measured in points.
 */
function arabicLineImage(text: string, widthPt: number, fontSizePt: number, bold = false, color = '#1f2937', background = '#ffffff') {
  // 4x is about 290 dpi at the size it is printed, and the line is kept as a JPEG (the box colour as its
  // background) so a quotation PDF does not grow by a couple of megabytes.
  const scale = 4;

  const family = "'Segoe UI', Tahoma, 'Noto Naskh Arabic', 'Traditional Arabic', Arial, sans-serif";
  const font = `${bold ? '700 ' : ''}${fontSizePt}px ${family}`;

  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return null;
  probe.font = font;

  // wrap to the width of the box, keeping the words whole
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && probe.measureText(next).width > widthPt - 2) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);

  const lineH = fontSizePt * 1.55;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(widthPt * scale);
  canvas.height = Math.ceil(lineH * lines.length * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);
  ctx.fillStyle = background;
  // fill the whole canvas: a leftover transparent row would print as a black line in the JPEG
  ctx.fillRect(0, 0, canvas.width / scale, canvas.height / scale);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  lines.forEach((l, i) => ctx.fillText(l, widthPt - 1, i * lineH + lineH / 2));

  return { url: canvas.toDataURL('image/jpeg', 0.95), heightPt: canvas.height / scale };
}

/** Everything the note block needs, measured once, so a caller can check the space before drawing it. */
function quotationNoteLayout(doc: jsPDF, pageWidth: number) {
  const margin = 15;
  const boxW = pageWidth - margin * 2;
  const pad = 6;
  const innerW = boxW - pad * 2;
  const sizePt = 10;
  const lineH = sizePt * 1.35 * PT_TO_MM;

  // the Arabic face sits a little smaller than Helvetica at the same size, so it is set half a point up
  // the image carries the box colour as its background, so it is invisible against the box it sits in
  const arabic = arabicLineImage(QUOTATION_NOTE_AR, innerW / PT_TO_MM, sizePt + 0.5, true, NOTE_RED, NOTE_BOX_FILL_HEX);
  const arabicH = arabic ? arabic.heightPt * PT_TO_MM : 0;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sizePt);
  const englishLines = doc.splitTextToSize(QUOTATION_NOTE_EN, innerW) as string[];
  const englishH = englishLines.length * lineH;
  const boxH = pad + arabicH + (arabic ? 4 : 0) + englishH + pad;

  return { margin, boxW, pad, innerW, sizePt, lineH, arabic, englishLines, arabicH, englishH, boxH };
}

/**
 * Whether a string carries Arabic script, which jsPDF's built-in fonts cannot draw.
 */
export function hasArabic(text: string | null | undefined): boolean {
  return typeof text === 'string' && /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

/**
 * The same text with its Arabic runs removed, for a PDF that has no way to draw them: a room called
 * "RECEPTION (الريسبشن)" prints as "RECEPTION". Corrupted characters are worse than no Arabic.
 */
export function latinOnly(text: string): string {
  return text
    .replace(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g, '')
    .replace(/\(\s*[-–—/]?\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s([\-–—/]+$/, '')
    .trim();
}

/**
 * A line that mixes Arabic and Latin - a room name such as "RECEPTION (الريسبشن)" - drawn as an
 * image: the browser shapes and orders the text correctly, and the picture goes into the PDF.
 * Returns the height it drew in millimetres, or 0 when there is no canvas (a headless render), in
 * which case the caller's Latin-only text is what the page keeps.
 */
export function drawMixedTextLine(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  width: number,
  sizePt: number,
  opts: { bold?: boolean; color?: string; background?: string } = {},
): number {
  const { bold = true, color = '#ffffff', background = '#428bca' } = opts;
  const family = "'Segoe UI', Tahoma, 'Noto Naskh Arabic', 'Traditional Arabic', Arial, sans-serif";
  const font = `${bold ? '700 ' : ''}${sizePt}px ${family}`;
  const scale = 4;
  const widthPt = width / PT_TO_MM;

  let canvas: HTMLCanvasElement;
  try {
    canvas = document.createElement('canvas');
  } catch {
    return 0;
  }
  const probe = canvas.getContext('2d');
  if (!probe) return 0;

  // shrink to fit the cell rather than overflow it
  let size = sizePt;
  probe.font = font;
  const measured = probe.measureText(text).width;
  if (measured > widthPt - 2) {
    size = Math.max(5, sizePt * ((widthPt - 2) / measured));
  }
  const fitted = `${bold ? '700 ' : ''}${size}px ${family}`;
  probe.font = fitted;
  const lineH = size * 1.5;

  canvas.width = Math.ceil(widthPt * scale);
  canvas.height = Math.ceil(lineH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;

  ctx.scale(scale, scale);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width / scale, canvas.height / scale);
  ctx.font = fitted;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  // left to right, so the browser's own bidi ordering places the Arabic run inside the Latin line
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillText(text, 1, lineH / 2);

  const heightPt = canvas.height / scale;
  doc.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', x, y, width, heightPt * PT_TO_MM);
  return heightPt * PT_TO_MM;
}

/** Draws one Arabic line as an image at (x, y) and returns its height in millimetres. */
export function drawArabicLine(doc: jsPDF, text: string, x: number, y: number, width: number, sizePt = 9): number {
  const img = arabicLineImage(text, width / PT_TO_MM, sizePt, true, NOTE_RED);  // white page background
  if (!img) return 0;
  const h = img.heightPt * PT_TO_MM;
  doc.addImage(img.url, 'JPEG', x, y, width, h);
  return h;
}

/**
 * Draws the note block (light amber box, Arabic line then the English one) starting at startY and returns the
 * Y position just under it. Moves to a new page first when the block would not fit on this one.
 */
export function drawQuotationNote(
  doc: jsPDF,
  startY: number,
  pageWidth: number,
  pageHeight: number,
  layout: ReturnType<typeof quotationNoteLayout> = quotationNoteLayout(doc, pageWidth),
): number {
  const { margin, boxW, pad, innerW, sizePt, lineH, arabic, englishLines, arabicH, boxH } = layout;

  let y = startY;
  if (y + boxH > pageHeight - 15) {
    doc.addPage();
    y = 15;
  }

  doc.setFillColor(NOTE_BOX_FILL[0], NOTE_BOX_FILL[1], NOTE_BOX_FILL[2]);
  doc.setDrawColor(NOTE_RED_RGB[0], NOTE_RED_RGB[1], NOTE_RED_RGB[2]);
  doc.setLineWidth(0.6);
  doc.roundedRect(margin, y, boxW, boxH, 2, 2, 'FD');
  doc.setLineWidth(0.2);

  let inner = y + pad;
  if (arabic) {
    doc.addImage(arabic.url, 'JPEG', margin + pad, inner, innerW, arabicH);
    inner += arabicH + 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sizePt);
  doc.setTextColor(NOTE_RED_RGB[0], NOTE_RED_RGB[1], NOTE_RED_RGB[2]);
  englishLines.forEach((line, i) => doc.text(line, margin + pad, inner + lineH * i + sizePt * PT_TO_MM * 0.82));
  doc.setTextColor(0, 0, 0);

  return y + boxH;
}
