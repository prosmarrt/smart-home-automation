/*
# A rule can be pinned to one item by name

## What this does
1. Adds icu_items.device_name: when it is set, the rule prices that one item and nothing else.
2. Fills it in for the rules he has already written by hand in the catch-all custom_device category,
   whose labels are the item names ("Mechanical Light Switch", "Mechanical Shutter Switch",
   "Echo Dot (5th Gen)", "HARD DIDK DRIVE", "cat6_cable"). Only a label that is exactly an item name
   in the same category is taken, so nothing is guessed.
3. No price row is touched and no category changes.

## Why
custom_device holds 31 price items. The ICU matcher keyed on category, gang and switch type only, never
the name, so every one of those items competed for the same few rules: a mechanical switch with no gang
fell to whichever gang-free rule sorted first, and the named mechanical rules priced whatever came along.
A rule pinned by name makes the item's own rule win, and keeps it out of everyone else's pool.

## Safety
Additive column, UPDATE only where the label is exactly an item name and the pin is still empty.
Safe to run more than once.
*/

ALTER TABLE public.icu_items ADD COLUMN IF NOT EXISTS device_name text;

UPDATE public.icu_items i
SET device_name = dp.device_name
FROM public.device_prices dp
WHERE i.device_name IS NULL
  AND dp.category = i.device_category
  AND lower(btrim(dp.device_name)) = lower(btrim(i.label));

-- Several rules may carry the same pin on purpose: his mechanical light switch has one row per gang,
-- all named the same, and the gang then decides which one prices a given line. So no unique index here.
