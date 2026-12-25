import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { fetchAndComputeICUTotal } from '@/hooks/useICUCalculator';
import { useToast } from '@/hooks/use-toast';
import { exportToPDF, exportBriefToPDF } from '@/utils/pdfExportLazy';
import { exportDevicesToExcel } from '@/utils/excelExportLazy';
import { withDeviceBrand } from '@/utils/brands';
import { supabase } from '@/db/supabase';
import { getUserId } from '@/db/api';
import type { Room, Device, ClientInfo, Quotation } from '@/types/types';
import { isConvertedInvoice } from '@/types/types';
import type { ClientInfoSectionRef } from './ClientInfoSection';
import { useCategoryLabels } from '@/hooks/useCategoryLabels';
import { typeLabel } from '@/hooks/useDeviceTypes';
import ICUCalculatorPanel from '@/components/smart-home/ICUCalculatorPanel';
import { loadInstallWeightData, makeWeightOf, isInstallationOnly, installationOnlyLabel, lineInstallationAmount, lineInstallationSourceText, lineInstallationProblem } from '@/utils/installationShare';
import type { InstallWeightData } from '@/utils/installationShare';
import { groupDevicesByRoom } from '@/utils/roomGroups';


interface QuotationSummaryProps {
  rooms: Room[];
  devices: Device[];
  clientInfoRef: React.RefObject<ClientInfoSectionRef | null>;
  editingQuotation?: Quotation | null;
  /** The discount on this quotation. Held by the page so every view of the summary shows the same one. */
  discountType: 'percentage' | 'fixed' | null;
  discountValue: number;
  onDiscountChange: (type: 'percentage' | 'fixed' | null, value: number) => void;
  /**
   * The installation fee this quotation keeps, decided by the page that saves it. When set it wins over the
   * ICU panel's figure for the totals, the PDFs and the Excel export, so what he reads is what is stored.
   */
  installationFeeOverride?: number | null;
  /**
   * Called when he deliberately replaces that fee: a confirmed Recalculate, or a figure typed in the panel's
   * Manual Override. null means the quotation goes back to its own fee.
   */
  onInstallationOverride?: (fee: number | null) => void;
}

interface DeviceTypeSummary {
  category: string;
  label: string;
  details: string;
  count: number;
  total: number;
  installationOnly?: boolean;
  // Installation carried by an installation-only line, in EGP, and where it comes from.
  installationAmount?: number;
  installationSource?: string;
  // When the line ends up with no installation: why, and what to change in the ICU table.
  installationProblemShort?: string;
  installationProblemFix?: string;
}

interface CategoryGroup {
  name: string;
  devices: DeviceTypeSummary[];
  subtotal: number;
}

export default function QuotationSummary({
  rooms,
  devices,
  clientInfoRef,
  editingQuotation,
  discountType,
  discountValue,
  onDiscountChange,
  installationFeeOverride,
  onInstallationOverride,
}: QuotationSummaryProps) {
  const [clientInfo, setClientInfo] = useState<ClientInfo | null>(null);
  const { labels: categoryLabels, getLabel } = useCategoryLabels();
  const [isExporting, setIsExporting] = useState(false);
  const [isBriefExporting, setIsBriefExporting] = useState(false);
  const [commissioningFee, setCommissioningFee] = useState(0);
  const [visitFee, setVisitFee] = useState(0);
  const [vatPercentage, setVatPercentage] = useState(0);
  // ICU auto-computed total (the calculator's own figure)
  const [icuTotal, setIcuTotal] = useState(0);
  const handleIcuTotalChange = useCallback((total: number) => {
    setIcuTotal(total);
  }, []);
  // True when the ICU rules could not be read: there is no fee figure to show or to save.
  const [icuRulesFailed, setIcuRulesFailed] = useState(false);
  // The confirmed Recalculate: the fee before and after, waiting for his yes.
  const [recalcTarget, setRecalcTarget] = useState<{ from: number; to: number } | null>(null);
  const [isRecalculating, setIsRecalculating] = useState(false);
  // The installation fee is the one the quotation keeps. The ICU panel's figure only counts for a
  // quotation that has no fee of its own yet, or after he has deliberately replaced it.
  const installationFee = installationFeeOverride ?? icuTotal;
  const feeIsKnown = installationFeeOverride != null || !icuRulesFailed;
  const { toast } = useToast();

  // The service fee is split across rooms by installation weight (ICU units x quantity), never by price.
  const [weightData, setWeightData] = useState<InstallWeightData>({ items: [], rate: 0 });
  const [weightLoaded, setWeightLoaded] = useState(false);

  useEffect(() => {
    loadCommissioningData();
  }, []);


  useEffect(() => {
    let live = true;
    loadInstallWeightData().then((d) => { if (live) { setWeightData(d); setWeightLoaded(true); } });
    return () => { live = false; };
  }, []);

  // Get client info from editing quotation or form ref
  useEffect(() => {
    if (editingQuotation && editingQuotation.client_name && editingQuotation.project_code) {
      // In edit mode, use client info from the quotation
      setClientInfo({
        id: 'temp',
        client_name: editingQuotation.client_name,
        address: editingQuotation.client_address,
        phone_number: editingQuotation.client_phone,
        project_code: editingQuotation.project_code,
        last_amendment_date: editingQuotation.last_amendment_date || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    } else if (clientInfoRef.current) {
      // In normal mode, get from form
      const info = clientInfoRef.current.getClientInfo();
      if (info.client_name && info.project_code) {
        setClientInfo({
          id: 'temp',
          client_name: info.client_name,
          address: info.address || null,
          phone_number: info.phone_number || null,
          project_code: info.project_code,
          last_amendment_date: info.last_amendment_date || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      }
    }
  }, [editingQuotation, clientInfoRef, devices.length]); // Re-run when quotation or devices change

  const loadCommissioningData = async () => {
    try {
      const userId = await getUserId();
      const { data } = await supabase
        .from('commissioning_installation')
        .select('*')
        .eq('user_id', userId)
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (data) {
        setCommissioningFee(data.commissioning_fee || 0);
        setVisitFee(data.visit_fee || 0);
        setVatPercentage(data.vat_percentage || 0);
      }
    } catch (error) {
      console.error('Error loading commissioning data:', error);
    }
  };

  const getDeviceLabel = (device: Device) => {
    if (device.device_name) return withDeviceBrand(device, device.device_name);
    
    let label = getLabel(device.category);
    
    // gang and type are not part of the name: they are shown under it (see getDeviceDetails)
    if (device.intercom_type && device.category === 'intercom') {
      label = device.intercom_type === 'doorbell' ? 'Doorbell' : device.intercom_type === 'indoor_station' ? 'Indoor Station' : String(device.intercom_type).replace(/[_-]+/g, ' ');
    }
    else if (device.category === 'smart_lock') {
      // Client-supplied lock: the line carries installation only
      if (isInstallationOnly(device)) return installationOnlyLabel(getLabel('smart_lock'));
      // Smart Lock: Show brand and model
      const brandName = device.brand ? device.brand.charAt(0).toUpperCase() + device.brand.slice(1) : getLabel('smart_lock');
      const modelName = device.model || '';
      label = modelName ? `${brandName} ${modelName}` : brandName;
    }
    else if (device.category === 'central_control') {
      // Central Control: Use device_name field which contains the full name
      label = device.device_name || getLabel('central_control');
    }
    else if (device.category === 'camera' || device.category === 'wifi_camera') label = `${getLabel(device.category)} ${device.camera_resolution?.toUpperCase()} ${device.camera_type}`;
    else if (device.category === 'mesh_wifi') label = `${getLabel('mesh_wifi')} (${device.mesh_model})`;
    else if (device.category === 'network_switch') label = `${getLabel('network_switch')} (${device.port_count} ports)`;
    else if (device.category === 'nvr') label = `${getLabel('nvr')} (${device.hdd_capacity?.toUpperCase()})`;
    else if (device.category === 'hdd') label = `${getLabel('hdd')} (${device.hdd_capacity?.toUpperCase()})`;
    else if (device.category === 'memory_card') label = `${getLabel('memory_card')} (${device.memory_card_capacity?.toUpperCase()})`;
    else if (device.category === 'cat6_cable') label = `${getLabel('cat6_cable')} (${device.cable_length || device.quantity}m)`;
    else if (device.category === 'custom_device') label = device.custom_name || getLabel('custom_device');
    
    // the brand he picked is part of the device line, the same way the PDFs print it
    return withDeviceBrand(device, label);
  };

  // "1 Gang · Flat": the gang of a switch and the Type chosen from the price list
  const SWITCH_CATEGORIES = ['mini_switch', 'mini_shutter_switch', 'touch_switch', 'touch_shutter_switch'];
  const getDeviceDetails = (device: Device): string => {
    const parts: string[] = [];
    if (device.gang && (SWITCH_CATEGORIES.includes(device.category) || device.category === 'custom_device')) parts.push(`${device.gang} Gang`);
    if (device.intercom_type && device.category !== 'intercom') parts.push(typeLabel(device.intercom_type));
    return parts.join(' · ');
  };

  // Helper function to get effective quantity (handles cables specially)
  const getEffectiveQuantity = (device: Device): number => {
    return device.category === 'cat6_cable' && device.cable_length 
      ? device.cable_length 
      : device.quantity;
  };

  // Helper function to calculate device total
  const getDeviceTotal = (device: Device): number => {
    return device.unit_price * getEffectiveQuantity(device);
  };

  const calculateDevicesSubtotal = () => {
    return devices.reduce((sum, device) => {
      return sum + getDeviceTotal(device);
    }, 0);
  };

  // Room share of the service fee, by installation weight (ICU units x quantity) - the same split the
  // PDF and the pricing breakdown use. A device with no ICU rule carries zero weight, so a room made only
  // of those devices gets no service fee until the rule is added.
  const weightOf = makeWeightOf(devices, weightData);
  const installUnitsOf = (list: Device[]) => list.reduce((sum, d) => sum + weightOf(d), 0);
  const installUnitsTotal = installUnitsOf(devices);
  const totalServiceFee = commissioningFee + visitFee + installationFee;
  // Devices that need installation and end up with none: no ICU rule, a row switched off, or a rule that
  // prices at EGP 0. Each one is listed with what to change in the ICU table.
  const noInstallDevices = weightLoaded ? devices.filter((d) => lineInstallationProblem(d, weightData) !== null) : [];

  const getRoomServiceFee = (roomDevices: Device[]) => {
    if (!weightLoaded || installUnitsTotal <= 0) return 0;
    const ratio = installUnitsOf(roomDevices) / installUnitsTotal;
    return totalServiceFee * ratio;
  };

  const getDeviceTypeSummary = (): DeviceTypeSummary[] => {
    const summaryMap = new Map<string, DeviceTypeSummary>();

    devices.forEach(device => {
      const label = getDeviceLabel(device);
      const details = getDeviceDetails(device);
      const installationOnly = isInstallationOnly(device);
      const key = `${device.category}_${label}_${details}_${installationOnly ? 'installation_only' : ''}`;
      const effectiveQty = getEffectiveQuantity(device);
      const deviceTotal = getDeviceTotal(device);
      // An installation-only line has no equipment total, so its row carries the installation it stands for.
      const installationAmount = installationOnly ? lineInstallationAmount(device, weightData) : 0;
      const installationSource = installationOnly ? lineInstallationSourceText(device, weightData) : '';
      const installationProblem = installationOnly && installationAmount <= 0
        ? lineInstallationProblem(device, weightData)
        : null;
      
      if (summaryMap.has(key)) {
        const existing = summaryMap.get(key)!;
        existing.count += effectiveQty;
        existing.total += deviceTotal;
        existing.installationAmount = (existing.installationAmount || 0) + installationAmount;
      } else {
        summaryMap.set(key, {
          category: device.category,
          label,
          details,
          count: effectiveQty,
          total: deviceTotal,
          installationOnly,
          installationAmount,
          installationSource,
          installationProblemShort: installationProblem?.short,
          installationProblemFix: installationProblem?.fix
        });
      }
    });

    return Array.from(summaryMap.values()).sort((a, b) => (a.label + a.details).localeCompare(b.label + b.details));
  };

  const getCategorizedSummary = (): CategoryGroup[] => {
    const deviceSummary = getDeviceTypeSummary();
    
    // Define category mappings - COMPREHENSIVE: All device types included
    const lightingCategories = [
      'mini_switch', 'touch_switch', 'motion_sensor', 'presence_sensor'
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

    // Filter devices - ensure all devices are categorized
    const lightingDevices = deviceSummary.filter(d => lightingCategories.includes(d.category));
    const shadingDevices = deviceSummary.filter(d => shadingCategories.includes(d.category));
    const securityAccessDevices = deviceSummary.filter(d => securityAccessCategories.includes(d.category));
    const networkingDevices = deviceSummary.filter(d => networkingCategories.includes(d.category));
    const controlDevices = deviceSummary.filter(d => controlCategories.includes(d.category));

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

    return groups;
  };

  const money = (n: number) => n.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /**
   * Price this quotation's installation from today's ICU rules and ask before replacing the stored fee.
   * Nothing is written here: the page holds the figure and the save writes it.
   */
  const handleRecalculate = async () => {
    if (devices.length === 0) {
      toast({ title: 'Nothing to price', description: 'This quotation has no items on it yet.', variant: 'destructive' });
      return;
    }
    setIsRecalculating(true);
    try {
      const computed = await fetchAndComputeICUTotal(devices);
      const to = Number(computed.finalTotal) || 0;
      const from = Number(installationFee) || 0;
      if (Math.abs(to - from) < 0.01) {
        toast({
          title: 'Already at the rules figure',
          description: `The ICU rules price this installation at EGP ${money(to)}, the same as the fee on the quotation. Nothing changed.`,
        });
        return;
      }
      setRecalcTarget({ from, to });
    } catch (error) {
      console.error('Could not recalculate the installation:', error);
      toast({
        title: 'The ICU rules did not load',
        description: 'Nothing was changed and the fee on the quotation is untouched. Check the ICU table, then try again.',
        variant: 'destructive',
      });
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleExportPDF = async () => {
    if (devices.length === 0) {
      toast({
        title: 'No devices',
        description: 'Please add devices before exporting',
        variant: 'destructive'
      });
      return;
    }

    setIsExporting(true);
    try {
      await exportToPDF({
        devices,
        rooms,
        clientInfo: clientInfo || undefined,
        commissioningFee,
        visitFee,
        installationFee,
        vatPercentage,
        discountType,
        discountValue,
        totalPaid: editingQuotation?.total_paid || 0,
        remainingBalance: editingQuotation?.remaining_balance || 0,
        approvalDate: editingQuotation?.approval_date,
        installationDate: editingQuotation?.installation_date,
        warrantyStartDate: editingQuotation?.warranty_start_date,
        warrantyEndDate: editingQuotation?.warranty_end_date,
        payments: [],
        isInvoice: editingQuotation ? isConvertedInvoice(editingQuotation) : false,
        invoiceNumber: editingQuotation?.invoice_number ?? null,
        categoryLabels
      });
      toast({
        title: 'Success',
        description: 'PDF exported successfully'
      });
    } catch (error) {
      console.error('Error exporting PDF:', error);
      toast({
        title: 'Export failed',
        description: 'Failed to export PDF',
        variant: 'destructive'
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportBriefPDF = async () => {
    if (devices.length === 0) {
      toast({ title: 'No devices', description: 'Please add devices before exporting', variant: 'destructive' });
      return;
    }
    setIsBriefExporting(true);
    try {
      await exportBriefToPDF({
        devices,
        rooms,
        clientInfo: clientInfo || undefined,
        commissioningFee,
        installationFee,
        categoryLabels,
        currentVersion: editingQuotation?.current_version ?? 1,
      });
      toast({ title: 'Success', description: 'Brief quotation PDF exported successfully' });
    } catch (error) {
      console.error('Error exporting brief PDF:', error);
      toast({ title: 'Export failed', description: 'Failed to export brief PDF', variant: 'destructive' });
    } finally {
      setIsBriefExporting(false);
    }
  };

  const handleExportExcel = async () => {
    if (devices.length === 0) {
      toast({
        title: 'No devices',
        description: 'Please add devices before exporting',
        variant: 'destructive'
      });
      return;
    }

    try {
      await exportDevicesToExcel({
        devices,
        rooms,
        clientInfo: clientInfo || undefined,
        commissioningFee,
        visitFee,
        installationFee,
        vatPercentage,
        discountType,
        discountValue,
        categoryLabels
      });
      toast({
        title: 'Success',
        description: 'Excel file exported successfully'
      });
    } catch (error) {
      console.error('Error exporting Excel:', error);
      toast({
        title: 'Export failed',
        description: 'Failed to export Excel file',
        variant: 'destructive'
      });
    }
  };

  const devicesSubtotal = calculateDevicesSubtotal();
  const vatAmount = devicesSubtotal * (vatPercentage / 100);
  const devicesTotalWithVAT = devicesSubtotal + vatAmount;
  const servicesTotal = commissioningFee + visitFee + installationFee;
  const subtotalBeforeDiscount = devicesTotalWithVAT + servicesTotal;
  
  // Calculate discount amount
  let discountAmount = 0;
  if (discountType && discountValue > 0) {
    if (discountType === 'percentage') {
      discountAmount = subtotalBeforeDiscount * (discountValue / 100);
    } else {
      discountAmount = discountValue;
    }
  }
  
  const grandTotal = subtotalBeforeDiscount - discountAmount;
  const categorizedSummary = getCategorizedSummary();

  if (devices.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Quotation Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">No devices added yet. Add devices to see the quotation summary.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quotation Summary</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Client Information Section */}
        {clientInfo && (
          <div className="rounded-md border p-4 bg-muted/50">
            <h3 className="font-semibold mb-3">Client Information</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-muted-foreground">Client Name:</span>
                <p className="font-medium">{clientInfo.client_name}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Project Code:</span>
                <p className="font-medium">{clientInfo.project_code}</p>
              </div>
              {clientInfo.address && (
                <div>
                  <span className="text-muted-foreground">Address:</span>
                  <p className="font-medium">{clientInfo.address}</p>
                </div>
              )}
              {clientInfo.phone_number && (
                <div>
                  <span className="text-muted-foreground">Phone:</span>
                  <p className="font-medium">{clientInfo.phone_number}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {weightLoaded && noInstallDevices.length > 0 && (
          <div className="rounded-md border border-amber-400 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-800 dark:text-amber-300 space-y-1">
            <p className="font-medium">
              {installUnitsTotal > 0
                ? (noInstallDevices.length === 1
                  ? '1 item carries no installation, so it gets no share of the service fee.'
                  : `${noInstallDevices.length} items carry no installation, so they get no share of the service fee.`)
                : 'No item on this quotation has a priced ICU rule yet, so the installation and commissioning fee is not split across rooms.'}
            </p>
            <p>
              The {totalServiceFee > 0 ? `EGP ${totalServiceFee.toFixed(2)} service fee` : 'service fee'} stays in the summary below
              and is only divided between items that have ICU units.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              {noInstallDevices.map((d, i) => (
                <li key={`${d.id}-${i}`}>
                  <span className="font-medium">{getDeviceLabel(d)}</span>
                  {' — '}qty {getEffectiveQuantity(d)},{' '}
                  {isInstallationOnly(d) ? 'installation only, no equipment price' : `EGP ${d.unit_price.toFixed(2)}`}
                  {lineInstallationProblem(d, weightData) && (
                    <span className="block leading-snug">{lineInstallationProblem(d, weightData)?.fix}</span>
                  )}
                </li>
              ))}
            </ul>
            <p>Fix these in the ICU table (Installation &amp; Commissioning Database) to include them in the split.</p>
          </div>
        )}

        {/* The discount is set here, on this quotation, and saved with it. It is never shared
            with another quotation. */}
        <div className="flex flex-wrap items-end gap-3 mb-3">
          <div className="grid gap-1">
            <Label htmlFor="quotation-discount-type" className="text-xs font-medium text-muted-foreground">
              Discount on this quotation
            </Label>
            <Select
              value={discountType ?? 'none'}
              onValueChange={(value) => {
                if (value === 'none') {
                  onDiscountChange(null, 0);
                } else {
                  onDiscountChange(value as 'percentage' | 'fixed', discountValue);
                }
              }}
            >
              <SelectTrigger id="quotation-discount-type" className="h-8 w-[13rem] text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No discount</SelectItem>
                <SelectItem value="percentage">Percentage (%)</SelectItem>
                <SelectItem value="fixed">Fixed amount (EGP)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {discountType && (
            <div className="grid gap-1">
              <Label htmlFor="quotation-discount-value" className="text-xs font-medium text-muted-foreground">
                {discountType === 'percentage' ? 'Percent' : 'Amount (EGP)'}
              </Label>
              <Input
                id="quotation-discount-value"
                type="number"
                min="0"
                max={discountType === 'percentage' ? '100' : undefined}
                step={discountType === 'percentage' ? '0.5' : '50'}
                className="h-8 w-[9rem] text-sm tabular-nums"
                value={discountValue || ''}
                placeholder="0"
                onChange={e => onDiscountChange(discountType, Number.parseFloat(e.target.value) || 0)}
              />
            </div>
          )}

          {discountType && discountValue > 0 && (
            <p className="text-xs text-muted-foreground pb-2">
              Takes {discountAmount.toFixed(2)} off this quotation's subtotal of {subtotalBeforeDiscount.toFixed(2)}.
            </p>
          )}
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[200px]">Room / Device</TableHead>
                <TableHead className="text-center w-[80px]">Qty</TableHead>
                <TableHead className="text-right w-[120px]">Unit Price</TableHead>
                <TableHead className="text-right w-[120px]">Subtotal</TableHead>
                <TableHead className="text-center w-[80px]">VAT</TableHead>
                <TableHead className="text-right w-[120px]">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupDevicesByRoom(devices, rooms).map(group => {
                const roomDevices = group.devices;

                const roomDevicesSubtotal = roomDevices.reduce((sum, d) => {
                  return sum + getDeviceTotal(d);
                }, 0);

                const roomDevicesVAT = roomDevices.reduce((sum, d) => {
                  const subtotal = getDeviceTotal(d);
                  return sum + (subtotal * (vatPercentage / 100));
                }, 0);

                const roomDevicesTotal = roomDevicesSubtotal + roomDevicesVAT;
                const roomServiceFee = getRoomServiceFee(roomDevices);
                const roomGrandTotal = roomDevicesTotal + roomServiceFee;

                return (
                  <>
                    <TableRow key={`${group.id ?? 'unassigned'}-header`} className="bg-muted/50">
                      <TableCell colSpan={6} className="font-semibold text-primary">
                        {group.name.toUpperCase()}
                      </TableCell>
                    </TableRow>
                    {roomDevices.map(device => {
                      const subtotal = getDeviceTotal(device);
                      const deviceVAT = subtotal * (vatPercentage / 100);
                      const deviceTotal = subtotal + deviceVAT;
                      const displayQty = device.category === 'cat6_cable' && device.cable_length 
                        ? `${device.cable_length}m` 
                        : device.quantity.toString();
                      const installationOnly = isInstallationOnly(device);

                      return (
                        <TableRow key={device.id}>
                          <TableCell>
                            {getDeviceLabel(device)}
                            {getDeviceDetails(device) && (
                              <span className="block text-xs text-muted-foreground">{getDeviceDetails(device)}</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">{displayQty}</TableCell>
                          <TableCell className="text-right">
                            {installationOnly
                              ? <span className="text-xs italic text-muted-foreground">No equipment price</span>
                              : `EGP ${device.unit_price.toFixed(2)}`}
                          </TableCell>
                          <TableCell className="text-right">{installationOnly ? '—' : `EGP ${subtotal.toFixed(2)}`}</TableCell>
                          <TableCell className="text-center">{installationOnly ? '—' : `${vatPercentage}%`}</TableCell>
                          <TableCell className="text-right font-medium">
                            {installationOnly
                              ? (() => {
                                  if (!weightLoaded) return <span className="text-xs italic text-muted-foreground">…</span>;
                                  const amount = lineInstallationAmount(device, weightData);
                                  if (amount <= 0) {
                                    const problem = lineInstallationProblem(device, weightData);
                                    return (
                                      <span className="text-xs font-medium text-amber-600 dark:text-amber-400" title={problem?.fix}>
                                        {problem?.short ?? 'No ICU rule'}
                                      </span>
                                    );
                                  }
                                  return (
                                    <div>
                                      <div>EGP {amount.toFixed(2)}</div>
                                      <div className="text-[11px] font-normal italic text-muted-foreground">
                                        Installation, {lineInstallationSourceText(device, weightData)}
                                      </div>
                                    </div>
                                  );
                                })()
                              : `EGP ${deviceTotal.toFixed(2)}`}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    <TableRow className="bg-muted/30">
                      <TableCell colSpan={5} className="text-right text-sm text-muted-foreground">
                        Subtotal
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        EGP {roomDevicesTotal.toFixed(2)}
                      </TableCell>
                    </TableRow>
                    {roomServiceFee > 0 && (
                      <TableRow className="bg-muted/30">
                        <TableCell colSpan={5} className="text-right text-sm italic text-muted-foreground">
                          Service Fee (by installation units)
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          EGP {roomServiceFee.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow className="bg-muted/50 font-semibold">
                      <TableCell colSpan={5} className="text-right">
                        {group.name.toUpperCase()} Total
                      </TableCell>
                      <TableCell className="text-right font-bold">
                        EGP {roomGrandTotal.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  </>
                );
              })}
              {/* Summary rows */}
              <TableRow className="border-t-2 bg-muted/20">
                <TableCell colSpan={5} className="text-right font-medium text-muted-foreground">
                  Equipment Subtotal
                </TableCell>
                <TableCell className="text-right font-medium">
                  EGP {devicesSubtotal.toFixed(2)}
                </TableCell>
              </TableRow>

              {vatPercentage > 0 && (
                <TableRow className="bg-muted/20">
                  <TableCell colSpan={5} className="text-right font-medium text-muted-foreground">
                    VAT ({vatPercentage}%)
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    EGP {vatAmount.toFixed(2)}
                  </TableCell>
                </TableRow>
              )}

              {/* ── Installation & Commissioning Fee (ICU) row ── */}
              <TableRow className="bg-primary/5 font-medium">
                <TableCell colSpan={5} className="text-right text-primary font-semibold">
                  Installation and Commissioning Fee (ICU)
                </TableCell>
                <TableCell className="text-right font-bold text-primary">
                  {feeIsKnown ? `EGP ${installationFee.toFixed(2)}` : 'rules did not load'}
                </TableCell>
              </TableRow>

              {commissioningFee > 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-right font-medium text-muted-foreground">
                    Additional Commissioning Fee
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    EGP {commissioningFee.toFixed(2)}
                  </TableCell>
                </TableRow>
              )}

              {visitFee > 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-right font-medium text-muted-foreground">
                    Visit Fee
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    EGP {visitFee.toFixed(2)}
                  </TableCell>
                </TableRow>
              )}

              {discountType && discountValue > 0 && (
                <TableRow className="bg-accent/20">
                  <TableCell colSpan={5} className="text-right font-semibold text-lg">
                    Subtotal Before Discount
                  </TableCell>
                  <TableCell className="text-right font-semibold text-lg">
                    EGP {subtotalBeforeDiscount.toFixed(2)}
                  </TableCell>
                </TableRow>
              )}
              {discountType && discountValue > 0 && (
                <TableRow className="bg-accent/30">
                  <TableCell colSpan={5} className="text-right font-semibold text-lg text-destructive">
                    Discount ({discountType === 'percentage' ? `${discountValue}%` : `EGP ${discountValue.toFixed(2)}`})
                  </TableCell>
                  <TableCell className="text-right font-semibold text-lg text-destructive">
                    - EGP {discountAmount.toFixed(2)}
                  </TableCell>
                </TableRow>
              )}
              <TableRow className="bg-primary/10">
                <TableCell colSpan={5} className="text-right font-bold text-lg">
                  GRAND TOTAL
                </TableCell>
                <TableCell className="text-right font-bold text-lg text-primary">
                  EGP {grandTotal.toFixed(2)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        {/* ── The fee above is the one this quotation keeps ── */}
        <div className="mt-2 flex flex-wrap items-center gap-3 print:hidden">
          <Button
            size="sm"
            variant="outline"
            onClick={handleRecalculate}
            disabled={isRecalculating || devices.length === 0}
          >
            {isRecalculating ? 'Calculating…' : 'Recalculate from ICU rules'}
          </Button>
          <p className="text-xs text-muted-foreground">
            {installationFeeOverride != null
              ? 'The fee above is the figure set on this quotation. Recalculate replaces it with the ICU rules figure.'
              : 'The fee above is what this quotation keeps. Recalculate replaces it with the ICU rules figure.'}
          </p>
        </div>

        <Separator className="my-6" />

        {/* ── ICU Installation & Commissioning Calculator ────────────── */}
        <ICUCalculatorPanel
          devices={devices}
          onTotalChange={handleIcuTotalChange}
          initialManualAmount={installationFeeOverride ?? (Number(editingQuotation?.installation_price) || 0)}
          keepStoredFee={installationFeeOverride != null}
          onManualOverride={onInstallationOverride}
          onRulesError={setIcuRulesFailed}
        />

        <Separator className="my-6" />

        <div className="space-y-4">
          <h3 className="font-semibold text-lg">Device Type Summary (Reference)</h3>
          {categorizedSummary.map((group, groupIndex) => (
            <div key={groupIndex} className="space-y-2">
              <h4 className="font-semibold text-md text-primary bg-muted px-3 py-2 rounded">
                {group.name}
              </h4>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Device Type</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.devices.map((item, index) => (
                    <TableRow key={index}>
                      <TableCell>
                        {item.label}
                        {item.details && <span className="block text-xs text-muted-foreground">{item.details}</span>}
                      </TableCell>
                      <TableCell className="text-right">{item.count}</TableCell>
                      <TableCell className="text-right">
                        {item.installationOnly
                          ? (item.installationAmount && item.installationAmount > 0
                            ? (
                              <div>
                                <div>EGP {item.installationAmount.toFixed(2)}</div>
                                <div className="text-[11px] font-normal italic text-muted-foreground">
                                  Installation, {item.installationSource}
                                </div>
                              </div>
                            )
                            : (
                              <span
                                className="text-xs italic text-muted-foreground"
                                title={item.installationProblemFix}
                              >
                                Installation only · {item.installationProblemShort ?? 'no ICU rule'}
                              </span>
                            ))
                          : `EGP ${item.total.toFixed(2)}`}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="font-semibold bg-muted">
                    <TableCell>{group.name} Subtotal</TableCell>
                    <TableCell className="text-right">{group.devices.reduce((sum, d) => sum + d.count, 0)}</TableCell>
                    <TableCell className="text-right">EGP {group.subtotal.toFixed(2)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          ))}
        </div>

        <Separator className="my-6" />

        <div className="flex flex-col sm:flex-row gap-3">
          <Button onClick={handleExportPDF} disabled={isExporting} className="flex-1">
            <FileDown className="mr-2 h-4 w-4" />
            Export PDF
          </Button>
          <Button onClick={handleExportBriefPDF} disabled={isBriefExporting} variant="outline" className="flex-1">
            <FileDown className="mr-2 h-4 w-4" />
            {isBriefExporting ? 'Exporting…' : 'Export Brief Quotation'}
          </Button>
          <Button onClick={handleExportExcel} variant="outline" className="flex-1">
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            Export Excel
          </Button>
        </div>
      </CardContent>

      {/* Replacing a stored installation fee is his decision, so it is confirmed before it happens. */}
      <AlertDialog open={recalcTarget !== null} onOpenChange={(open) => !open && setRecalcTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the installation fee?</AlertDialogTitle>
            <AlertDialogDescription>
              {recalcTarget && (
                <>
                  This quotation keeps <strong>EGP {money(recalcTarget.from)}</strong> as its installation and
                  commissioning fee. The ICU rules price it at{' '}
                  <strong>EGP {money(recalcTarget.to)}</strong> today.
                  <br />
                  Replacing it changes the quotation total, and the new figure is saved when you save the
                  quotation.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the current fee</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!recalcTarget) return;
                onInstallationOverride?.(recalcTarget.to);
                toast({
                  title: 'Installation fee replaced',
                  description: `EGP ${money(recalcTarget.from)} to EGP ${money(recalcTarget.to)}. Save the quotation to keep it.`,
                });
                setRecalcTarget(null);
              }}
            >
              {recalcTarget ? `Use EGP ${money(recalcTarget.to)}` : 'Use the rules figure'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
