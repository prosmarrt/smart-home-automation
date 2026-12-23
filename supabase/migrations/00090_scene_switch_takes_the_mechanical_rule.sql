/*
# A mechanical switch with scene prices like a mechanical switch

## What this does
Adds ICU rules pinned to "Mechanical Light Switch Scene", gang for gang, with the same unit values as
"Mechanical Light Switch" (gang 1 = 1.000, 2 = 1.250, 3 = 1.500, 4 = 1.500).

## Why
His words: "any mechanical switch with scene takes the same rule as a normal mechanical switch." The
scene item has its own price row in mechanical_switch, but no rule of its own, so its lines were priced
by the custom_device catch-all. The rules are pinned to the name, not matched as a substring, so they
price that item and nothing else.

## Safety
Four inserted rows, all pinned to one item name, none marked as a default. Safe to run more than once.
*/

INSERT INTO public.icu_items (label, device_category, device_name, gang, icu_value, pricing_mode, is_active, sort_order, is_default)
SELECT 'Mechanical Light Switch Scene', 'mechanical_switch', 'Mechanical Light Switch Scene', g.gang, g.val, 'formula', true, 500, false
FROM (VALUES ('1',1.000),('2',1.250),('3',1.500),('4',1.500)) AS g(gang,val)
WHERE NOT EXISTS (
  SELECT 1 FROM public.icu_items i
  WHERE i.device_category = 'mechanical_switch'
    AND lower(btrim(i.device_name)) = 'mechanical light switch scene'
    AND i.gang = g.gang);
