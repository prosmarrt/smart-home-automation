/*
# Every item in the price list has an installation rule

## What this does
1. Adds icu_items.is_default: true on a rule that was created automatically at one unit and has never
   been set by hand. The ICU panel shows those rows as needing his attention.
2. Creates one such rule for every category in the price list that had none, at 1 ICU, formula mode.
   Installation for those lines used to come out at zero with "No ICU rule" on the line.
3. Keeps it true for the future: a trigger on device_prices gives a new category its default rule the
   moment an item with that category is added, so a new item can never land with no installation.
4. Never touches a rule that already exists, and never changes a unit value he has set.

## What is left out on purpose
hdd and memory_card carry no installation: they go inside another device (the disk in the NVR), which is
his own instruction. They get no rule, and the app already excludes them from the installation split.

## Safety
Additive column, insert-only for missing categories, CREATE OR REPLACE plus a guarded CREATE TRIGGER.
Safe to run more than once.
*/

ALTER TABLE public.icu_items ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

-- One rule per price-list category that has none, at one unit, marked as a default to be set.
INSERT INTO public.icu_items (label, device_category, icu_value, pricing_mode, is_active, sort_order, is_default)
SELECT CASE dp.category WHEN 'nvr' THEN 'NVR' ELSE initcap(replace(dp.category, '_', ' ')) END, dp.category, 1, 'formula', true, 500, true
FROM (SELECT DISTINCT category FROM public.device_prices WHERE category IS NOT NULL) dp
WHERE dp.category NOT IN ('hdd', 'memory_card')
  AND NOT EXISTS (SELECT 1 FROM public.icu_items i WHERE i.device_category = dp.category);

-- A category added to the price list later gets its default rule at the same moment.
CREATE OR REPLACE FUNCTION public.ensure_icu_rule_for_price_category()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $q$
BEGIN
  IF NEW.category IS NULL OR NEW.category IN ('hdd', 'memory_card') THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.icu_items i WHERE i.device_category = NEW.category) THEN
    INSERT INTO public.icu_items (label, device_category, icu_value, pricing_mode, is_active, sort_order, is_default)
    VALUES (CASE NEW.category WHEN 'nvr' THEN 'NVR' ELSE initcap(replace(NEW.category, '_', ' ')) END, NEW.category, 1, 'formula', true, 500, true);
  END IF;

  RETURN NEW;
END;
$q$;

DROP TRIGGER IF EXISTS device_prices_ensure_icu_rule ON public.device_prices;

CREATE TRIGGER device_prices_ensure_icu_rule
  AFTER INSERT ON public.device_prices
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_icu_rule_for_price_category();
