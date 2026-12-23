/**
 * PDF Export Utility for Smart Home Quotations
 * 
 * RECENT ENHANCEMENTS (2025-12-11 & 2026-01-14):
 * 
 * 1. THOUSAND SEPARATOR FORMATTING:
 *    - All currency values now display with comma separators (e.g., "1,234.56")
 *    - Implemented formatCurrency() helper using toLocaleString('en-US')
 *    - Applied to all price fields: unit prices, subtotals, totals, fees, VAT, etc.
 * 
 * 2. ENHANCED PAYMENT STATUS VISIBILITY (CRITICAL FIX 2026-01-14):
 *    - Changed labels: "Total Paid" → "Paid Amount", "Amount Due" → "Due Amount"
 *    - "Paid Amount" displayed in bold green (RGB: 40, 167, 69) at 11pt font size
 *    - "Due Amount" displayed in bold red (RGB: 220, 53, 69) if balance > 0, green if fully paid
 *    - Due Amount correctly calculated as: Total Amount - Paid Amount
 *    - CRITICAL FIX: Payment section now ALWAYS displays (removed conditional check)
 *    - CRITICAL FIX: Added actualDueAmount calculation to ensure correct Due Amount display
 *    - Increased font size from 10pt to 11pt for maximum readability
 *    - Payment section header increased to 12pt bold
 *    - Increased cell padding from 5 to 6 for better spacing
 *    - Enhanced visual spacer (height: 6) before payment section
 * 
 * 3. SMART SYSTEMS LOGO - TRANSPARENT VERSION (FINAL UPDATE 2026-01-14):
 *    - Replaced with new high-quality transparent PNG logo (720x320 pixels)
 *    - Logo path: /smart-systems-logo-transparent.png
 *    - Optimized size: width 45 units with proportional height (aspect ratio 2.25:1)
 *    - Improved positioning: pageWidth - logoWidth - 10 (top-right corner with margin)
 *    - Clean, professional appearance with transparent background
 *    - Dynamic aspect ratio calculation maintains logo integrity
 *    - CRITICAL FIX: Moved "Total: EGP" text from yPosition+20 to yPosition+35 to avoid logo overlap
 *    - CRITICAL FIX: Increased yPosition increment from 35 to 42 to accommodate moved total text
 * 
 * 4. PROTOCOL COLUMN IN DEVICE SUMMARY (NEW 2026-01-14):
 *    - Added "Protocol" column to Device Summary by Room table
 *    - Displays device protocol (Zigbee, Matter, Wi-Fi) for each device
 *    - Essential for multi-protocol projects where different devices use different protocols
 *    - Protocol displayed with capitalized first letter (e.g., "Zigbee", "Matter", "Wifi")
 *    - Shows "-" for devices without protocol specified
 *    - Column positioned between Device and Qty columns for logical flow
 *    - Table structure: Device | Protocol | Qty | Unit Price | Subtotal | VAT | Total
 *    - Column widths optimized: Protocol=20, Device=55 (reduced from 60)
 *    - All colspan values updated: room headers=7, subtotals=6, totals=6
 * 
 * 5. LAYOUT OPTIMIZATION FOR CLARITY (NEW 2026-01-14):
 *    - Increased top margin on Financial Summary page: 20 → 25 units
 *    - Enhanced spacing after title: 15 → 18 units
 *    - Added "TOTAL AMOUNT" row with prominent styling (12pt bold, blue background)
 *    - Replaced "GRAND TOTAL" with "TOTAL AMOUNT" for clarity
 *    - Increased table cell padding: 5 → 6 for better readability
 *    - Added explicit margins to financial table: top 25, left/right 15
 *    - Enhanced spacer between Total Amount and Payment Status: 5 → 6
 *    - All elements properly spaced to prevent overlapping
 *    - Professional layout with adequate breathing room
 * 
 * 6. CLIENT ACCEPTANCE DISCLAIMER (2026-01-14):
 *    - Added required disclaimer text: "The enclosed disclaimer is an integral part of this offer."
 *    - Positioned between acceptance terms and validity period
 *    - Maintains professional formatting with proper spacing
 *    - Ensures legal compliance for quotation documents
 * 
 * 7. FINANCIAL INFORMATION DISPLAY (CRITICAL FIX 2026-01-14):
 *    - Total Amount: Clearly displayed with blue background (RGB: 66, 139, 202)
 *    - Paid Amount: Bold green text (RGB: 40, 167, 69) at 11pt - NOW ALWAYS VISIBLE
 *    - Due Amount: Bold red text (RGB: 220, 53, 69) at 11pt when balance > 0 - NOW ALWAYS VISIBLE
 *    - All amounts right-aligned for easy comparison
 *    - Proper calculation: Due Amount = Total Amount - Paid Amount (actualDueAmount variable)
 *    - No overlapping with logo or other elements
 * 
 * 8. PROFESSIONAL FORMATTING:
 *    - All numerical values consistently formatted with 2 decimal places
 *    - Proper alignment: prices right-aligned, quantities centered, protocols centered
 *    - Enhanced visual hierarchy with color-coded sections
 *    - Improved spacing throughout document for better readability
 *    - Clean grid lines with subtle gray color (RGB: 200, 200, 200)
 * 
 * @module pdfExport
 */

import { typeSuffix } from '@/utils/deviceTypeText';
import { brandForLine } from '@/utils/brands';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { loadInstallWeightData, makeWeightOf, isInstallationOnly, installationOnlyLabel, lineInstallationAmount, lineInstallationSourceText, lineInstallationProblem } from '@/utils/installationShare';
import { drawQuotationNote, drawArabicLine, drawMixedTextLine, hasArabic, latinOnly, QUOTATION_NOTE_EN_VALIDITY, QUOTATION_NOTE_AR_VALIDITY } from '@/utils/quotationNote';
import { groupDevicesByRoom } from '@/utils/roomGroups';
import { formatDate as formatClientDate } from '@/utils/dates';
import type { Device, Room, ClientInfo, DiscountType, Payment } from '@/types/types';
import prosmartLogoImage from '/prosmart-logo.png';
import smartSystemsLogoImage from '/smart-systems-logo-transparent.png';

const COMPANY_INFO = {
  name: 'Prosmart Egypt',
  address: '18 Ashmoun Street, Heliopolis',
  phone: '0150 0166533',
  website: 'www.smartsystemsegypt.com',
  prosmartLogoPath: prosmartLogoImage,
  smartSystemsLogoPath: smartSystemsLogoImage
};

export interface PDFExportOptions {
  devices: Device[];
  rooms: Room[];
  clientInfo?: ClientInfo;
  commissioningFee?: number;
  visitFee?: number;
  installationFee?: number;
  vatPercentage?: number;
  discountType?: DiscountType | null;
  discountValue?: number;
  currentVersion?: number;
  totalPaid?: number;
  remainingBalance?: number;
  payments?: Payment[];
  approvalDate?: string | null;
  warrantyStartDate?: string | null;
  warrantyEndDate?: string | null;
  /** The date the work was installed; the warranty runs from it. Printed next to the guarantee period. */
  installationDate?: string | null;
  includeSmartSystemsLogo?: boolean;
  isInvoice?: boolean;
  /** Printed on the invoice under the client details. */
  invoiceNumber?: string | null;
  /** The invoice date: the date the payment is in. Printed with the delivery date on an invoice. */
  invoiceDate?: string | null;
  categoryLabels?: Record<string, string>;
  openInNewTab?: boolean;
  targetWindow?: Window | null;
}

/**
 * Text that jsPDF's built-in fonts can actually draw. Arabic cannot be set in those fonts, and a
 * room, a device or a client name in Arabic used to reach the paper as mojibake; those strings print
 * their Latin part instead. The room headers also get the real name drawn as an image on top.
 */
function pdfText(value: string | null | undefined): string {
  const text = value ?? '';
  return hasArabic(text) ? latinOnly(text) : text;
}

/**
 * Every date on a client document goes through src/utils/dates, so a missing or unreadable value
 * prints as "-" and a date outside 1970..2100 is never printed at all (a bad year used to reach the
 * paper as "24 Dec 1902").
 */
function formatDate(dateStr: string | null | undefined): string {
  return formatClientDate(dateStr, 'short');
}

/**
 * Format currency with thousand separators
 * @param amount - The numeric amount to format
 * @returns Formatted string with commas (e.g., "1,234.56")
 */
function formatCurrency(amount: number): string {
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

interface DeviceTypeSummary {
  label: string;
  count: number;
  total: number;
  units?: number;
  installationOnly?: boolean;
}

interface CategoryGroup {
  name: string;
  devices: DeviceTypeSummary[];
  subtotal: number;
  installUnits?: number;
}

const DEFAULT_LABELS: Record<string, string> = {
  mini_switch: 'Mini Light Switch',
  touch_switch: 'Touch Light Switch',
  shutter_switch: 'Mini Shutter Switch',
  mini_shutter_switch: 'Mini Light Switch',
  smart_shutter_switch: 'Touch Shutter Switch',
  touch_shutter_switch: 'Touch Light Switch',
  curtain_switch: 'Mini Shutter/Curtain Switch',
  curtain_motor: 'Smart Curtain Motor',
  curtain_rail: 'Curtain Rail (per meter)',
  roller_blind_motor: 'Roller Blind Motor',
  smart_plug: 'Smart Plug',
  ir_remote: 'IR Remote Controller',
  gas_sensor: 'Gas Sensor',
  water_leak_sensor: 'Water Leak Sensor',
  motion_sensor: 'Motion Sensor',
  presence_sensor: 'Presence Sensor',
  smoke_sensor: 'Smoke Sensor',
  gas_valve: 'Gas Valve',
  water_valve: 'Water Valve',
  intercom: 'Intercom System',
  camera: 'CCTV Camera',
  wifi_camera: 'WiFi Camera',
  smart_lock: 'Smart Lock',
  zigbee_hub: 'Zigbee Hub',
  matter_hub: 'Matter Hub',
  access_point: 'Access Point',
  repeater: 'Wi-Fi Repeater',
  mesh_wifi: 'Mesh Wi-Fi System',
  network_switch: 'Network Switch',
  cat6_cable: 'CAT 6 Cable',
  bracket: 'Bracket',
  nvr: 'Network Video Recorder',
  hdd: 'Hard Disk Drive',
  memory_card: 'Memory Card',
  central_control: 'Central Control',
  cctv_security: 'CCTV & Security',
  networking: 'Networking',
  voice_assistant: 'Voice Assistant',
  custom_device: 'Custom Device',
  group_light: 'Light',
  group_shading: 'Shading',
  group_cctv_security: 'CCTV & Security',
  group_networking: 'Networking',
  group_voice_assistant: 'Voice Assistant',
  group_central_control: 'Central Control',
  group_custom_devices: 'Custom Devices'
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function getDeviceLabel(device: Device, rooms: Room[], categoryLabels: Record<string, string> = {}): string {
  const getLabel = (category: string) => {
    return categoryLabels[category] || DEFAULT_LABELS[category] || category;
  };

  // Client-supplied device: the line is installation only, so it is named that way
  if (isInstallationOnly(device)) {
    return device.device_name || installationOnlyLabel(getLabel(device.category));
  }

  const parts: string[] = [];
  
  // Add device name if available
  if (device.device_name) {
    parts.push(device.device_name);
  }
  
  // The brand he picked. A device saved before its picker recorded the brand carries it in its name, which is read here.
  const brand = brandForLine(device, [device.device_name, device.model].filter(Boolean).join(' '));
  if (brand) {
    parts.push(brand);
  }
  
  // Add model if available
  if (device.model) {
    parts.push(device.model);
  }
  
  // Add category-specific label
  let label = getLabel(device.category);
  if (device.category === 'mini_switch' || device.category === 'mini_shutter_switch') label = `${getLabel(device.category)} ${device.gang}G`;
  else if (device.category === 'touch_switch' || device.category === 'touch_shutter_switch') label = `${getLabel(device.category)} ${device.gang}G`;
  else if (device.category === 'intercom') {
    label = device.intercom_type === 'doorbell' ? 'Doorbell' : device.intercom_type === 'indoor_station' ? 'Indoor Station' : String(device.intercom_type).replace(/[_-]+/g, ' ');
  }
  else if (device.category === 'camera' || device.category === 'wifi_camera') label = `${getLabel(device.category)} ${device.camera_resolution?.toUpperCase()} ${device.camera_type}`;
  else if (device.category === 'mesh_wifi') label = `${getLabel('mesh_wifi')}${device.mesh_model ? ` (${device.mesh_model})` : ''}`;
  else if (device.category === 'network_switch') label = `${getLabel('network_switch')}${device.port_count ? ` (${device.port_count}P)` : ''}`;
  else if (device.category === 'nvr') label = `${getLabel('nvr')}${device.hdd_capacity ? ` (${device.hdd_capacity.toUpperCase()})` : ''}`;
  else if (device.category === 'hdd') label = `${getLabel('hdd')}${device.hdd_capacity ? ` (${device.hdd_capacity.toUpperCase()})` : ''}`;
  else if (device.category === 'memory_card') label = `${getLabel('memory_card')}${device.memory_card_capacity ? ` (${device.memory_card_capacity.toUpperCase()})` : ''}`;
  else if (device.category === 'cat6_cable') label = `${getLabel('cat6_cable')}${device.cable_length ? ` (${device.cable_length}m)` : ''}`;
  else if (device.category === 'custom_device') label = device.custom_name || getLabel('custom_device');
  else label = device.category;
  
  // Add category label to parts (with the Type chosen from the price list)
  if (label) {
    parts.push(label + typeSuffix(device));
  }
  
  // Return combined parts or just label if no specific details
  return parts.length > 0 ? parts.join(' - ') : label;
}

function getDeviceTypeSummary(devices: Device[], rooms: Room[], categoryLabels: Record<string, string> = {}, weightOf: (d: Device) => number = () => 0): DeviceTypeSummary[] {
  const summaryMap = new Map<string, DeviceTypeSummary>();

  devices.forEach(device => {
    const label = getDeviceLabel(device, rooms, categoryLabels);
    const key = `${device.category}_${label}`;
    
    // For cables, use cable_length instead of quantity
    const effectiveQuantity = device.category === 'cat6_cable' && device.cable_length 
      ? device.cable_length 
      : device.quantity;
    
    const deviceTotal = device.unit_price * effectiveQuantity;
    
    if (summaryMap.has(key)) {
      const existing = summaryMap.get(key)!;
      existing.count += effectiveQuantity;
      existing.total += deviceTotal;
      existing.units = (existing.units ?? 0) + weightOf(device);
    } else {
      summaryMap.set(key, {
        label,
        count: effectiveQuantity,
        total: deviceTotal,
        units: weightOf(device),
        installationOnly: isInstallationOnly(device)
      });
    }
  });

  return Array.from(summaryMap.values()).sort((a, b) => a.label.localeCompare(b.label));
}

function getCategorizedSummary(devices: Device[], rooms: Room[], categoryLabels: Record<string, string> = {}, weightOf: (d: Device) => number = () => 0): CategoryGroup[] {
  const deviceSummary = getDeviceTypeSummary(devices, rooms, categoryLabels, weightOf);
  
  const getLabel = (category: string) => {
    return categoryLabels[category] || DEFAULT_LABELS[category] || category;
  };

  // COMPREHENSIVE: All device types included
  const lightingCategories = [
    'mini_switch', 'touch_switch', 'motion_sensor', 'presence_sensor', 'mini_shutter_switch', 'touch_shutter_switch'
  ];

  const shadingCategories = [
    'shutter_switch', 'smart_shutter_switch', 'curtain_switch', 
    'curtain_motor', 'curtain_rail', 'roller_blind_motor'
  ];

  const securityAccessCategories = [
    'camera', 'wifi_camera', 'nvr', 'hdd', 'memory_card', 'bracket', 
    'intercom', 'smart_lock',
    'gas_sensor', 'water_leak_sensor', 'smoke_sensor', 
    'gas_valve', 'water_valve'
  ];

  const networkingCategories = [
    'access_point', 'mesh_wifi', 'network_switch', 'repeater', 'cat6_cable'
  ];

  const controlCategories = [
    'ir_remote', 'central_control', 'smart_plug', 
    'zigbee_hub', 'matter_hub', 'custom_device'
  ];

  const lightingDevices = deviceSummary.filter(d => {
    const device = devices.find(dev => getDeviceLabel(dev, rooms, categoryLabels) === d.label);
    return device && lightingCategories.includes(device.category);
  });

  const shadingDevices = deviceSummary.filter(d => {
    const device = devices.find(dev => getDeviceLabel(dev, rooms, categoryLabels) === d.label);
    return device && shadingCategories.includes(device.category);
  });

  const securityAccessDevices = deviceSummary.filter(d => {
    const device = devices.find(dev => getDeviceLabel(dev, rooms, categoryLabels) === d.label);
    return device && securityAccessCategories.includes(device.category);
  });

  const networkingDevices = deviceSummary.filter(d => {
    const device = devices.find(dev => getDeviceLabel(dev, rooms, categoryLabels) === d.label);
    return device && networkingCategories.includes(device.category);
  });

  const controlDevices = deviceSummary.filter(d => {
    const device = devices.find(dev => getDeviceLabel(dev, rooms, categoryLabels) === d.label);
    return device && controlCategories.includes(device.category);
  });

  const groups: CategoryGroup[] = [];

  if (lightingDevices.length > 0) {
    groups.push({
      name: getLabel('group_light'),
      devices: lightingDevices,
      subtotal: lightingDevices.reduce((sum, d) => sum + d.total, 0)
    });
  }

  if (shadingDevices.length > 0) {
    groups.push({
      name: getLabel('group_shading'),
      devices: shadingDevices,
      subtotal: shadingDevices.reduce((sum, d) => sum + d.total, 0)
    });
  }

  if (securityAccessDevices.length > 0) {
    groups.push({
      name: getLabel('group_cctv_security'),
      devices: securityAccessDevices,
      subtotal: securityAccessDevices.reduce((sum, d) => sum + d.total, 0)
    });
  }

  if (networkingDevices.length > 0) {
    groups.push({
      name: getLabel('group_networking'),
      devices: networkingDevices,
      subtotal: networkingDevices.reduce((sum, d) => sum + d.total, 0)
    });
  }

  if (controlDevices.length > 0) {
    groups.push({
      name: getLabel('group_central_control'),
      devices: controlDevices,
      subtotal: controlDevices.reduce((sum, d) => sum + d.total, 0)
    });
  }

  groups.forEach(g => {
    g.installUnits = g.devices.reduce((sum, d) => sum + (d.units ?? 0), 0);
  });

  return groups;
}

/**
 * The block that closes a client document: a signature line and a date line, then the approval date,
 * the installation date and the guarantee period. A quotation prints it on its acceptance page, an
 * invoice at the foot of its single page, so both carry the same block from one place.
 */
function drawClosingBlock(
  doc: jsPDF,
  startY: number,
  { approvalDate, installationDate, warrantyStartDate, warrantyEndDate }: {
    approvalDate: string | null;
    installationDate: string | null;
    warrantyStartDate: string | null;
    warrantyEndDate: string | null;
  },
): number {
  let y = startY;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Client Signature:', 15, y);
  doc.line(50, y, 120, y);

  y += 12;
  doc.text('Date:', 15, y);
  doc.line(50, y, 120, y);

  y += 12;
  doc.setFontSize(10);
  if (approvalDate) {
    doc.text(`Client Approval Date: ${formatDate(approvalDate)}`, 15, y);
    y += 6;
  }
  if (installationDate) {
    doc.text(`Installation Date: ${formatDate(installationDate)}`, 15, y);
    y += 6;
  }
  if (warrantyStartDate || warrantyEndDate) {
    doc.text(`Guarantee Period: ${formatDate(warrantyStartDate)} To ${formatDate(warrantyEndDate)}`, 15, y);
    y += 6;
  }

  return y;
}

/**
 * The payment position on an invoice: what the invoice is for, what has been paid and what is still
 * due, said in words as well as figures. It reads the record, so a part-paid or unpaid invoice says
 * so instead of claiming to be settled.
 */
function drawPaymentBlock(
  doc: jsPDF,
  startY: number,
  { totalAmount, paid, remaining }: { totalAmount: number; paid: number; remaining: number },
): number {
  let y = startY;
  const money = (n: number) => `EGP ${formatCurrency(Math.abs(n))}`;
  const settled = remaining <= 0.004;
  const overpaid = remaining < -0.004;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Payment', 15, y);
  y += 7;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Invoice total: ${money(totalAmount)}`, 15, y);
  y += 5;
  doc.text(`Amount paid: ${money(paid)}`, 15, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.text(`Balance due: ${money(settled ? 0 : remaining)}`, 15, y);
  y += 5;

  const statement = settled
    ? (overpaid
      ? `Paid in full. Nothing is outstanding, and the account is in credit by ${money(remaining)}.`
      : 'Paid in full. Nothing is outstanding on this invoice.')
    : paid <= 0.004
      ? `Unpaid. The full ${money(remaining)} is outstanding on this invoice.`
      : `Part paid. ${money(remaining)} is still outstanding on this invoice.`;
  doc.text(statement, 15, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  return y;
}

export async function exportToPDF({ 
  devices, 
  rooms, 
  clientInfo,
  commissioningFee = 0,
  visitFee = 0,
  installationFee = 0,
  vatPercentage = 0,
  discountType = null,
  discountValue = 0,
  currentVersion = 1,
  totalPaid = 0,
  remainingBalance = 0,
  payments = [],
  approvalDate = null,
  warrantyStartDate = null,
  warrantyEndDate = null,
  installationDate = null,
  includeSmartSystemsLogo = true,
  isInvoice = false,
  invoiceNumber = null,
  invoiceDate = null,
  categoryLabels = {},
  openInNewTab = false,
  targetWindow = null,
}: PDFExportOptions) {
  const doc = new jsPDF();
  
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let yPosition = 20;

  const devicesSubtotal = devices.reduce((sum, d) => sum + (d.quantity * d.unit_price), 0);
  // The installation / service fee is split by installation units (ICU), not by price.
  // Items without installation (hard disk, memory card, anything not in the ICU list) carry none.
  const installWeightData = await loadInstallWeightData();
  const weightOf = makeWeightOf(devices, installWeightData);
  const installUnitsOf = (list: Device[]) => list.reduce((sum, d) => sum + weightOf(d), 0);
  const installUnitsTotal = installUnitsOf(devices);
  const vatAmount = devicesSubtotal * (vatPercentage / 100);
  const devicesTotalWithVAT = devicesSubtotal + vatAmount;
  const serviceFees = commissioningFee + visitFee + installationFee;
  const subtotalBeforeDiscount = devicesTotalWithVAT + serviceFees;

  // Calculate discount - ensure numeric values
  let discountAmount = 0;
  const dValue = Number(discountValue) || 0;
  if (discountType && dValue > 0) {
    if (discountType === 'percentage') {
      discountAmount = subtotalBeforeDiscount * (dValue / 100);
    } else {
      discountAmount = dValue;
    }
  }

  const grandTotal = Math.max(0, subtotalBeforeDiscount - discountAmount);
  
  // Calculate actual due amount: Total - Paid
  const actualDueAmount = remainingBalance !== undefined ? remainingBalance : (grandTotal - totalPaid);

  try {
    const prosmartLogo = await loadImage(COMPANY_INFO.prosmartLogoPath);
    doc.addImage(prosmartLogo, 'PNG', 15, yPosition, 25, 25);
  } catch (error) {
    console.warn('ProSmart logo not found:', error);
  }

  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('Smart Home Automation', pageWidth / 2, yPosition + 8, { align: 'center' });
  
  doc.setFontSize(14);
  doc.setFont('helvetica', 'normal');
  doc.text(isInvoice ? 'INVOICE' : 'Quotation', pageWidth / 2, yPosition + 15, { align: 'center' });

  // Add version badge
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setFillColor(240, 240, 240);
  doc.roundedRect(pageWidth / 2 - 10, yPosition + 17, 20, 6, 2, 2, 'F');
  doc.setTextColor(60, 60, 60);
  doc.text(`V${currentVersion}`, pageWidth / 2, yPosition + 21, { align: 'center' });
  doc.setTextColor(0, 0, 0);

  // Add Smart Systems logo with proper aspect ratio (only if enabled)
  // CRITICAL: Logo positioned to avoid overlapping with financial information
  if (includeSmartSystemsLogo) {
    try {
      const smartSystemsLogo = await loadImage(COMPANY_INFO.smartSystemsLogoPath);
      
      // New transparent logo dimensions: 720x320 (aspect ratio 2.25:1)
      // Optimized size for professional appearance without overlapping content
      const logoWidth = 45;
      const logoHeight = (smartSystemsLogo.height / smartSystemsLogo.width) * logoWidth;
      
      // Position logo in top-right corner with adequate margin
      const logoX = pageWidth - logoWidth - 10; // 10 units margin from right edge
      const logoY = yPosition + 2; // Slight offset from top
      
      doc.addImage(smartSystemsLogo, 'PNG', logoX, logoY, logoWidth, logoHeight);
    } catch (error) {
      console.warn('Smart Systems logo not found or could not be loaded:', error);
    }
  }

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  if (isInvoice) {
    // An invoice carries its own date - the date the payment is in - and the delivery date.
    // Both are stored, so reprinting an old invoice prints the same dates, not today's.
    const invoiceDateText = invoiceDate ? formatDate(invoiceDate) : '-';
    const deliveryDateText = installationDate ? formatDate(installationDate) : '-';
    doc.text(`Invoice Date: ${invoiceDateText}    Delivery Date: ${deliveryDateText}`, pageWidth / 2, yPosition + 28, { align: 'center' });
  } else {
    const currentDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    doc.text(`Date: ${currentDate}`, pageWidth / 2, yPosition + 28, { align: 'center' });
  }

  // Move Total text down to avoid logo overlap - positioned below logo area
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total: EGP ${formatCurrency(grandTotal)}`, pageWidth - 15, yPosition + 35, { align: 'right' });

  yPosition += 42; // Increased from 35 to accommodate moved total text

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Client Information', 15, yPosition);

  yPosition += 5;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');

  if (isInvoice && invoiceNumber) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Invoice No: ${invoiceNumber}`, 15, yPosition);
    doc.setFont('helvetica', 'normal');
    yPosition += 4;
  }

  if (clientInfo) {
    if (clientInfo.project_code) {
      doc.text(`Project Code: ${pdfText(clientInfo.project_code)}`, 15, yPosition);
      yPosition += 4;
    }
    doc.text(`Client Name: ${pdfText(clientInfo.client_name)}`, 15, yPosition);
    yPosition += 4;
    if (clientInfo.phone_number) {
      doc.text(`Phone: ${clientInfo.phone_number}`, 15, yPosition);
      yPosition += 4;
    }
    if (clientInfo.address) {
      doc.text(`Address: ${pdfText(clientInfo.address)}`, 15, yPosition);
      yPosition += 4;
    }
    if (clientInfo.last_amendment_date) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(220, 53, 69); // Use red for amendment
      doc.text(`Last Amendment: ${formatDate(clientInfo.last_amendment_date)}`, 15, yPosition);
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'normal');
      yPosition += 4;
    }
  }

  yPosition += 8;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Device Summary by Room', 15, yPosition);

  yPosition += 8;

  const tableData: any[] = [];

  // Every device lands in exactly one block: the rooms in order, then anything with no room (or a room
  // that no longer exists) in a final block, so this table always adds up to the quotation's own totals.
  // A room name with Arabic in it cannot be set in jsPDF's built-in fonts: the glyphs come out as
  // mojibake. Those headers print their Latin part as text (so the row is never corrupted) and the
  // whole name is drawn over it as an image further down, when a canvas is available to shape it.
  const arabicRoomHeaders: { rowIndex: number; name: string }[] = [];

  groupDevicesByRoom(devices, rooms).forEach(group => {
    const roomDevices = group.devices;

    const roomName = group.name.toUpperCase();
    const roomNameForCell = hasArabic(roomName) ? (latinOnly(roomName) || 'ROOM') : roomName;
    if (hasArabic(roomName)) {
      arabicRoomHeaders.push({ rowIndex: tableData.length, name: roomName });
    }

    tableData.push([
      { content: roomNameForCell, colSpan: 7, styles: { fillColor: [66, 139, 202], textColor: [255, 255, 255], fontStyle: 'bold' } }
    ]);

    let roomDevicesSubtotal = 0;
    let roomDevicesVAT = 0;

    roomDevices.forEach(device => {
      const label = pdfText(getDeviceLabel(device, rooms, categoryLabels));
      
      // For cables, use cable_length instead of quantity
      const effectiveQuantity = device.category === 'cat6_cable' && device.cable_length 
        ? device.cable_length 
        : device.quantity;
      
      const subtotal = effectiveQuantity * device.unit_price;
      const deviceVAT = subtotal * (vatPercentage / 100);
      const deviceTotal = subtotal + deviceVAT;

      roomDevicesSubtotal += subtotal;
      roomDevicesVAT += deviceVAT;

      // Format protocol display: capitalize first letter
      const protocolDisplay = device.protocol 
        ? device.protocol.charAt(0).toUpperCase() + device.protocol.slice(1)
        : '-';

      const installationOnly = isInstallationOnly(device);
      // An installation-only line has no equipment money, so its row prints the installation it stands for
      const lineInstallation = installationOnly ? lineInstallationAmount(device, installWeightData) : 0;
      tableData.push([
        label,
        protocolDisplay,
        device.category === 'cat6_cable' && device.cable_length 
          ? `${device.cable_length}m` 
          : device.quantity.toString(),
        installationOnly ? '-' : `EGP ${formatCurrency(device.unit_price)}`,
        installationOnly ? '-' : `EGP ${formatCurrency(subtotal)}`,
        installationOnly ? '-' : `${vatPercentage}%`,
        installationOnly
          ? (lineInstallation > 0 ? `EGP ${formatCurrency(lineInstallation)}` : '-')
          : `EGP ${formatCurrency(deviceTotal)}`
      ]);

      // Installation-only line: the client sees the installation charged for that line, and where it comes from
      if (installationOnly) {
        tableData.push([
          {
            content: lineInstallation > 0
              ? `Installation only: EGP ${formatCurrency(lineInstallation)} is the installation for this line (${lineInstallationSourceText(device, installWeightData)}). It carries no equipment price and no equipment VAT, and it is already inside the Service Fee below, not in the room subtotal.`
              : `Installation only: this line carries no installation yet. ${lineInstallationProblem(device, installWeightData)?.fix ?? 'Add a matching row in the ICU Database panel.'}`,
            colSpan: 7,
            styles: {
              fontSize: 8,
              textColor: [100, 100, 100],
              fontStyle: 'italic',
              fillColor: [250, 250, 250],
              cellPadding: { top: 2, right: 4, bottom: 2, left: 8 }
            }
          }
        ]);
      }

      // Add installation note if exists
      if (device.installation_note && device.installation_note.trim()) {
        tableData.push([
          { 
            content: `Note: ${device.installation_note}`, 
            colSpan: 7, 
            styles: { 
              fontSize: 8, 
              textColor: [100, 100, 100], 
              fontStyle: 'italic',
              fillColor: [250, 250, 250],
              cellPadding: { top: 2, right: 4, bottom: 2, left: 8 }
            } 
          }
        ]);
      }
    });

    const roomDevicesTotal = roomDevicesSubtotal + roomDevicesVAT;
    const roomRatio = installUnitsTotal > 0 ? installUnitsOf(roomDevices) / installUnitsTotal : 0;
    const roomServiceFee = serviceFees * roomRatio;

    tableData.push([
      { content: 'Subtotal', colSpan: 6, styles: { halign: 'right', textColor: [100, 100, 100], fontSize: 8, fillColor: [245, 245, 245] } },
      { content: `EGP ${formatCurrency(roomDevicesTotal)}`, styles: { textColor: [100, 100, 100], fontSize: 8, fillColor: [245, 245, 245], fontStyle: 'bold' } }
    ]);

    if (roomServiceFee > 0) {
      tableData.push([
        { content: 'Service Fee (by installation units)', colSpan: 6, styles: { halign: 'right', textColor: [100, 100, 100], fontSize: 8, fillColor: [245, 245, 245], fontStyle: 'italic' } },
        { content: `EGP ${formatCurrency(roomServiceFee)}`, styles: { textColor: [100, 100, 100], fontSize: 8, fillColor: [245, 245, 245], fontStyle: 'bold' } }
      ]);
    }

    const roomGrandTotal = roomDevicesTotal + roomServiceFee;
    tableData.push([
      { content: `${pdfText(group.name.toUpperCase())} Total`, colSpan: 6, styles: { fontStyle: 'bold', halign: 'right', fillColor: [230, 230, 230] } },
      { content: `EGP ${formatCurrency(roomGrandTotal)}`, styles: { fontStyle: 'bold', fillColor: [230, 230, 230] } }
    ]);
  });

  // Add discount row to the main table for clarity if it exists
  if (discountAmount > 0) {
    tableData.push([
      { content: 'SUBTOTAL (BEFORE DISCOUNT)', colSpan: 6, styles: { halign: 'right', fontStyle: 'bold', fillColor: [240, 240, 240], textColor: [0, 0, 0] } },
      { content: `EGP ${formatCurrency(subtotalBeforeDiscount)}`, styles: { fontStyle: 'bold', fillColor: [240, 240, 240], textColor: [0, 0, 0] } }
    ]);

    const discountLabel = discountType === 'percentage' 
      ? `Discount (${discountValue}%)` 
      : 'Discount (Fixed)';
    tableData.push([
      { content: discountLabel, colSpan: 6, styles: { halign: 'right', fontStyle: 'bold', fillColor: [245, 245, 245], textColor: [0, 0, 0] } },
      { content: `- EGP ${formatCurrency(discountAmount)}`, styles: { fontStyle: 'bold', fillColor: [245, 245, 245], textColor: [220, 53, 69] } }
    ]);
  }

  tableData.push([
    { content: 'GRAND TOTAL', colSpan: 6, styles: { fontStyle: 'bold', halign: 'right', fillColor: [66, 139, 202], textColor: [255, 255, 255], fontSize: 11 } },
    { content: `EGP ${formatCurrency(grandTotal)}`, styles: { fontStyle: 'bold', fillColor: [66, 139, 202], textColor: [255, 255, 255], fontSize: 11 } }
  ]);

  // A money value must never cross a cell border: the three money columns are sized to the widest amount in this
  // quotation (a six-figure price overflows a fixed 26 mm column), and the table font shrinks a little if even that
  // is not enough. The device column takes whatever is left and long names wrap inside it.
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  const widestGrand = doc.getTextWidth(`EGP ${formatCurrency(grandTotal)}`);
  doc.setFontSize(9);
  const widestMoney = Math.max(
    widestGrand,
    ...tableData.flatMap((row) =>
      row
        .filter((cell: any) => typeof cell === 'string' && cell.startsWith('EGP '))
        .map((cell: any) => doc.getTextWidth(cell)),
    ),
  );
  const needMoney = widestMoney + 6;
  const moneyW = Math.min(34, needMoney);
  const tableFont = needMoney > 34 ? Math.max(6.5, 9 * (34 / needMoney)) : 9;
  const deviceW = pageWidth - 30 - (20 + 12 + moneyW * 3 + 12);

  autoTable(doc, {
    startY: yPosition,
    head: [['Device', 'Protocol', 'Qty', 'Unit Price', 'Subtotal', 'VAT', 'Total']],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: tableFont,
      cellPadding: 2
    },
    headStyles: {
      fillColor: [52, 58, 64],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: Math.min(9, tableFont)
    },
    columnStyles: {
      0: { cellWidth: deviceW },               // Device - takes the space the money columns do not need
      1: { cellWidth: 20, halign: 'center' },  // Protocol
      2: { cellWidth: 12, halign: 'center' },  // Qty
      3: { cellWidth: moneyW, halign: 'right' },  // Unit Price
      4: { cellWidth: moneyW, halign: 'right' },  // Subtotal
      5: { cellWidth: 12, halign: 'center' },  // VAT
      6: { cellWidth: moneyW, halign: 'right' }   // Total
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const header = arabicRoomHeaders.find((h) => h.rowIndex === data.row.index);
      if (!header) return;
      drawMixedTextLine(doc, header.name, data.cell.x + 2, data.cell.y + 1.6, data.cell.width - 4, data.cell.styles.fontSize || 8, {
        bold: true,
        color: '#ffffff',
        background: '#428bca',
      });
    }
  });

  yPosition = (doc as any).lastAutoTable.finalY + 10;

  // The preliminary note is about a quotation still to be confirmed: it says the quantities may move.
  // An invoice is the confirmed record, so the note stays off it.
  if (!isInvoice) {
    yPosition = drawQuotationNote(doc, yPosition, pageWidth, pageHeight) + 12;
  }

  // The 18-month warranty, right under the totals on the quotation itself. It is also on the terms page at
  // the back, but the client reads the page with the money on it, so the warranty is stated there too.
  if (yPosition > pageHeight - 25) {
    doc.addPage();
    yPosition = 20;
  }
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  // An invoice is two pages: the bill itself (client, items, total, what has been paid, the warranty
  // line) and a closing page carrying the signature and the dates. The category summary, the financial
  // summary page and the terms page belong to the offer, not to the bill, so they are not built for an
  // invoice at all; the payment figures that were on the financial summary are stated here instead.
  if (isInvoice) {
    if (yPosition + 44 > pageHeight - 40) {
      doc.addPage();
      yPosition = 20;
    }
    yPosition = drawPaymentBlock(doc, yPosition + 4, {
      totalAmount: grandTotal,
      paid: totalPaid,
      remaining: actualDueAmount,
    }) + 4;
  }

  doc.text('All devices are under warranty for 18 months from delivery date.', 15, yPosition);
  yPosition += 8;

  if (isInvoice) {
    doc.addPage();
    drawClosingBlock(doc, 20, { approvalDate, installationDate, warrantyStartDate, warrantyEndDate });
  }

  const categorizedSummary = getCategorizedSummary(devices, rooms, categoryLabels, weightOf);

  // The device-type summary and the category summary are reference pages for an offer.
  if (!isInvoice) {
    if (yPosition > pageHeight - 60) {
      doc.addPage();
      yPosition = 20;
    }

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('DEVICE TYPE SUMMARY (REFERENCE)', 15, yPosition);
    yPosition += 10;

    categorizedSummary.forEach((group, index) => {
      if (yPosition > pageHeight - 80) {
        doc.addPage();
        yPosition = 20;
      }

      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setFillColor(240, 240, 240);
      doc.rect(15, yPosition - 5, pageWidth - 30, 8, 'F');
      doc.setTextColor(66, 139, 202);
      doc.text(pdfText(group.name), 17, yPosition);
      doc.setTextColor(0, 0, 0);
      yPosition += 10;

      const groupTableData = group.devices.map(item => [
        item.label,
        item.count.toString(),
        item.installationOnly
          ? ((item.units ?? 0) > 0 ? `EGP ${formatCurrency(item.units ?? 0)}` : '-')
          : `EGP ${formatCurrency(item.total)}`
      ]);

      groupTableData.push([
        { content: `${pdfText(group.name)} Subtotal`, styles: { fontStyle: 'bold', fillColor: [245, 245, 245] } } as any,
        { content: group.devices.reduce((sum, d) => sum + d.count, 0).toString(), styles: { fontStyle: 'bold', fillColor: [245, 245, 245], halign: 'center' } } as any,
        { content: `EGP ${formatCurrency(group.subtotal)}`, styles: { fontStyle: 'bold', fillColor: [245, 245, 245], halign: 'right' } } as any
      ]);

      autoTable(doc, {
        startY: yPosition,
        head: [['Device Type', 'Quantity', 'Total']],
        body: groupTableData,
        theme: 'grid',
        styles: {
          fontSize: 8,
          cellPadding: 2
        },
        headStyles: {
          fillColor: [52, 58, 64],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8
        },
        columnStyles: {
          0: { cellWidth: 100 },
          1: { cellWidth: 40, halign: 'center' },
          2: { cellWidth: 50, halign: 'right' }
        }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 8;
    });

  }

  // The category summary page is reference material for an offer; an invoice does not carry it.
  if (!isInvoice) {
    // Add Category Summary Table (NEW REQUIREMENT)
    doc.addPage();
    yPosition = 25;
  
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('CATEGORY SUMMARY', pageWidth / 2, yPosition, { align: 'center' });
  
    yPosition += 18;

    // Calculate pro-rated installation costs per category
    const devicesSubtotalForProRata = installUnitsTotal;

    const categorySummaryData: any[] = [
      [
        { content: 'Category', styles: { fontStyle: 'bold', fillColor: [66, 139, 202], textColor: [255, 255, 255] } },
        { content: 'Equipment Cost', styles: { fontStyle: 'bold', fillColor: [66, 139, 202], textColor: [255, 255, 255], halign: 'right' } },
        { content: 'Installation Cost', styles: { fontStyle: 'bold', fillColor: [66, 139, 202], textColor: [255, 255, 255], halign: 'right' } },
        { content: 'Total', styles: { fontStyle: 'bold', fillColor: [66, 139, 202], textColor: [255, 255, 255], halign: 'right' } }
      ]
    ];

    categorizedSummary.forEach(category => {
      const categoryInstallationCost = devicesSubtotalForProRata > 0 
        ? ((category.installUnits ?? 0) / devicesSubtotalForProRata) * installationFee 
        : 0;
      const categoryTotal = category.subtotal + categoryInstallationCost;

      categorySummaryData.push([
        category.name,
        `EGP ${formatCurrency(category.subtotal)}`,
        `EGP ${formatCurrency(categoryInstallationCost)}`,
        `EGP ${formatCurrency(categoryTotal)}`
      ]);
    });

    // Add Grand Total row
    const totalEquipmentCost = categorizedSummary.reduce((sum, cat) => sum + cat.subtotal, 0);
    const totalInstallationCost = installationFee;
    const grandTotalForCategories = totalEquipmentCost + totalInstallationCost;

    categorySummaryData.push([
      { content: 'Grand Total', styles: { fontStyle: 'bold', fontSize: 11, fillColor: [240, 240, 240] } },
      { content: `EGP ${formatCurrency(totalEquipmentCost)}`, styles: { fontStyle: 'bold', fontSize: 11, fillColor: [240, 240, 240], halign: 'right' } },
      { content: `EGP ${formatCurrency(totalInstallationCost)}`, styles: { fontStyle: 'bold', fontSize: 11, fillColor: [240, 240, 240], halign: 'right' } },
      { content: `EGP ${formatCurrency(grandTotalForCategories)}`, styles: { fontStyle: 'bold', fontSize: 11, fillColor: [66, 139, 202], textColor: [255, 255, 255], halign: 'right' } }
    ]);

    autoTable(doc, {
      startY: yPosition,
      head: [],
      body: categorySummaryData,
      theme: 'grid',
      styles: {
        fontSize: 10,
        cellPadding: 5,
        lineWidth: 0.1,
        lineColor: [200, 200, 200]
      },
      columnStyles: {
        0: { cellWidth: 60, fontStyle: 'bold' },
        1: { cellWidth: 45, halign: 'right' },
        2: { cellWidth: 45, halign: 'right' },
        3: { cellWidth: 40, halign: 'right' }
      },
      margin: { top: 25, left: 15, right: 15 }
    });

  }

  // The financial summary and the payment history are the offer's working pages: an invoice is
  // the single page already built, with its total on it.
  if (!isInvoice) {
    // Add Financial Summary Section
    // LAYOUT OPTIMIZATION: Adequate spacing to prevent logo overlap
    doc.addPage();
    yPosition = 25; // Increased from 20 to provide more top margin
  
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('FINANCIAL SUMMARY', pageWidth / 2, yPosition, { align: 'center' });
  
    yPosition += 18; // Increased from 15 for better spacing
  
    // Financial breakdown table with clear Total Amount display
    const financialData = [
      ['Devices Subtotal', `EGP ${formatCurrency(devicesSubtotal)}`],
      [`VAT (${vatPercentage}%)`, `EGP ${formatCurrency(vatAmount)}`],
      ['Devices Total (with VAT)', `EGP ${formatCurrency(devicesTotalWithVAT)}`],
      ['Commissioning Fee', `EGP ${formatCurrency(commissioningFee)}`],
      ['Visit Fee', `EGP ${formatCurrency(visitFee)}`],
      ['Installation & Commissioning', `EGP ${formatCurrency(installationFee)}`],
      ['Subtotal (Before Discount)', `EGP ${formatCurrency(subtotalBeforeDiscount)}`],
    ];

    if (discountAmount > 0) {
      const discountLabel = discountType === 'percentage' 
        ? `Discount (${discountValue}%)` 
        : 'Discount (Fixed)';
      financialData.push([
        { content: discountLabel, styles: { fontStyle: 'bold', textColor: [220, 53, 69] } } as any, 
        { content: `- EGP ${formatCurrency(discountAmount)}`, styles: { fontStyle: 'bold', textColor: [220, 53, 69] } } as any
      ]);
    }

    financialData.push(
      [{ content: '', colSpan: 2, styles: { minCellHeight: 3, fillColor: [255, 255, 255] } } as any], // Spacer
      [{ content: 'TOTAL AMOUNT', styles: { fontStyle: 'bold', fontSize: 12, fillColor: [66, 139, 202], textColor: [255, 255, 255] } } as any, 
       { content: `EGP ${formatCurrency(grandTotal)}`, styles: { fontStyle: 'bold', fontSize: 12, fillColor: [66, 139, 202], textColor: [255, 255, 255] } } as any],
      [{ content: '', colSpan: 2, styles: { minCellHeight: 6, fillColor: [255, 255, 255] } } as any], // Enhanced spacer
      [{ content: 'PAYMENT STATUS', colSpan: 2, styles: { fontStyle: 'bold', fontSize: 12, fillColor: [240, 240, 240], textColor: [0, 0, 0], halign: 'center' } } as any],
      [{ content: 'Paid Amount', styles: { fontStyle: 'bold', fontSize: 11 } } as any, 
       { content: `EGP ${formatCurrency(totalPaid)}`, styles: { fontStyle: 'bold', fontSize: 11, textColor: [40, 167, 69] } } as any],
      [{ content: 'Due Amount', styles: { fontStyle: 'bold', fontSize: 11 } } as any, 
       { content: `EGP ${formatCurrency(actualDueAmount)}`, styles: { fontStyle: 'bold', fontSize: 11, textColor: actualDueAmount > 0 ? [220, 53, 69] : [40, 167, 69] } } as any]
    );
  
    autoTable(doc, {
      startY: yPosition,
      body: financialData,
      theme: 'grid',
      styles: {
        fontSize: 10,
        cellPadding: 6, // Increased from 5 for better spacing
        lineWidth: 0.1,
        lineColor: [200, 200, 200]
      },
      columnStyles: {
        0: { cellWidth: 100, fontStyle: 'bold' },
        1: { cellWidth: 90, halign: 'right' }
      },
      margin: { top: 25, left: 15, right: 15 } // Enhanced margins to prevent overlap
    });

    // Add Payment History section if there are payments
    if (payments && payments.length > 0) {
      yPosition = (doc as any).lastAutoTable.finalY + 10;
      if (yPosition > pageHeight - 60) {
        doc.addPage();
        yPosition = 20;
      }
    
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('PAYMENT HISTORY', 15, yPosition);
      yPosition += 8;
    
      const paymentTableData = payments.map(p => [
        formatDate(p.payment_date),
        `EGP ${formatCurrency(p.amount)}`,
        p.payment_method,
        p.notes || '-'
      ]);
    
      autoTable(doc, {
        startY: yPosition,
        head: [['Date', 'Amount', 'Method', 'Notes']],
        body: paymentTableData,
        theme: 'grid',
        styles: { fontSize: 9, cellPadding: 3 },
        headStyles: { fillColor: [52, 58, 64], textColor: [255, 255, 255] },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'center' }
        }
      });
    
      yPosition = (doc as any).lastAutoTable.finalY + 10;
    }

  }

  // The closing page exists to carry the signature and the dates on a quotation. An invoice prints
  // that block on its own page, so this page is not built for it.
  if (!isInvoice) {
    doc.addPage();

    yPosition = 20;
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text(isInvoice ? 'INVOICE TERMS' : 'CLIENT ACCEPTANCE', pageWidth / 2, yPosition, { align: 'center' });

    yPosition += 20;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
  
    // An invoice carries no terms page, so nothing is enclosed with it: the line pointing at an enclosed
    // disclaimer was removed from this page rather than left pointing at a page that is not there.
    const acceptanceText = isInvoice ? [
      'This invoice represents the final billing for services and products provided.',
      'Payment is due according to the agreed terms and conditions.',
      '',
      'Please retain this invoice for your records.'
    ] : [
      'I hereby acknowledge that I have reviewed and accept the quotation provided above.',
      'I understand and agree to the terms and conditions outlined in this document.',
      '',
      'The enclosed disclaimer is an integral part of this offer.'
    ];

    acceptanceText.forEach(line => {
      doc.text(line, 15, yPosition);
      yPosition += 8;
    });

    yPosition += 15;
    yPosition = drawClosingBlock(doc, yPosition, { approvalDate, installationDate, warrantyStartDate, warrantyEndDate });
  }

  // The terms page is the offer's small print: validity, payment split, delivery windows, exclusions.
  // An invoice is the bill for work already agreed and done, so the whole page stays off it and the
  // document ends on the page that carries the dates and the signature.
  if (!isInvoice) {
    // Add Terms & Conditions Section
    doc.addPage();
    yPosition = 20;
  
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('TERMS & CONDITIONS', pageWidth / 2, yPosition, { align: 'center' });
  
    yPosition += 15;
  
    // Important Notice
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(220, 53, 69); // Red color for important notice
    const importantNotice = 'The company is not responsible for damage caused by missing power protector and recommends installing one.';
    const noticeLines = doc.splitTextToSize(importantNotice, pageWidth - 30);
    doc.text(noticeLines, 15, yPosition);
    yPosition += noticeLines.length * 6 + 8;
  
    doc.setTextColor(0, 0, 0); // Reset to black
  
    // Payment terms belong to the offer, not to the bill: an invoice has already been paid or is due,
    // so the 70/30 split and the 70% cancellation condition are printed on quotations only.
    if (!isInvoice) {
      // Payment Conditions
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('Payment Conditions:', 15, yPosition);
      yPosition += 8;

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      const paymentConditions = 'If order is cancelled by the customer where return is not possible, then cancellation Fees will be calculated at 70% from the total PO Value, otherwise shipping and handling fees will be deducted from downpayment and the balance will be refunded to the customer.';
      const paymentLines = doc.splitTextToSize(paymentConditions, pageWidth - 30);
      doc.text(paymentLines, 15, yPosition);
      yPosition += paymentLines.length * 6 + 8;

      // Payment Terms
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('Payment Terms:', 15, yPosition);
      yPosition += 8;

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text('• 70% in advance payable in Cash with PO', 20, yPosition);
      yPosition += 6;
      doc.text('• 30% After delivery and Installation', 20, yPosition);
      yPosition += 10;
    }
  
    // Offer Validity - the same clause as the Brief Quotation, both taken from quotationNote.ts.
    // An invoice is not an offer: nothing on it is still open for a week at a moving price, so this
    // block belongs to quotations only.
    if (!isInvoice) {
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('Offer Validity:', 15, yPosition);
      yPosition += 8;

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      const validityLines = doc.splitTextToSize(QUOTATION_NOTE_EN_VALIDITY, pageWidth - 30);
      doc.text(validityLines, 15, yPosition);
      yPosition += validityLines.length * 6;
      yPosition += drawArabicLine(doc, QUOTATION_NOTE_AR_VALIDITY, 15, yPosition - 1, pageWidth - 30, 9) + 9;
    }

    // Prices Do Not Include
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Prices Do Not Include the Following:', 15, yPosition);
    yPosition += 8;
  
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    const exclusions = 'Power source, power source connections, conduits, ducts, ancillaries, network, network cables, fitting accessories, any Civil / Electrical works';
    const exclusionLines = doc.splitTextToSize(exclusions, pageWidth - 30);
    doc.text(exclusionLines, 15, yPosition);
    yPosition += exclusionLines.length * 6 + 8;
  
    // Delivery Terms
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Delivery Terms:', 15, yPosition);
    yPosition += 8;
  
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('• Delivery will be from 1 to 2 weeks from receiving down payment/PO', 20, yPosition);
    yPosition += 6;
    doc.text('• Delivery time may vary according to international market situation', 20, yPosition);
    yPosition += 6;
    doc.text('• Partial delivery is allowed', 20, yPosition);
    yPosition += 10;
  
    // General Terms
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('General Terms:', 15, yPosition);
    yPosition += 8;
  
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('• All devices are under warranty for 18 months from delivery date', 20, yPosition);
    yPosition += 6;
    doc.text('• Warranty is against manufacturing faults and not against misuse', 20, yPosition);
    yPosition += 6;
    const maintenanceText = '• Maintenance after warranty will be calculated @ 10% from total offer above and excludes all spare parts, and is optional under a separate maintenance contract';
    const maintenanceLines = doc.splitTextToSize(maintenanceText, pageWidth - 25);
    doc.text(maintenanceLines, 20, yPosition);
    yPosition += maintenanceLines.length * 6;

  }

  // Add footer to all pages
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 100, 100);
    
    const footerText = `${COMPANY_INFO.address} | Phone: ${COMPANY_INFO.phone} | ${COMPANY_INFO.website}`;
    doc.text(footerText, pageWidth / 2, pageHeight - 10, { align: 'center' });
    
    doc.text(`Page ${i}`, pageWidth - 15, pageHeight - 10, { align: 'right' });
  }

  const documentType = isInvoice ? 'Invoice' : 'Quotation';
  const fileName = `${documentType}_${clientInfo?.client_name?.replace(/\s+/g, '_') || 'Client'}_${new Date().toISOString().split('T')[0]}.pdf`;
  if (openInNewTab) {
    const pdfBlob = doc.output('blob');
    const pdfUrl = URL.createObjectURL(pdfBlob);
    const target = targetWindow || window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    if (target) target.location.href = pdfUrl;
    setTimeout(() => URL.revokeObjectURL(pdfUrl), 60_000);
  } else {
    doc.save(fileName);
  }
}
