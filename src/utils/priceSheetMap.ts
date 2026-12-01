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

const KNOWN_KEYS = new Set([
  'mini_switch', 'touch_switch', 'shutter_switch', 'mini_shutter_switch', 'smart_shutter_switch', 'touch_shutter_switch',
  'curtain_switch', 'curtain_motor', 'curtain_rail', 'roller_blind_motor', 'smart_plug', 'ir_remote', 'gas_sensor',
  'water_leak_sensor', 'motion_sensor', 'presence_sensor', 'smoke_sensor', 'gas_valve', 'water_valve', 'intercom', 'camera',
  'wifi_camera', 'smart_lock', 'zigbee_hub', 'matter_hub', 'access_point', 'repeater', 'mesh_wifi', 'network_switch',
  'cat6_cable', 'bracket', 'nvr', 'hdd', 'memory_card', 'central_control', 'voice_assistant', 'cctv_security', 'networking',
  'custom_device', 'door_sensor',
]);

export interface RawPriceRow { category: unknown; protocol: unknown; gang: unknown; variant: unknown; price: unknown; cost: unknown; section?: unknown }

/** Tabs of the quotation Device Management screen a new product can be listed in. */
export const SECTION_KEYS = [
  'switches', 'shading', 'smart-plugs', 'ir-remotes', 'sensors', 'valves', 'access-control',
  'cctv-security', 'central-control', 'hubs', 'networking', 'cables', 'custom',
] as const;
const SECTION_ALIASES: Record<string, (typeof SECTION_KEYS)[number]> = {
  switch: 'switches', light: 'switches', lights: 'switches', lighting: 'switches', light_switches: 'switches',
  shading: 'shading', curtain: 'shading', curtains: 'shading', blinds: 'shading', shutter: 'shading',
  plug: 'smart-plugs', plugs: 'smart-plugs', smart_plug: 'smart-plugs', smart_plugs: 'smart-plugs',
  ir: 'ir-remotes', ir_remote: 'ir-remotes', ir_remotes: 'ir-remotes',
  sensor: 'sensors', sensors: 'sensors', valve: 'valves', valves: 'valves',
  access: 'access-control', access_control: 'access-control', intercom: 'access-control', lock: 'access-control', locks: 'access-control',
  cctv: 'cctv-security', security: 'cctv-security', cctv_security: 'cctv-security', camera: 'cctv-security', cameras: 'cctv-security',
  central: 'central-control', central_control: 'central-control', control: 'central-control',
  hub: 'hubs', hubs: 'hubs', network: 'networking', networking: 'networking', cable: 'cables', cables: 'cables',
  custom: 'custom', other: 'custom', others: 'custom',
};
/** "Access Control" / "access_control" / "intercom" -> 'access-control'. Unknown text -> 'custom'. Empty -> undefined. */
export function normalizeSection(v: unknown): string | undefined {
  const t = slug(v);
  if (!t) return undefined;
  if ((SECTION_KEYS as readonly string[]).includes(t.replace(/_/g, '-'))) return t.replace(/_/g, '-');
  return SECTION_ALIASES[t] ?? 'custom';
}

/** Tab name shown to the user for a section key. */
export const SECTION_LABELS: Record<string, string> = {
  switches: 'Switches', shading: 'Shading', 'smart-plugs': 'Smart Plugs', 'ir-remotes': 'IR Remotes',
  sensors: 'Sensors', valves: 'Valves', 'access-control': 'Access Control', 'cctv-security': 'CCTV & Security',
  'central-control': 'Central Control', hubs: 'Hubs', networking: 'Networking', cables: 'Cables', custom: 'Custom',
};

/**
 * The quotation tab a product belongs to, guessed from its name, so a new product from the price sheet lands in the
 * right tab instead of "Custom". The sheet's "Section" column still wins when it is filled in.
 * Order matters: the more specific families are checked first (network switch before switch, shutter switch before switch).
 */
const SECTION_RULES: { section: string; re: RegExp }[] = [
  { section: 'networking', re: /(network|router|access[ _]?point|mesh|poe|patch[ _]?panel|deco|switch_?\d+_?port|\bap\b)/ },
  { section: 'cables', re: /(cable|cat[ _]?[5-7]|wire|conduit|fiber)/ },
  { section: 'cctv-security', re: /(camera|cctv|nvr|dvr|recorder|surveillance)/ },
  { section: 'access-control', re: /(intercom|doorbell|lock|strike|fingerprint|keypad|gate|access)/ },
  { section: 'sensors', re: /(sensor|detector|motion|presence|smoke|gas|leak|flood)/ },
  { section: 'valves', re: /(valve)/ },
  { section: 'shading', re: /(curtain|blind|shutter|motor|rail|roller)/ },
  { section: 'smart-plugs', re: /(plug|socket|outlet)/ },
  { section: 'ir-remotes', re: /(\bir\b|infrared|remote)/ },
  { section: 'hubs', re: /(hub|gateway|bridge|coordinator)/ },
  { section: 'central-control', re: /(central|control[ _]?panel|smart[ _]?panel)/ },
  { section: 'switches', re: /(switch|dimmer|light|lamp)/ },
];

/** Guessed section for a product name. Never returns undefined: unknown products stay in 'custom'. */
export function guessSection(name: unknown): string {
  const t = slug(name);
  if (!t) return 'custom';
  for (const r of SECTION_RULES) if (r.re.test(t)) return r.section;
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

  let m: RegExpMatchArray | null;
  if ((m = name.match(/^bullet_camera_(\d)mp$/))) {
    rec.category = 'camera'; rec.camera_resolution = `${m[1]}mp`; rec.device_name = `Bullet Camera ${m[1]}MP`; protocol = 'wired';
  } else if ((m = name.match(/^(?:network_video_recorder|nvr)_(\d+)(?:port|ch)?$/))) {
    rec.category = 'nvr'; rec.nvr_channels = `${m[1]}ch`; protocol = 'wired';
  } else if ((m = name.match(/^switch_(\d+)_port/))) {
    rec.category = 'network_switch'; rec.switch_ports = m[1]; rec.switch_type = name.includes('poe') ? 'poe' : 'standard'; protocol = 'lan';
    if (name.includes('tenda')) rec.brand = 'Tenda';
  } else if (name === 'hard_disk_drive' || name === 'hdd') {
    rec.category = 'hdd';
    const cap = protocol ?? variant;
    if (!cap || !/^\d+tb$/.test(cap)) return 'Hard disk capacity (e.g. 2tb) must be in the Protocol column';
    rec.hdd_capacity = cap; protocol = undefined; variant = undefined;
  } else if (name === 'camera') {
    // generic camera rows: wifi → WiFi Camera, lan → CCTV Camera (wired)
    if (protocol === 'wifi') rec.category = 'wifi_camera';
    else { rec.category = 'camera'; protocol = 'wired'; }
  } else if (name === 'curtain_rail_per_meter') {
    rec.category = 'curtain_rail';
    if (protocol && !PROTOCOLS.includes(protocol)) { variant = variant ?? protocol; protocol = undefined; } // straight / wavy
  } else if (name.startsWith('intercom_')) {
    rec.category = 'intercom'; protocol = protocol ?? 'wired';
    variant = variant ?? (name === 'intercom_doorbell' ? 'doorbell' : name === 'intercom_indoor_station' ? 'indoor_station' : 'intercom_kit');
  } else if (name === 'tplink_deco_meah_3pack' || name === 'tplink_deco_mesh_3pack') {
    rec.category = 'mesh_wifi'; rec.brand = 'TP-Link'; rec.device_name = 'Deco Mesh 3-Pack'; variant = variant ?? 'deco_3pack';
  } else if (name.startsWith('alexa_echo')) {
    rec.category = 'voice_assistant'; variant = variant ?? (name.includes('spot') ? 'echo_spot' : 'echo_dot'); rec.device_name = name.includes('spot') ? 'Alexa Echo Spot' : 'Alexa Echo Dot (5th Gen)';
  } else if (name === 'tenda_ap_i24_ceiling') {
    rec.category = 'access_point'; rec.brand = 'Tenda'; rec.model = 'i24 Ceiling'; protocol = protocol ?? 'lan';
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
    // Not a known product: it becomes a NEW product (custom_device template). It then shows up in the price list and in
    // every quotation under Devices > Custom (pick it from "saved templates").
    rec.category = 'custom_device'; rec.isNew = true;
    rec.device_name = rawName.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').replace(/\b([a-z])/g, (c) => c.toUpperCase());
    variant = variant ? `${name}_${variant}` : name;
  }

  if (rec.category === 'custom_device') {
    // only new / custom products are placed in a section. An explicit "Section" column wins; otherwise the name decides,
    // so a new product lands in the right quotation tab instead of "Custom".
    rec.section = normalizeSection(r.section) ?? guessSection(rec.device_name || rawName);
  }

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
  [p.category, p.protocol, p.gang, p.intercom_type, p.camera_resolution, p.camera_type, p.nvr_channels, p.hdd_capacity, p.switch_ports, p.switch_type]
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

/** Two price rows with the same key are the same product configuration = duplicates. Case-insensitive. */
export function dedupeKey(p: Record<string, unknown>): string {
  const custom = p.category === 'custom_device';
  return [
    p.category,
    custom ? slug(p.device_name) || lc(p.device_name) : '',
    p.protocol, p.gang, typeOf(p as { category?: unknown; device_name?: unknown; intercom_type?: unknown }),
    p.camera_resolution, p.camera_type, p.nvr_channels, p.hdd_capacity, p.switch_ports, p.switch_type,
  ].map(lc).join('|');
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
    nvr_channels: m.nvr_channels ?? null,
    hdd_capacity: m.hdd_capacity ?? null,
    switch_ports: m.switch_ports ?? null,
    switch_type: m.switch_type ?? null,
    device_name: m.device_name ?? null,
  };
}
