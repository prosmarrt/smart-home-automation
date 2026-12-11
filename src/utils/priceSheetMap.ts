/**
 * Maps one row of a pricing sheet to a device_prices record.
 *
 * The sheet's "Category" column holds product names as they appear in the app (touch_light_switch, hard_disk_drive,
 * bullet_camera_2mp ...), not the internal category keys. The 4th column ("Intercom Type") is used as a free
 * "variant" (flat / concave / wall_mount / ceiling_mount / screen / plug / wire / coin ...) and, for a few products, the
 * Protocol column carries something else (hard disk capacity, curtain rail shape).
 */
export interface PriceRecord {
  category: string;
  protocol?: string;
  gang?: string;
  intercom_type?: string; // generic variant
  camera_resolution?: string;
  camera_type?: string;
  nvr_channels?: string;
  hdd_capacity?: string;
  switch_ports?: string;
  switch_type?: string;
  brand?: string;
  model?: string;
  device_name?: string;
  section?: string; // quotation tab the product is listed in (new products only)
  isNew?: boolean; // not stored: the row created a brand-new product (custom_device template)
  unit_price: number;
  cost_price?: number;
}

export const slug = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const PROTOCOLS = ['zigbee', 'matter', 'wifi', 'wired', 'lan', 'knx'];

/** Brand written inside a product name ("Hikvision 2MP Camera", "Zigbee Hub Tuya"), used when the sheet has no Brand column. */
const NAME_BRANDS: Array<[RegExp, string]> = [
  [/(^|_)(hikvision|hilook)(_|$)/, 'Hikvision'],
  [/(^|_)dahua(_|$)/, 'Dahua'],
  [/(^|_)tapo(_|$)/, 'TP-Link Tapo'],
  [/(^|_)tp_?link(_|$)/, 'TP-Link'],
  [/(^|_)(ezviz|ezvis)(_|$)/, 'Ezviz'],
  [/(^|_)imou(_|$)/, 'Imou'],
  [/(^|_)(unv|uniview)(_|$)/, 'Uniview'],
  [/(^|_)reolink(_|$)/, 'Reolink'],
  [/(^|_)mercusys(_|$)/, 'Mercusys'],
  [/(^|_)tenda(_|$)/, 'Tenda'],
  [/(^|_)(xiaomi|mijia)(_|$)/, 'Xiaomi'],
  [/(^|_)aqara(_|$)/, 'Aqara'],
  [/(^|_)tuya(_|$)/, 'Tuya'],
  [/(^|_)sonoff(_|$)/, 'Sonoff'],
  [/(^|_)avatto(_|$)/, 'Avatto'],
  [/(^|_)moes(_|$)/, 'Moes'],
  [/(^|_)hazer(_|$)/, 'Hazer'],
];
/** Network brands a sheet may write inside an access point name ("Cisco AIR-CAP3702", "Ubiquiti UniFi"). */
const AP_NAME_BRANDS: Array<[RegExp, string]> = [
  [/(^|_)cisco(_|$)|(^|_)(air_?cap|aironet)/, 'Cisco'],
  [/(^|_)(d_link|dlink)(_|$)/, 'D-Link'],
  [/(^|_)(ubiquiti|unifi)(_|$)/, 'Ubiquiti'],
  [/(^|_)mikrotik(_|$)/, 'MikroTik'],
  [/(^|_)ruijie(_|$)/, 'Ruijie'],
  [/(^|_)aruba(_|$)/, 'Aruba'],
  [/(^|_)engenius(_|$)/, 'Engenius'],
];
const brandFromName = (n: string) => NAME_BRANDS.find(([re]) => re.test(n))?.[1];
const apBrandFromName = (n: string) => brandFromName(n) ?? AP_NAME_BRANDS.find(([re]) => re.test(n))?.[1];

/**
 * One brand, however the sheet spells it: "TP-Link", "TP Link", "tp-link", "tp_link" and "tplink" are the same brand.
 * The key is its letters and digits only, so a brand picked in the app matches its rows whatever the sheet wrote.
 */
export const brandKey = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The one spelling the app shows for a brand it knows. A brand it does not know keeps the sheet's own spelling. */
const BRAND_SPELLINGS: Array<[string, string]> = [
  ['tplink', 'TP-Link'],
  ['tplinktapo', 'TP-Link Tapo'],
  ['tapo', 'TP-Link Tapo'],
  ['tplinkkasa', 'TP-Link Kasa'],
  ['kasa', 'TP-Link Kasa'],
  ['tenda', 'Tenda'],
  ['cisco', 'Cisco'],
  ['dlink', 'D-Link'],
  ['mercusys', 'Mercusys'],
  ['ubiquiti', 'Ubiquiti'],
  ['unifi', 'Ubiquiti'],
  ['mikrotik', 'MikroTik'],
  ['ruijie', 'Ruijie'],
  ['hikvision', 'Hikvision'],
  ['hilook', 'Hikvision'],
  ['aruba', 'Aruba'],
  ['engenius', 'Engenius'],
  ['avatto', 'Avatto'],
  ['hazer', 'Hazer'],
  ['avera', 'Avera'],
  ['moes', 'Moes'],
  ['aqara', 'Aqara'],
  ['sonoff', 'Sonoff'],
  ['tuya', 'Tuya'],
  ['shelly', 'Shelly'],
  ['xiaomi', 'Xiaomi'],
  ['mijia', 'Xiaomi'],
  ['zemismart', 'Zemismart'],
  ['dooya', 'Dooya'],
  ['meross', 'Meross'],
  ['gosund', 'Gosund'],
  ['philipshue', 'Philips Hue'],
  ['legrand', 'Legrand'],
  ['schneiderelectric', 'Schneider Electric'],
  ['fibaro', 'Fibaro'],
  ['neocoolcam', 'Neo Coolcam'],
  ['ewelink', 'eWeLink'],
  ['dahua', 'Dahua'],
  ['ezviz', 'Ezviz'],
  ['imou', 'Imou'],
  ['unv', 'Uniview'],
  ['uniview', 'Uniview'],
  ['reolink', 'Reolink'],
  ['lezn', 'LEZN'],
  ['philips', 'PHILIPS'],
  ['emaksprime', 'EMAKS PRIME'],
];

/** "avatto" / "AVATTO" / "Avatto" -> "Avatto"; a brand the app does not know is kept as the sheet wrote it. */
export function canonicalBrand(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  return BRAND_SPELLINGS.find(([key]) => key === brandKey(text))?.[1] ?? text;
}

/** The brand a product name or model names ("tplink_deco_mesh_3pack", "Tenda AP i24"), in its one spelling. */
export function brandFromText(text: unknown): string {
  const n = slug(text);
  if (!n) return '';
  const found = brandFromName(n) ?? AP_NAME_BRANDS.find(([re]) => re.test(n))?.[1];
  if (found) return canonicalBrand(found);
  if (/(^|_)(deco|omada)(_|$)/.test(n)) return 'TP-Link';
  return '';
}

/**
 * A product name that reads as an access point: "Access Point", "Tenda AP i24", "TP-Link EAP245",
 * "Cisco AIR-CAP3702I", "UniFi UAP-AC-Lite". Only the name decides; the Section column is not needed.
 */
const ACCESS_POINT_NAME = /(^|_)(access_?points?|ap|wap|uap|eap)(_|$|\d)|(^|_)(air_?cap|aironet|cap)\d/;
/** The bare product with no model in it: "Access Point", "AP", "Access Point LAN". This is the generic row. */
const GENERIC_ACCESS_POINT = /^(access_?points?|ap|wap|uap)(_?(lan|wired|wifi|wireless|poe))?$/;
/** A word of another network product: a row that has one of them is never an access point. */
const NOT_AN_ACCESS_POINT = /bracket|cable|switch|camera|mesh|deco|sensor|hub|valve|lock|panel|router/;

/** "8ch" / "8" / "8_port" / "nvr_8port" -> "8ch". An NVR is told apart by its channel count. */
export function nvrChannelOf(p: {
  nvr_channels?: unknown; intercom_type?: unknown; device_name?: unknown; switch_ports?: unknown;
}): string | null {
  const from = (v: unknown): string | null => {
    const t = slug(v);
    if (!t) return null;
    const m = t.match(/(\d+)_?(?:ch|chs|channel|channels|port|ports)(?:_|$)/) ?? t.match(/^(\d+)$/);
    return m ? `${m[1]}ch` : null;
  };
  for (const v of [p.nvr_channels, p.intercom_type, p.device_name, p.switch_ports]) {
    const ch = from(v);
    if (ch) return ch;
  }
  return null;
}

/**
 * A row imported from a sheet that writes the ports in the Type column ("8_port") and the sheet's "lan" protocol:
 * the app asks an NVR for its channel count and for "wired". Returns the columns to fix, or null when the row is
 * already in that shape.
 */
export function nvrPatch(r: {
  category: string; protocol?: string | null; nvr_channels?: string | null; gang?: string | null;
  intercom_type?: string | null; device_name?: string | null; switch_ports?: string | null;
}): Record<string, string | null> | null {
  if (r.category !== 'nvr') return null;
  const channels = nvrChannelOf(r);
  const typeIsChannels = channels !== null && !!r.intercom_type && nvrChannelOf({ intercom_type: r.intercom_type }) === channels;
  const gangIsChannels = channels !== null && !!r.gang && nvrChannelOf({ intercom_type: r.gang }) === channels;
  if (r.protocol === 'wired' && (r.nvr_channels ?? null) === channels && !typeIsChannels && !gangIsChannels) return null;
  return {
    protocol: 'wired',
    nvr_channels: channels,
    ...(typeIsChannels ? { intercom_type: null } : {}),
    ...(gangIsChannels ? { gang: null } : {}),
  };
}

// Product name in the app → internal category key (the labels of "Mini/Touch Light/Shutter Switch" are crossed in the app)
const SIMPLE: Record<string, string> = {
  smart_curtain_motor: 'curtain_motor',
  curtain_rail_per_meter: 'curtain_rail',
  mini_light_switch: 'mini_switch',
  touch_light_switch: 'touch_switch',
  mini_shutter_switch: 'shutter_switch',
  touch_shutter_switch: 'smart_shutter_switch',
  network_equipment: 'networking',
  smart_plug_16_amp: 'smart_plug',
  ir_remote_controller: 'ir_remote',
  matter_hub_wired: 'matter_hub',
  zigbee_hub_wireless: 'zigbee_hub',
  cat_6_cable_per_meter: 'cat6_cable',
  cat6_cable_per_meter: 'cat6_cable',
  mesh_wi_fi_system: 'mesh_wifi',
  motion_sensor_wall_mount: 'motion_sensor',
  presence_sensor_wall_mount: 'presence_sensor',
  presence_sensor_ceiling_mount: 'presence_sensor',
};
const IMPLIED_VARIANT: Record<string, string> = {
  motion_sensor_wall_mount: 'wall_mount',
  presence_sensor_wall_mount: 'wall_mount',
  presence_sensor_ceiling_mount: 'ceiling_mount',
};

const ROLLER_BLIND_RE = /(^|_)roller_(blind|shade)s?(_|$)|(^|_)(blind|shade)_motor(_|$)|(^|_)motori[sz]ed_(blind|shade)s?(_|$)|رولر|رول\s*(بلايند|بلاند)/;
/** Other blinds and shades (roman, venetian, zebra, day/night ...): new products listed in the Shading tab when the sheet has no Section */
const BLIND_RE = /(^|_)(blind|blinds|shade|shades|roman|venetian|zebra|curtain|curtains)(_|$)|بلايند|بلاند|ستار|ستائر|برداي|برادي|رومان|زيبرا/;

const KNOWN_KEYS = new Set([
  'mini_switch', 'touch_switch', 'shutter_switch', 'mini_shutter_switch', 'smart_shutter_switch', 'touch_shutter_switch',
  'curtain_switch', 'curtain_motor', 'curtain_rail', 'roller_blind_motor', 'smart_plug', 'ir_remote', 'gas_sensor',
  'water_leak_sensor', 'motion_sensor', 'presence_sensor', 'smoke_sensor', 'gas_valve', 'water_valve', 'intercom', 'camera',
  'wifi_camera', 'smart_lock', 'zigbee_hub', 'matter_hub', 'access_point', 'repeater', 'mesh_wifi', 'network_switch',
  'cat6_cable', 'bracket', 'nvr', 'hdd', 'memory_card', 'central_control', 'voice_assistant', 'cctv_security', 'networking',
  'custom_device', 'door_sensor',
]);

export interface RawPriceRow { category: unknown; protocol: unknown; gang: unknown; variant: unknown; price: unknown; cost: unknown; section?: unknown; brand?: unknown }

/** Tabs of the quotation Device Management screen a new product can be listed in. */
export const SECTION_KEYS = [
  'switches', 'shading', 'smart-plugs', 'ir-remotes', 'sensors', 'valves', 'intercom', 'smart-lock',
  'cctv-security', 'central-control', 'alexa-devices', 'central-control-screens', 'hubs', 'networking', 'custom',
] as const;
const SECTION_ALIASES: Record<string, (typeof SECTION_KEYS)[number]> = {
  switch: 'switches', light: 'switches', lights: 'switches', lighting: 'switches', light_switches: 'switches',
  shading: 'shading', curtain: 'shading', curtains: 'shading', blinds: 'shading', shutter: 'shading',
  plug: 'smart-plugs', plugs: 'smart-plugs', smart_plug: 'smart-plugs', smart_plugs: 'smart-plugs',
  ir: 'ir-remotes', ir_remote: 'ir-remotes', ir_remotes: 'ir-remotes',
  sensor: 'sensors', sensors: 'sensors', valve: 'valves', valves: 'valves',
  access: 'intercom', access_control: 'intercom', intercom: 'intercom', intercoms: 'intercom', door_station: 'intercom',
  lock: 'smart-lock', locks: 'smart-lock', smart_lock: 'smart-lock', smart_locks: 'smart-lock', door_lock: 'smart-lock',
  cctv: 'cctv-security', security: 'cctv-security', cctv_security: 'cctv-security', camera: 'cctv-security', cameras: 'cctv-security',
  central: 'central-control', central_control: 'central-control', control: 'central-control',
  alexa: 'alexa-devices', alexa_devices: 'alexa-devices', echo: 'alexa-devices', echo_devices: 'alexa-devices',
  central_control_screens: 'central-control-screens', control_screens: 'central-control-screens', screens: 'central-control-screens', central_screens: 'central-control-screens',
  hub: 'hubs', hubs: 'hubs', network: 'networking', networking: 'networking', cable: 'networking', cables: 'networking',
  custom: 'custom', other: 'custom', others: 'custom',
};
/** "Access Control" / "access_control" / "intercom" -> 'access-control'. Unknown text -> 'custom'. Empty -> undefined. */
export function normalizeSection(v: unknown): string | undefined {
  const r = normalizeSectionRaw(v);
  // the old combined tabs no longer exist: Central Control became two tabs, Access Control became Intercom + Smart Lock
  if (r === 'central-control') return 'central-control-screens';
  if (r === 'access-control') return 'intercom';
  if (r === 'cables') return 'networking'; // cables are part of Networking
  return r;
}

function normalizeSectionRaw(v: unknown): string | undefined {
  const t = slug(v);
  if (!t) return undefined;
  if ((SECTION_KEYS as readonly string[]).includes(t.replace(/_/g, '-'))) return t.replace(/_/g, '-');
  if (SECTION_ALIASES[t]) return SECTION_ALIASES[t];
  // free text such as "Switch Type", "Light Switches", "Smart Switch": go by the key word (network before switch: "network switch")
  if (/alexa|echo/.test(t)) return 'alexa-devices';
  if (/screen/.test(t)) return 'central-control-screens';
  if (/network|router|access_point/.test(t)) return 'networking';
  if (/switch/.test(t)) return 'switches'; // "Switch Type", "Shutter Switch" ... all go to the Switch Type dropdown
  if (/shad|curtain|blind|shutter/.test(t)) return 'shading';
  if (/plug|socket/.test(t)) return 'smart-plugs';
  if (/sensor/.test(t)) return 'sensors';
  if (/valve/.test(t)) return 'valves';
  if (/lock/.test(t)) return 'smart-lock';
  if (/intercom|doorbell|access/.test(t)) return 'intercom';
  if (/cctv|camera|secur/.test(t)) return 'cctv-security';
  if (/central|panel/.test(t)) return 'central-control';
  if (/hub|gateway/.test(t)) return 'hubs';
  if (/cable|wire/.test(t)) return 'networking';
  if (/\bir\b|^ir_|remote/.test(t)) return 'ir-remotes';
  return 'custom';
}

/** Name shown to the user for a built-in category (the app calls the switches "Light" switches). */
export function productLabel(category: string): string {
  if (category === 'touch_switch') return 'Touch Light Switch';
  if (category === 'mini_switch') return 'Mini Light Switch';
  return category.replace(/_/g, ' ').replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

/** Returns the record, or a string with the reason the row can't be used. */
export function mapPriceRow(r: RawPriceRow): PriceRecord | string {
  const rawName = String(r.category ?? '').trim();
  if (!rawName) return 'Category is empty';
  let name = slug(rawName) || rawName.toLowerCase(); // Arabic names have no latin slug
  const price = Number.parseFloat(String(r.price));
  if (Number.isNaN(price) || price < 0) return 'Invalid unit price';

  let protocol = slug(r.protocol) || undefined;
  const gangRaw = String(r.gang ?? '').trim().replace(/\.0+$/, '');
  let gang: string | undefined = gangRaw || undefined;
  let variant = slug(r.variant) || undefined;
  const rec: PriceRecord = { category: name, unit_price: price };
  const cost = Number.parseFloat(String(r.cost));
  if (!Number.isNaN(cost) && cost >= 0) rec.cost_price = cost;

  // "Touch Switch 1G" / "mini_switch_2_gang": the gang belongs in the Gang column, it is not part of the product name
  const gm = name.match(/^(.+?)_?(\d)_?(?:g|gang)$/);
  if (gm && (SIMPLE[gm[1]] || KNOWN_KEYS.has(gm[1]))) {
    name = gm[1];
    rec.category = name;
    gang = gang ?? gm[2];
  }

  const pretty = (t: string) => t.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').replace(/\b([a-z])/g, (c) => c.toUpperCase());

  // Not a known product: it becomes a NEW product (custom_device template) with its own name, listed in its Section.
  const makeNew = () => {
    rec.category = 'custom_device'; rec.isNew = true;
    rec.device_name = pretty(rawName);
    variant = variant ? `${name}_${variant}` : name;
  };

  // Alexa Devices, Central Control Screens and Smart Lock are catalogs: every row there is its own product, whatever its name
  // (without this, names starting with "alexa_echo" were forced into the old built-in voice assistant and merged)
  const catalogSection = ['alexa-devices', 'central-control-screens', 'smart-lock'].includes(normalizeSection(r.section) ?? '');

  let m: RegExpMatchArray | null;
  if (catalogSection) {
    makeNew();
  } else if ((m = name.match(/^bullet_camera_(\d)mp$/))) {
    rec.category = 'camera'; rec.camera_resolution = `${m[1]}mp`; rec.device_name = `Bullet Camera ${m[1]}MP`; protocol = 'wired';
  } else if (/^(?:network_video_recorder|nvr)(?:_?\d+_?(?:port|ports|ch|channel|channels)?)?$/.test(name)) {
    // An NVR is told apart by its channel count. It can be in the name ("NVR_8port") or in the Type / Gang /
    // Protocol column ("8_port", "16", "8 channels"), which is how the sheet writes it.
    rec.category = 'nvr';
    const fromName = name.match(/^(?:network_video_recorder|nvr)_?(\d+)/)?.[1];
    const fromCol = [variant, protocol, gang].map((x) => (x ? nvrChannelOf({ intercom_type: x }) : null)).find(Boolean) ?? null;
    const channels = fromName ? `${fromName}ch` : fromCol;
    if (channels) rec.nvr_channels = channels;
    // the channel count is the product, not a variant: never keep it as the Type or the Gang
    if (fromCol && !fromName) {
      if (variant && nvrChannelOf({ intercom_type: variant }) === fromCol) variant = undefined;
      if (gang && nvrChannelOf({ intercom_type: gang }) === fromCol) gang = undefined;
    }
    protocol = 'wired'; // an NVR is a wired (LAN) device, and "wired" is what the app asks for
  } else if (
    !/(light|touch|mini|shutter|curtain|dimmer)/.test(name) &&
    (/(^|_)(network|poe|ethernet|gigabit|lan)_switch(_|$)/.test(name) || /^switch_/.test(name) || /^switch$/.test(name) || /(^|_)\d+_?port(s)?(_|$)/.test(name) && /switch/.test(name))
  ) {
    // any network switch ("Network Switch", "Switch 8 Port PoE", "Tenda 16 Port Switch"): always the Network tab, with a port choice.
    // The port count can be written in the name or in the Type / Gang / Protocol column ("8", "8 port", "24p").
    rec.category = 'network_switch';
    const portsIn = (t: string) => t.match(/(\d+)_?p(?:ort|orts)?(?:_|$)/)?.[1] ?? t.match(/^(\d+)$/)?.[1];
    const fromName = name.match(/(\d+)_?p(?:orts?)?(?:_|$)/)?.[1] ?? name.match(/(?:^|_)switch_(\d+)(?:_|$)/)?.[1];
    const fromCol = [variant, protocol, gang].map((x) => (x ? portsIn(String(x)) : undefined)).find(Boolean);
    const ports = fromName ?? fromCol;
    if (ports) rec.switch_ports = ports;
    if (!fromName && fromCol) {
      if (variant && portsIn(variant) === fromCol) variant = undefined;
      if (gang && portsIn(gang) === fromCol) gang = undefined;
    }
    if (protocol && portsIn(protocol)) protocol = undefined;
    rec.switch_type = /poe/.test(`${name}_${variant ?? ''}`) ? 'poe' : 'standard';
    if (variant && /^(poe|standard|unmanaged|managed)$/.test(variant)) variant = undefined;
    protocol = 'lan';
    rec.brand = brandFromName(name);
  } else if (/^(hard_disk_drive|hard_disk|hdd|hard_drive)(_?\d+_?tb)?$/.test(name)) {
    // capacity can be in the name ("HDD 4TB"), the Protocol, Type or Gang column ("4tb", "4 TB")
    rec.category = 'hdd';
    const capOf = (t?: string) => t?.replace(/^(\d+)_?tb$/, '$1tb');
    const cap = [capOf(name.match(/(\d+_?tb)$/)?.[1]), capOf(protocol), capOf(variant), capOf(gang)].find((x) => x && /^\d+tb$/.test(x));
    if (!cap) return 'Hard disk capacity (e.g. 2tb) must be in the Protocol column';
    rec.hdd_capacity = cap; protocol = undefined; variant = undefined; if (gang && capOf(gang) === cap) gang = undefined;
  } else if (name === 'camera') {
    // generic camera rows: wifi → WiFi Camera, lan → CCTV Camera (wired)
    if (protocol === 'wifi') rec.category = 'wifi_camera';
    else { rec.category = 'camera'; protocol = 'wired'; }
  } else if ((m = name.match(/^(zigbee|matter)_hub(?:_(.+))?$/))) {
    // Zigbee / Matter hubs come wired (LAN) or wireless (Wi-Fi): that is their Type. It can be written in the name,
    // in the Type column or in the Protocol column.
    rec.category = `${m[1]}_hub`;
    const conn = [m[2], variant, protocol].map((x) => String(x ?? '')).find((x) => /wired|lan|ethernet|wireless|wifi|wi_fi/.test(x)) ?? '';
    variant = /wireless|wifi|wi_fi/.test(conn) ? 'wireless' : /wired|lan|ethernet/.test(conn) ? 'wired' : variant;
    protocol = m[1];
    rec.brand = brandFromName(name);
  } else if (/(^|_)(deco|mesh)(_|$)/.test(name) && name !== 'mesh_wi_fi_system') {
    // every mesh system (Deco 2-pack, Deco 3-pack, any other model) is its own mesh_wifi row: the Mesh dropdown lists them all
    rec.category = 'mesh_wifi';
    const pk = name.match(/(\d)_?(?:pack|piece|pcs|pc)/) ?? name.match(/(?:pack|piece)_?(\d)/);
    // "deco 2-pack" / "deco mesh 3-pack" with no model in the name: the pack is the whole name of the product
    const genericDeco = /^(tp_?link_)?deco(_mesh)?(_\d_?(pack|piece|pcs|pc))?$/.test(name);
    if (genericDeco) {
      rec.device_name = pk ? `Deco Mesh ${pk[1]}-Pack` : 'Deco Mesh';
      variant = pk ? `deco_${pk[1]}pack` : (variant ?? name); // a 2-pack and a 3-pack can never collapse into one row
    } else {
      rec.device_name = pretty(rawName);
      variant = name; // the model (X20, X50, 3 pack ...) is the identity of the row, not the Type column
    }
    rec.brand = brandFromName(name) ?? 'TP-Link';
    protocol = protocol ?? 'lan';
  } else if (ACCESS_POINT_NAME.test(name) && !NOT_AN_ACCESS_POINT.test(name)) {
    // Access points work like network switches and mesh systems: every model in the price list is its own row, and the
    // Access Point dropdown of the Networking tab lists them. "Access Point" on its own is the generic row
    // (category access_point, no model, priced access_point + lan), which is what the app already used.
    rec.category = 'access_point';
    rec.brand = apBrandFromName(name);
    protocol = protocol ?? 'lan';
    if (!GENERIC_ACCESS_POINT.test(name)) {
      // the model is shown exactly as it is written in the sheet ("Tenda AP i24", "TP-Link EAP245", "Cisco AIR-CAP3702I")
      rec.device_name = String(rawName).replace(/\s+/g, ' ').trim();
      variant = name; // the model is the identity of the row, not the Type column
    }
  } else if (/(^|_)gas(_|$)/.test(name) && /(sensor|detector)/.test(name) && !/valve/.test(name)) {
    // Gas sensors come with or without a screen: both are gas_sensor rows, told apart by their Type (with_screen /
    // without_screen). The screen can be written in the name ("Gas Sensor With Screen") or in the Type column.
    rec.category = 'gas_sensor';
    const hay = `${name}_${variant ?? ''}`;
    const without = /(^|_)(without|no|w_?o)_(a_)?(screen|display|lcd)(_|$)|(^|_)(screenless|headless)(_|$)/.test(hay);
    const withScr = /(^|_)(screen|display|lcd)(_|$)/.test(hay);
    if (without) variant = 'without_screen';
    else if (withScr) variant = 'with_screen';
    if (!protocol && /(^|_)wi_?fi(_|$)/.test(name)) protocol = 'wifi';
    if (variant === 'with_screen') rec.device_name = 'Gas Sensor With Screen';
    else if (variant === 'without_screen') rec.device_name = 'Gas Sensor Without Screen';
    rec.brand = brandFromName(name);
  } else if (/(^|_)(camera|cctv|cam)(_|$)|^(?:bullet|dome|ptz|turret)_/.test(name)) {
    // any camera (wired or Wi-Fi); resolution / indoor / outdoor are read from the name or the Type column below
    rec.category = protocol === 'wifi' ? 'wifi_camera' : 'camera';
    if (rec.category === 'camera') protocol = 'wired';
    rec.device_name = pretty(rawName);
    rec.brand = brandFromName(name);
  } else if (ROLLER_BLIND_RE.test(name) && !/switch/.test(name)) {
    // "Roller Blind", "Roller Blind Motor", "Motorized Roller Blind 45mm", "Roller Shade", Arabic "رولر بلايند": the built-in
    // Roller Blind product of the Shading tab, priced by protocol (zigbee when the sheet does not say)
    rec.category = 'roller_blind_motor';
    protocol = protocol ?? 'zigbee';
  } else if (name === 'curtain_rail_per_meter') {
    rec.category = 'curtain_rail';
    if (protocol && !PROTOCOLS.includes(protocol)) { variant = variant ?? protocol; protocol = undefined; } // straight / wavy
  } else if (name.startsWith('intercom_')) {
    rec.category = 'intercom'; protocol = protocol ?? 'wired';
    variant = variant ?? (name === 'intercom_doorbell' ? 'doorbell' : name === 'intercom_indoor_station' ? 'indoor_station' : 'intercom_kit');
  } else if (name.startsWith('alexa_echo')) {
    rec.category = 'voice_assistant'; variant = variant ?? (name.includes('spot') ? 'echo_spot' : 'echo_dot'); rec.device_name = name.includes('spot') ? 'Alexa Echo Spot' : 'Alexa Echo Dot (5th Gen)';
  } else if (name === 'smart_dimmer') {
    rec.category = 'custom_device'; rec.device_name = 'Smart Dimmer'; variant = 'smart_dimmer';
  } else if (name === '5_volt_adaptor') {
    rec.category = 'custom_device'; rec.device_name = '5 Volt Adaptor'; variant = '5_volt_adaptor';
  } else if (name === 'electri_door_strike' || name === 'electric_door_strike') {
    rec.category = 'custom_device'; rec.device_name = 'Electric Door Strike'; variant = 'electric_door_strike';
  } else if (SIMPLE[name]) {
    rec.category = SIMPLE[name];
    variant = variant ?? IMPLIED_VARIANT[name];
  } else if (KNOWN_KEYS.has(name)) {
    rec.category = name;
  } else {
    makeNew();
  }

  if (rec.category === 'custom_device') rec.section = normalizeSection(r.section); // only new / custom products are placed in a section
  // a blind / shade with no Section is a shading product (a Section written in the sheet always wins)
  if (rec.category === 'custom_device' && rec.isNew && !rec.section && BLIND_RE.test(name) && !/switch/.test(name)) rec.section = 'shading';

  // cameras: megapixels and indoor / outdoor can be written in the name or the Type column ("4mp outdoor")
  if (rec.category === 'camera' || rec.category === 'wifi_camera') {
    const hay = `${name} ${variant ?? ''}`;
    const mp = hay.match(/(\d+)_?mp/);
    if (mp && !rec.camera_resolution) rec.camera_resolution = `${mp[1]}mp`;
    if (!rec.camera_type) {
      if (/outdoor/.test(hay)) rec.camera_type = 'outdoor';
      else if (/indoor/.test(hay)) rec.camera_type = 'indoor';
    }
    if (variant) variant = variant.replace(/(^|_)(\d+_?mp|indoor|outdoor)(?=_|$)/g, '').replace(/__+/g, '_').replace(/^_+|_+$/g, '') || undefined;
  }

  const brandCol = String(r.brand ?? '').trim();
  if (brandCol) rec.brand = canonicalBrand(brandCol); // optional Brand column, in the one spelling the app shows

  if (protocol) {
    if (!PROTOCOLS.includes(protocol)) return `Invalid protocol "${protocol}"`;
    rec.protocol = protocol;
  }
  if (gang) {
    if (!/^[1-8]$/.test(gang)) return `Invalid gang "${gang}" (1-8)`;
    rec.gang = gang;
  }
  if (variant) rec.intercom_type = variant;
  return rec;
}

/** Same configuration key the database uses to tell two price rows apart. */
export const configKey = (p: PriceRecord) =>
  [p.category, p.protocol, p.gang, p.intercom_type, p.camera_resolution, p.camera_type, p.nvr_channels, p.hdd_capacity, p.switch_ports, p.switch_type, brandKey(p.brand)]
    .map((v) => v ?? '')
    .join('|');

const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();

/**
 * The "Type" of a price row. New products created from a sheet store their own name in front of the type
 * (e.g. "smart_dimmer_lan"): that prefix is not part of the type.
 */
export function typeOf(p: { category?: unknown; device_name?: unknown; intercom_type?: unknown }): string {
  const t = lc(p.intercom_type);
  if (p.category !== 'custom_device') return t;
  const n = slug(p.device_name);
  if (!n) return t;
  if (t === n) return '';
  return t.startsWith(`${n}_`) ? t.slice(n.length + 1) : t;
}

/**
 * The model of an access point, from its name: the brand word and the words "Access Point" / "AP" are dropped, so
 * "Tenda AP i24", "Tenda i24" and a row saved earlier with the model "i24" are the same product.
 * Empty for the generic row ("Access Point" with no model).
 */
export function accessPointKey(p: { brand?: unknown; device_name?: unknown; model?: unknown }): string {
  const name = slug(p.device_name) || slug(p.model);
  if (!name) return '';
  const brandWords = new Set(slug(p.brand).split('_').filter(Boolean));
  const words = name.split('_').filter((w) => w && !brandWords.has(w));
  const model = words.filter((w) => !['ap', 'access', 'point', 'points', 'accesspoint', 'wireless'].includes(w));
  return model.join('_') || words.join('_') || name;
}

/** Two price rows with the same key are the same product configuration = duplicates. Case-insensitive. */
export function dedupeKey(p: Record<string, unknown>): string {
  const custom = p.category === 'custom_device';
  // An NVR is told apart by its channel count, wherever the sheet put it (nvr_channels, or the Type "8_port"), and
  // its protocol is always wired / lan: "lan" and "wired" are the same row.
  const nvr = p.category === 'nvr' ? (nvrChannelOf(p) ?? '') : null;
  // An access point is told apart by its model (see accessPointKey), never by the Type column: the generic row with
  // no model keeps the key it always had, so re-importing the sheet updates it instead of adding a second one.
  const ap = p.category === 'access_point';
  return [
    p.category,
    custom ? slug(p.device_name) || lc(p.device_name) : '',
    nvr === null ? p.protocol : 'wired',
    nvr === null ? p.gang : '',
    ap ? '' : nvr === null ? typeOf(p as { category?: unknown; device_name?: unknown; intercom_type?: unknown }) : '',
    // cameras, mesh systems and hubs are told apart by brand and model, not only by their configuration columns
    ap ? accessPointKey(p) : ['camera', 'wifi_camera', 'mesh_wifi', 'zigbee_hub', 'matter_hub', 'network_switch'].includes(String(p.category)) ? `${slug(p.brand)}|${slug(p.device_name)}` : '',
    // the brand is part of the row's identity for every product: two rows that differ only in brand are two products
    // (a Tenda 8-port switch and a TP-Link 8-port switch), never one row that overwrites the other. Any spelling of the
    // same brand ("tp_link", "TP-Link", "TP Link") is one brand here.
    brandKey(p.brand),
    p.camera_resolution, p.camera_type, nvr === null ? p.nvr_channels : nvr, p.hdd_capacity, p.switch_ports, p.switch_type,
  ].map(lc).join('|');
}

/**
 * The price of one NVR from the price list, by channel count.
 *
 * The channel count may be in nvr_channels ("8ch") or, in rows imported before this fix, in the Type column
 * ("8_port"); the protocol may be "lan" (the sheet) or "wired" (the app) - it is the same device either way.
 * A row with no channel count at all prices every NVR and is used when the channel is missing. Returns 0 when the
 * price list has no NVR price: no number is invented here.
 */
export function findNvrPrice(
  rows: Array<{
    category?: string; nvr_channels?: unknown; intercom_type?: unknown; device_name?: unknown;
    switch_ports?: unknown; unit_price?: unknown; updated_at?: unknown;
  }>,
  channels?: string | null,
): number {
  const nvrs = rows.filter((r) => r.category === 'nvr' && Number(r.unit_price) > 0);
  if (!nvrs.length) return 0;
  const newest = (list: typeof nvrs) =>
    [...list].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))[0];
  const want = channels ? nvrChannelOf({ nvr_channels: channels }) : null;
  const exact = want ? nvrs.filter((r) => nvrChannelOf(r) === want) : [];
  if (exact.length) return Number(newest(exact).unit_price);
  const base = nvrs.filter((r) => nvrChannelOf(r) === null);
  return base.length ? Number(newest(base).unit_price) : 0;
}

/**
 * Old sheets created rows like a custom device called "Touch Switch 1G". If such an existing row is really a known
 * product, this returns the columns that put it in the right category (and gang); otherwise null.
 */
export function misfiledPatch(r: {
  category: string; device_name?: string | null; protocol?: string | null; gang?: string | null; intercom_type?: string | null; unit_price: number;
}): Record<string, string | null> | null {
  if (r.category !== 'custom_device' || !r.device_name) return null;
  const m = mapPriceRow({
    category: r.device_name, protocol: r.protocol, gang: r.gang,
    variant: typeOf(r) || undefined, price: r.unit_price, cost: undefined,
  });
  if (typeof m === 'string' || m.isNew || m.category === 'custom_device') return null;
  return {
    category: m.category,
    protocol: m.protocol ?? r.protocol ?? null,
    gang: m.gang ?? null,
    intercom_type: m.intercom_type ?? null,
    camera_resolution: m.camera_resolution ?? null,
    camera_type: m.camera_type ?? null,
    brand: m.brand ?? null,
    nvr_channels: m.nvr_channels ?? null,
    hdd_capacity: m.hdd_capacity ?? null,
    switch_ports: m.switch_ports ?? null,
    switch_type: m.switch_type ?? null,
    device_name: m.device_name ?? null,
  };
}
