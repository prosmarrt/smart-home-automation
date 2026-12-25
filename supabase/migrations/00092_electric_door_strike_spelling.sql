/*
# The intercom lock rule is spelled the way he spells it

## What this does
Renames the one ICU rule whose label reads "lectric Door Strike" to "Electric Door Strike", the name
he confirmed. One column changes: label.

## What it deliberately leaves alone
The category. A label is display text; moving a rule between categories re-prices lines, so that is his
decision, not this migration's.

## Why it is safe
icu_items.label is display text only. The matcher (src/utils/installationShare.ts) reads device_category,
device_name, gang and switch_type, never the label, so no line's installation can move because of this.
Matched on the misspelled label only, so it is safe to run more than once.
*/

UPDATE public.icu_items
SET label = 'Electric Door Strike'
WHERE label = 'lectric Door Strike';
