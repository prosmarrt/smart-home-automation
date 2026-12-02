/** " - Flat" / " - Wireless": the Type chosen from the price list, for names printed in quotations. Not used for intercom (its type is its name). */
export function typeSuffix(d: { category: string; intercom_type?: string | null; gang?: string | null }): string {
  // a switch from the price sheet is a custom device: its name has no gang in it, so the gang is added here
  const gang = d.category === 'custom_device' && d.gang ? ` - ${d.gang} Gang` : '';
  if (!d.intercom_type || d.category === 'intercom') return gang;
  const t = d.intercom_type === 'indoor_station' ? 'Indoor Station' : d.intercom_type === 'doorbell' ? 'Doorbell'
    : String(d.intercom_type).replace(/[_-]+/g, ' ').replace(/\b([a-z])/g, (c) => c.toUpperCase());
  return `${gang} - ${t}`;
}
