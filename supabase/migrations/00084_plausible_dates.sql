/*
# A date on a quotation has to be a real date

## What this does
Adds one check constraint on public.quotations: installation_date, warranty_start_date,
warranty_end_date and approval_date may be null, but when they hold a value it may not be before
1970-01-01. A mistyped year (1902, 0026) is refused by the database instead of being stored and
then printed on a client document.

## Why
On 23 Dec 2026 an invoice printed "Guarantee Period: 24 Dec 1902 To ..." because a warranty start
had been stored with a year of 1902. The app now refuses such a date in the form and never prints a
date outside 1970..2100 (src/utils/dates.ts), and this constraint closes the other door: a write
straight to the table.

## What is left alone
Every existing row: none of the four columns holds a date before 1970 (checked across the whole
table before adding this). No data change, no backfill.

## Safety
Additive constraint inside a guard, so it runs once and can be run again. Safe to run more than once.
*/

do $q$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'quotations_dates_plausible'
  ) then
    alter table public.quotations
      add constraint quotations_dates_plausible check (
        (installation_date     is null or installation_date     >= date '1970-01-01')
        and (warranty_start_date is null or warranty_start_date >= date '1970-01-01')
        and (warranty_end_date   is null or warranty_end_date   >= date '1970-01-01')
        and (approval_date       is null or approval_date       >= date '1970-01-01')
      );
  end if;
end
$q$;
