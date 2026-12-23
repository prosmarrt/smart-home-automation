/*
# The water valve rule is pinned to the item, not to the category

## What this does
Removes the category-wide default rule I created for water_valve (one unit, marked as a default) and
replaces it with a rule pinned to the name of the water-valve item in the price list.

## Why
A category-wide rule prices every line in that category, including lines entered before the category
existed. AS-20260705 has a line stored as water_valve with no name; that line carried no installation
before, and the category rule gave it one unit - a saved quotation moved by 300 EGP because of a
price-list edit, which must never happen. A rule pinned to the item name only prices that item, so the
unnamed historical line stays at zero and a water valve entered from the price list still gets its unit.

## Safety
One rule deleted, one rule inserted, both by category and name. Safe to run more than once.
*/

DELETE FROM public.icu_items
WHERE device_category = 'water_valve'
  AND (device_name IS NULL OR btrim(device_name) = '')
  AND is_default = true;

INSERT INTO public.icu_items (label, device_category, device_name, icu_value, pricing_mode, is_active, sort_order, is_default)
SELECT 'Water Valve', 'water_valve', p.device_name, 1, 'formula', true, 500, false
FROM (SELECT DISTINCT device_name FROM public.device_prices
      WHERE category = 'water_valve' AND device_name IS NOT NULL AND btrim(device_name) <> '') p
WHERE NOT EXISTS (
  SELECT 1 FROM public.icu_items i
  WHERE i.device_category = 'water_valve'
    AND lower(btrim(i.device_name)) = lower(btrim(p.device_name)));
