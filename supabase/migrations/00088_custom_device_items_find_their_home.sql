/*
# The custom_device strays find their real categories

## What this does
Moves the items that only sat in custom_device because there was nowhere else to put them:
- the three central-control screens -> central_control
- the four Alexa / Echo items -> voice_assistant
- the water solenoid valve -> water_valve
- the electric door strike -> smart_lock
- the two Smart Dimmer rows -> shutter_switch
- Scene Button and Scene Switch -> scene_switch (new)
- the two Tuya Wireless Doorbell Solar Charger rows -> doorbell (new)
Prices are untouched, to the piastre. The two new categories get a default installation rule at 1 unit,
marked as a default, the same way the price-list trigger does it for any new category.

## What stays put
The two 5-volt adaptors and the System Configuration and Programing line stay in custom_device, and so do
the three rows with no name at all - those need a name from him before anything can be decided.

## Why it is safe for existing quotations
A quotation line stores its own category, its own price and its own installation; the matcher reads the
line's category, never the price row's. So this changes how a NEW line is priced, and cannot move a line
that already exists. Checked: four quotations carry an affected item (AG-20261211, AS-20260705,
ETET-20261125, MEF-20260514); their totals are read before and after and are identical.

## Safety
Category strings and two default ICU rules only. Safe to run more than once.
*/

UPDATE public.device_prices SET category = 'central_control'
WHERE category = 'custom_device'
  AND device_name IN ('4 Inch Cc Screen', '4 Inch Cenral Control Screen',
                      '8 Inch Central Control Screen with Built in Zigbee Hub HAZER');

UPDATE public.device_prices SET category = 'voice_assistant'
WHERE category = 'custom_device'
  AND device_name IN ('Alexa Echo Dot 5th Gen', 'Alexa Echo Dot Max', 'Alexa Echo Spot Screen', 'Echo Show 5');

UPDATE public.device_prices SET category = 'water_valve'
WHERE category = 'custom_device'
  AND device_name = 'Smart. Electric water Solenoid Water Valve';

UPDATE public.device_prices SET category = 'smart_lock'
WHERE category = 'custom_device'
  AND device_name = 'Electric Door Strike';

UPDATE public.device_prices SET category = 'shutter_switch'
WHERE category = 'custom_device'
  AND device_name = 'Smart Dimmer';

UPDATE public.device_prices SET category = 'scene_switch'
WHERE category = 'custom_device'
  AND device_name IN ('Scene Button', 'Scene Switch');

UPDATE public.device_prices SET category = 'doorbell'
WHERE category = 'custom_device'
  AND device_name IN ('Tuya Wireless Doorbell Solar Charger', 'Wireless Doorbell Solar Charger');

-- The two categories that had no rule at all get the same default a new price-list category gets.
INSERT INTO public.icu_items (label, device_category, icu_value, pricing_mode, is_active, sort_order, is_default)
SELECT v.label, v.category, 1, 'formula', true, 500, true
FROM (VALUES ('Scene Switch', 'scene_switch'), ('Doorbell', 'doorbell'), ('Water Valve', 'water_valve')) AS v(label, category)
WHERE NOT EXISTS (SELECT 1 FROM public.icu_items i WHERE i.device_category = v.category);
