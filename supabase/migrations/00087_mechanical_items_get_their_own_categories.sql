/*
# The mechanical items get their own categories

## What this does
1. Moves the nine mechanical price rows out of custom_device: three "Mechanical Light Switch" and four
   "Mechanical Light Switch Scene" into mechanical_switch, two "Mechanical Shutter Switch" into
   mechanical_shutter_switch. Prices are untouched.
2. Moves their ICU rules with them, keeping every unit value exactly as it is (gangs 1-4 = 1.000,
   1.250, 1.500, 1.750, and the shutter switch at 1.250). Nothing is re-defaulted and no rule is created.
3. Leaves every other custom_device row where it is.

## Why
They were only in custom_device because there was nowhere else to put them, and that category holds
thirty different items, so the installation matcher could not tell a mechanical switch from an Echo Dot.

## Safety
Only the category string on nine price rows and on six ICU rules changes. No quotation line stores these
categories: a line carries the category it was entered with, so existing quotations keep their own values.
Checked before writing this: no quotation on the system has a line whose device name contains
"mechanical" (0 lines), so no existing quotation can move. Safe to run more than once.
*/

UPDATE public.device_prices
SET category = 'mechanical_switch'
WHERE category = 'custom_device'
  AND device_name IN ('Mechanical Light Switch', 'Mechanical Light Switch Scene');

UPDATE public.device_prices
SET category = 'mechanical_shutter_switch'
WHERE category = 'custom_device'
  AND device_name = 'Mechanical Shutter Switch';

UPDATE public.icu_items
SET device_category = 'mechanical_switch'
WHERE device_category = 'custom_device'
  AND (device_name IN ('Mechanical Light Switch', 'Mechanical Light Switch Scene')
       OR label IN ('Mechanical Light Switch', 'Mechanical Light Switch Scene'));

UPDATE public.icu_items
SET device_category = 'mechanical_shutter_switch'
WHERE device_category = 'custom_device'
  AND (device_name = 'Mechanical Shutter Switch' OR label = 'Mechanical Shutter Switch');
