/*
# The 2-gang mechanical shutter switch gets its rule

## What this does
Adds one ICU row: Mechanical Shutter Switch, gang 2, 1.500 units - following his own ladder
(light switch 1.000 / 1.250 / 1.500 / 1.500 by gang; shutter gang 1 is 1.250, so +0.25 per gang).

## What it does not do
Nothing else in the ICU table is touched. No gang 3 or gang 4 shutter row is created: he says the
mechanical shutter switch comes in 1 and 2 gang only, and no such rows exist.

## Safety
One insert, guarded so it cannot duplicate. Safe to run more than once.
*/

INSERT INTO public.icu_items (label, device_category, device_name, gang, icu_value, pricing_mode, is_active, sort_order, is_default)
SELECT 'Mechanical Shutter Switch', 'mechanical_shutter_switch', 'Mechanical Shutter Switch', '2', 1.500, 'formula', true, 0, false
WHERE NOT EXISTS (
  SELECT 1 FROM public.icu_items i
  WHERE i.device_category = 'mechanical_shutter_switch'
    AND coalesce(btrim(i.gang), '') = '2'
);
