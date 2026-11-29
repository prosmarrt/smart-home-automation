import * as XLSX from 'xlsx';
import type { Device, DeviceCategory, DevicePrice, Protocol, Room, SwitchGang, IntercomType, CameraResolution, NVRChannels, HDDCapacity, NetworkSwitchType } from '@/types/types';
import { findPrice, priceWithFallback } from '@/utils/priceResolver';

/**
 * Reader for the PROSMART_SURVEY v1 file exported by prosmart-field, and the conversion of that survey into a normal
 * quotation (rooms + categorised devices priced from the price list).
 * Sheet INFO  : key | value   (format, version, order_no, customer, location, date, notes, smart_style, zigbee_hubs, panels_count)
 * Sheet ITEMS : section | floor | room | item_ar | item_en | qty | unit | catalog_id
 */
export interface SurveyInfo {
  order_no: string;
  customer: string;
  location: string;
  date: string;
  notes: string;
  smart_style: 'wifi' | 'zigbee' | 'panel';
  zigbee_hubs: number;
  panels_count: number;
}
export interface SurveyRow {
  section: 'smart_home' | 'cctv' | 'network';
  floor: string;
  room: string;
  item_ar: string;
  item_en: string;
  qty: number;
  unit: 'pcs' | 'm';
}
export interface ParsedSurvey { info: SurveyInfo; rows: SurveyRow[] }

const str = (v: unknown) => (v == null ? '' : String(v).trim());

export async function parseSurveyFile(file: File): Promise<ParsedSurvey> {
  const wb = XLSX.read(await file.arrayBuffer());
  const infoWs = wb.Sheets['INFO'];
  const itemsWs = wb.Sheets['ITEMS'];
  if (!infoWs || !itemsWs) throw new Error('الملف مش بصيغة معاينة PROSMART (مفيش شيت INFO / ITEMS). استخدم زر "ملف للمقايسة" من تطبيق prosmart-field.');

  const kv: Record<string, string> = {};
  XLSX.utils.sheet_to_json<Record<string, unknown>>(infoWs, { defval: '' }).forEach((r) => { kv[str(r.key)] = str(r.value); });
  if (kv.format !== 'PROSMART_SURVEY') throw new Error('الملف مش بصيغة PROSMART_SURVEY.');
  if (Number(kv.version) > 1) throw new Error('نسخة الملف أحدث من اللي النظام بيدعمه — حدّث smart-home-automation.');

  const style = kv.smart_style === 'zigbee' || kv.smart_style === 'panel' ? kv.smart_style : 'wifi';
  const info: SurveyInfo = {
    order_no: kv.order_no ?? '',
    customer: kv.customer ?? '',
    location: kv.location ?? '',
    date: kv.date ?? '',
    notes: kv.notes ?? '',
    smart_style: style,
    zigbee_hubs: Number(kv.zigbee_hubs) || 0,
    panels_count: Number(kv.panels_count) || 0,
  };

  const rows: SurveyRow[] = XLSX.utils
    .sheet_to_json<Record<string, unknown>>(itemsWs, { defval: '' })
    .map((r) => ({
      section: (['smart_home', 'cctv', 'network'].includes(str(r.section)) ? str(r.section) : 'smart_home') as SurveyRow['section'],
      floor: str(r.floor),
      room: str(r.room),
      item_ar: str(r.item_ar),
      item_en: str(r.item_en),
      qty: Number(r.qty) || 0,
      unit: (str(r.unit) === 'm' ? 'm' : 'pcs') as 'pcs' | 'm',
    }))
    .filter((r) => r.item_ar && r.qty > 0);
  return { info, rows };
}

// ───────────────────────── item name → device ─────────────────────────

export interface DeviceSpec {
  category: DeviceCategory;
  protocol: Protocol | null;
  gang?: SwitchGang;
  intercom_type?: IntercomType;
  camera_resolution?: CameraResolution;
  nvr_channels?: NVRChannels;
  hdd_capacity?: HDDCapacity;
  port_count?: number;
  switch_type?: NetworkSwitchType;
  mesh_model?: string;
  cable_length?: number;
  custom_name?: string; // set when there is no matching category → added as a custom device
  customVariant?: string; // custom device whose price is in the price list (category custom_device + this variant)
  strictProtocol?: boolean; // switches: never borrow a price from another protocol
  assumed?: string; // the mapping is a judgement call the user should check
}

const STYLE_PROTOCOL: Record<SurveyInfo['smart_style'], Protocol> = { wifi: 'wifi', zigbee: 'zigbee', panel: 'knx' };
const DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Lower-case, strip Arabic diacritics, unify alef / yaa / taa-marbuta, Arabic digits → latin. */
export const norm = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String(DIGITS.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

type Ctx = { info: SurveyInfo; protocol: Protocol };
type Rule = [RegExp, (m: RegExpMatchArray, c: Ctx) => DeviceSpec | null];

const one = (category: DeviceCategory) => (_m: RegExpMatchArray, c: Ctx): DeviceSpec => ({ category, protocol: c.protocol });
const GANGS = ['1', '2', '3', '4', '5', '6', '7', '8'];
const PORTS = [4, 8, 16, 24];

// Patterns are written against norm()-ed text (Arabic + English name together), most specific first.
const RULES: Rule[] = [
  // custom products that have a price row (custom_device + variant) in the price list
  [/ديمر|dimmer/, () => ({ category: 'custom_device', protocol: null, customVariant: 'smart_dimmer' })],
  [/قفل (?:باب )?كهربائي|electric door strike|door strike/, () => ({ category: 'custom_device', protocol: null, customVariant: 'electric_door_strike' })],
  [/محول 5|5 ?v(?:olt)? adapt/, () => ({ category: 'custom_device', protocol: null, customVariant: '5_volt_adaptor' })],
  // switches
  [/تاتش سويتش\s*(\d)|touch switch\s*(\d)/, (m, c) => { const g = m[1] ?? m[2]; return GANGS.includes(g) ? { category: 'touch_switch', protocol: c.protocol, gang: g as SwitchGang, strictProtocol: true } : null; }],
  [/ميني سويتش\s*(\d)|mini switch\s*(\d)/, (m, c) => { const g = m[1] ?? m[2]; return GANGS.includes(g) ? { category: 'mini_switch', protocol: c.protocol, gang: g as SwitchGang, strictProtocol: true } : null; }],
  [/ريليه|مديول تحكم|relay module/, (_m, c) => ({ category: 'mini_switch', protocol: c.protocol, gang: '1', strictProtocol: true, assumed: 'ريليه / مديول تحكم اتحسب ميني سويتش 1 خط' })],
  [/سمارت شاتر|shutter switch/, (_m, c) => ({ category: 'smart_shutter_switch', protocol: c.protocol, gang: '2', strictProtocol: true, assumed: 'سمارت شاتر اتحسب 2 جانج (شتر/ستارة واحدة)' })],
  [/موتور ستاره|curtain motor/, one('curtain_motor')],
  [/موتور رول|roller shutter motor/, one('roller_blind_motor')],
  // sensors
  [/حساس تواجد|presence sensor/, one('presence_sensor')],
  [/حساس حركه|motion sensor/, one('motion_sensor')],
  [/حساس غاز|gas sensor/, one('gas_sensor')],
  [/حساس مياه|water leak/, one('water_leak_sensor')],
  [/حساس دخان|smoke sensor/, one('smoke_sensor')],
  // locks, plugs, remotes, valves, hubs
  [/سمارت لوك|smart lock/, one('smart_lock')],
  [/جرس فيديو|video doorbell/, () => ({ category: 'intercom', protocol: 'wired', intercom_type: 'doorbell' })],
  [/بقياس الطاقه|energy-monitoring/, () => null],
  [/سمارت بلج|smart plug/, one('smart_plug')],
  [/ريموت ir|ir remote/, one('ir_remote')],
  [/محبس مياه|water valve/, one('water_valve')],
  [/محبس غاز|gas valve/, one('gas_valve')],
  [/جيت واي|هب زيجبي|zigbee gateway/, () => ({ category: 'zigbee_hub', protocol: 'zigbee' })],
  [/شاشه تحكم مركزيه|central control/, one('central_control')],
  [/سمارت سبيكر|smart speaker|alexa/, one('voice_assistant')],
  // CCTV
  [/nvr\s*(\d+)/, (m) => (['4', '8', '16'].includes(m[1]) ? { category: 'nvr', protocol: 'wired', nvr_channels: `${m[1]}ch` as NVRChannels } : null)],
  [/كاميرا واي فاي|wi-?fi camera/, () => ({ category: 'wifi_camera', protocol: 'wifi' })],
  [/كاميرا\s*(\d)\s*mp|camera\s*(\d)\s*mp/, (m) => { const r = m[1] ?? m[2]; return ['2', '3', '4', '6'].includes(r) ? { category: 'camera', protocol: 'wired', camera_resolution: `${r}mp` as CameraResolution } : null; }],
  [/هارد\s*(\d+)\s*tb|hdd\s*(\d+)\s*tb/, (m) => { const t = m[1] ?? m[2]; return ['1', '2', '4'].includes(t) ? { category: 'hdd', protocol: null, hdd_capacity: `${t}tb` as HDDCapacity } : null; }],
  // network
  [/سويتش poe\s*(\d+)|poe switch\s*(\d+)/, (m) => { const n = Number(m[1] ?? m[2]); return PORTS.includes(n) ? { category: 'network_switch', protocol: 'lan', port_count: n, switch_type: 'poe' } : null; }],
  [/سويتش\s*(\d+)\s*بورت|switch\s*(\d+)-?\s*port/, (m) => { const n = Number(m[1] ?? m[2]); return PORTS.includes(n) ? { category: 'network_switch', protocol: 'lan', port_count: n, switch_type: 'standard' } : null; }],
  [/اكسس بوينت خارجي|access point \(outdoor/, () => null],
  [/اكسس بوينت|access point/, () => ({ category: 'access_point', protocol: 'lan' })],
  [/ميش نود|mesh node/, () => ({ category: 'mesh_wifi', protocol: 'lan', mesh_model: 'Mesh Node' })],
  [/مقوي اشاره|range extender/, () => ({ category: 'repeater', protocol: null })],
  [/كابل cat6 خارجي|cat6 outdoor/, () => null],
  [/كابل cat6|cat6 cable/, () => ({ category: 'cat6_cable', protocol: null })],
];

export function mapRow(r: SurveyRow, info: SurveyInfo): DeviceSpec {
  const ctx: Ctx = { info, protocol: STYLE_PROTOCOL[info.smart_style] };
  const text = `${norm(r.item_ar)} | ${norm(r.item_en)}`;
  for (const [re, make] of RULES) {
    const m = text.match(re);
    if (!m) continue;
    const spec = make(m, ctx);
    if (spec) return spec.customVariant ? { ...spec, custom_name: r.item_ar } : spec;
    break; // matched a known item that has no category → custom
  }
  return { category: 'custom_device', protocol: null, custom_name: r.item_en && r.item_en !== r.item_ar ? `${r.item_ar} / ${r.item_en}` : r.item_ar };
}

/** Room key used to group rows: same floor + room name in the same section → one room. */
export const roomKey = (r: SurveyRow) => `${r.section}|${r.floor}|${r.room}`;
const SECTION_LABEL = { smart_home: 'Smart Home', cctv: 'CCTV', network: 'Network' } as const;
export function roomLabel(r: SurveyRow): string {
  const base = r.room || 'Room';
  const withFloor = r.floor ? `${base} (${r.floor})` : base;
  return r.section === 'smart_home' ? withFloor : `${withFloor} — ${SECTION_LABEL[r.section]}`;
}

// ───────────────────────── pricing ─────────────────────────

// Same multipliers the manual CCTV screen uses when the price list only has a base camera / NVR / switch price.
const CAM_MULT: Record<string, number> = { '2mp': 1, '3mp': 1.2, '4mp': 1.5, '6mp': 2 };
const NVR_MULT: Record<string, number> = { '4ch': 1, '8ch': 1.5, '16ch': 2 };
const HDD_DEFAULT: Record<string, number> = { '1tb': 120, '2tb': 200, '4tb': 350 }; // same built-in prices as the manual CCTV screen

export interface PricedSpec { price: number; how: 'list' | 'derived' | 'protocol-fallback' | 'builtin' | 'none' }

export function priceSpec(rows: DevicePrice[], s: DeviceSpec): PricedSpec {
  if (s.category === 'custom_device' && !s.customVariant) return { price: 0, how: 'none' };
  const done = (price: number, how: PricedSpec['how']): PricedSpec => (price > 0 ? { price, how } : { price: 0, how: 'none' });

  if (s.category === 'custom_device') {
    return done(findPrice(rows, { category: 'custom_device', intercom_type: s.customVariant }), 'list');
  }
  if (s.category === 'camera') {
    const exact = findPrice(rows, { category: 'camera', protocol: 'wired', camera_resolution: s.camera_resolution });
    if (exact > 0) return done(exact, 'list');
    const base = findPrice(rows, { category: 'camera', protocol: 'wired', empty: ['camera_resolution'] });
    return done(base * (CAM_MULT[s.camera_resolution ?? '2mp'] ?? 1), 'derived');
  }
  if (s.category === 'nvr') {
    const exact = findPrice(rows, { category: 'nvr', protocol: 'wired', nvr_channels: s.nvr_channels });
    if (exact > 0) return done(exact, 'list');
    const base = findPrice(rows, { category: 'nvr', protocol: 'wired', empty: ['nvr_channels'] });
    return done(base * (NVR_MULT[s.nvr_channels ?? '4ch'] ?? 1), 'derived');
  }
  if (s.category === 'hdd') {
    const exact = findPrice(rows, { category: 'hdd', hdd_capacity: s.hdd_capacity });
    if (exact > 0) return done(exact, 'list');
    return done(HDD_DEFAULT[s.hdd_capacity ?? ''] ?? 0, 'builtin');
  }
  if (s.category === 'network_switch') {
    const ports = String(s.port_count ?? '');
    const exact = findPrice(rows, { category: 'network_switch', protocol: 'lan', switch_ports: ports, switch_type: s.switch_type });
    if (exact > 0) return done(exact, 'list');
    const base = findPrice(rows, { category: 'network_switch', protocol: 'lan', empty: ['switch_ports'] });
    return done(base * ((s.port_count ?? 8) / 8), 'derived');
  }
  const r = priceWithFallback(
    rows,
    { category: s.category, protocol: s.protocol, gang: s.gang, intercom_type: s.intercom_type },
    !s.strictProtocol,
  );
  return done(r.price, r.note === 'protocol-fallback' ? 'protocol-fallback' : 'list');
}

// ───────────────────────── survey → quotation draft ─────────────────────────

export interface ImportReport {
  custom: string[];     // no matching category → added as a custom device (price 0)
  unpriced: string[];   // matched a category but the price list has no price
  derived: string[];    // price derived from a base price / built-in default
  fallback: string[];   // price taken from a different protocol
  assumed: string[];    // mapping judgement calls
  notes: string[];
}
export interface BuiltQuotation {
  rooms: Room[];
  devices: Device[];
  client: { client_name: string; address: string; phone_number: string; project_code: string };
  report: ImportReport;
}

const uuid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/** Builds the rooms + devices of a normal quotation from a survey. Nothing is written to the database here. */
export function buildQuotationFromSurvey(
  { info, rows }: ParsedSurvey,
  priceRows: DevicePrice[],
  current: { phone_number?: string; project_code?: string },
): BuiltQuotation {
  const now = new Date().toISOString();
  const report: ImportReport = { custom: [], unpriced: [], derived: [], fallback: [], assumed: [], notes: [] };
  const roomByKey = new Map<string, Room>();
  const devices: Device[] = [];

  const addDevice = (d: Partial<Device> & Pick<Device, 'category' | 'protocol' | 'quantity' | 'unit_price'>, room_id: string | null) =>
    devices.push({ id: uuid(), user_id: 'temp', room_id, vat_rate: 0, created_at: now, updated_at: now, ...d } as Device);

  for (const r of rows) {
    const k = roomKey(r);
    if (!roomByKey.has(k)) roomByKey.set(k, { id: uuid(), user_id: 'temp', name: roomLabel(r), created_at: now, updated_at: now });
    const room = roomByKey.get(k)!;

    const spec = mapRow(r, info);
    const { price, how } = priceSpec(priceRows, spec);
    if (spec.category === 'custom_device' && how === 'none') report.custom.push(r.item_ar);
    else if (how === 'none') report.unpriced.push(r.item_ar);
    else if (how === 'derived' || how === 'builtin') report.derived.push(r.item_ar);
    else if (how === 'protocol-fallback') report.fallback.push(r.item_ar);
    if (spec.assumed && !report.assumed.includes(spec.assumed)) report.assumed.push(spec.assumed);

    const isCable = spec.category === 'cat6_cable';
    addDevice(
      {
        category: spec.category,
        protocol: spec.protocol,
        // cables: quantity = meters (totals use quantity × price) and cable_length = meters (what the quotation shows)
        quantity: r.qty,
        unit_price: price,
        gang: spec.gang,
        intercom_type: spec.intercom_type,
        camera_resolution: spec.camera_resolution,
        nvr_channels: spec.nvr_channels,
        hdd_capacity: spec.hdd_capacity,
        port_count: spec.port_count,
        switch_type: spec.switch_type,
        mesh_model: spec.mesh_model,
        cable_length: isCable ? r.qty : undefined,
        custom_name: spec.custom_name,
      },
      room.id,
    );
  }

  // Zigbee setup: the hubs are decided once for the whole survey (not an item row), so add them here
  const hasHubRow = devices.some((d) => d.category === 'zigbee_hub');
  if (info.smart_style === 'zigbee' && info.zigbee_hubs > 0 && !hasHubRow) {
    const hub: DeviceSpec = { category: 'zigbee_hub', protocol: 'zigbee' };
    const { price, how } = priceSpec(priceRows, hub);
    if (how === 'none') report.unpriced.push('Zigbee hub');
    addDevice({ category: 'zigbee_hub', protocol: 'zigbee', quantity: info.zigbee_hubs, unit_price: price }, null);
    report.notes.push(`اتضاف ${info.zigbee_hubs} هب زيجبي من إعدادات المعاينة`);
  }
  if (info.smart_style === 'panel') {
    report.notes.push(`الستايل لوحة KNX${info.panels_count ? ` (${info.panels_count} لوحة)` : ''}: اللوحات نفسها ما اتضافتش، سعّرها يدوي.`);
  }

  const dedupe = (a: string[]) => [...new Set(a)];
  report.custom = dedupe(report.custom);
  report.unpriced = dedupe(report.unpriced);
  report.derived = dedupe(report.derived);
  report.fallback = dedupe(report.fallback);

  return {
    rooms: [...roomByKey.values()],
    devices,
    client: {
      client_name: info.customer,
      address: info.location || '',
      phone_number: current.phone_number || '',
      project_code: current.project_code || (info.order_no ? `SV-${info.order_no}` : `SV-${Date.now()}`),
    },
    report,
  };
}
