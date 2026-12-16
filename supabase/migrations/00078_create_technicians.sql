/*
# Technician list (name + current daily rate)

## What this does
1. Creates public.technicians: one row per technician - name, their current
   daily rate, and an active flag. It lives in the database, so the list is the
   same on every device and for every signed-in user.
2. Seeds it from the technicians already typed into past quotations, so the
   list is not empty on day one. Each name is taken once, with the rate from
   the most recently updated job it appears on.
3. Adds the policies that let approved users read and manage the list. The
   helper function is the same one the approval gate uses (00077); it is
   recreated here identically so this file also works if 00077 has not been run
   yet.

What it does NOT do: it does not touch quotation_labour, quotations, or any
saved figure. Past quotations keep the names and rates that were saved on them;
this list only supplies the defaults for new entries.

## Safety
- Runs as one transaction: if any statement fails, nothing is applied.
- Safe to run twice: every object is created only if missing, and the seed
  skips names that are already in the list.
- No DROP. The only new objects are one table, one index, four policies, one
  trigger, one helper function and one backup table.

## After you run it
Open any quotation and scroll to the Technician Labour block: each technician
row now has a picker. Pick a name and its daily rate fills in; the rate stays
editable for that job. The "Technicians" button next to the block opens the
list, where you can add someone, rename them, change their default rate, or
switch them off when they leave. Switching someone off does not change any
quotation already saved.
*/

-- ============================================================
-- 1. Backup of the table this list is seeded from
-- ============================================================

create table if not exists public.quotation_labour_backup_20261216 as
select * from public.quotation_labour;

alter table public.quotation_labour_backup_20261216 enable row level security;
revoke all on public.quotation_labour_backup_20261216 from anon, authenticated;

-- ============================================================
-- 2. The approval helper, identical to the one in 00077
-- ============================================================

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select ((p.approved or p.role = 'admin'::user_role)
            and not p.suspended
            and not p.declined)
      from public.profiles p
     where p.id = auth.uid()
  ), false);
$$;

revoke all on function public.is_approved() from public;
grant execute on function public.is_approved() to authenticated;

-- ============================================================
-- 3. The list
-- ============================================================

create table if not exists public.technicians (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  daily_rate numeric(12, 2) not null default 0 check (daily_rate >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

-- One row per name, case-insensitive, so "Ahmed" and "ahmed" cannot both exist.
create unique index if not exists technicians_name_key
  on public.technicians (lower(name));

create index if not exists technicians_active_idx
  on public.technicians (is_active);

alter table public.technicians enable row level security;

-- Supabase grants these by default for new tables in public; stated here so the
-- list does not depend on the project's default privileges.
grant select, insert, update, delete on public.technicians to authenticated;
revoke all on public.technicians from anon;

do $$
begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'technicians'
                    and policyname = 'read technicians') then
    create policy "read technicians" on public.technicians
      for select to authenticated using (public.is_approved());
  end if;

  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'technicians'
                    and policyname = 'insert technicians') then
    create policy "insert technicians" on public.technicians
      for insert to authenticated with check (public.is_approved());
  end if;

  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'technicians'
                    and policyname = 'update technicians') then
    create policy "update technicians" on public.technicians
      for update to authenticated
      using (public.is_approved()) with check (public.is_approved());
  end if;

  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'technicians'
                    and policyname = 'delete technicians') then
    create policy "delete technicians" on public.technicians
      for delete to authenticated using (public.is_approved());
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_proc p
                   join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'set_updated_at') then
    raise notice 'set_updated_at() not found: technicians.updated_at will only change when the app writes it';
  elsif not exists (select 1 from pg_trigger
                     where tgname = 'technicians_set_updated_at'
                       and tgrelid = 'public.technicians'::regclass) then
    create trigger technicians_set_updated_at
      before update on public.technicians
      for each row execute function public.set_updated_at();
  end if;
end $$;

-- ============================================================
-- 4. Seed from the names already typed into past quotations
--    (each name once, with the rate from the newest job using it)
-- ============================================================

with typed as (
  select
    trim(t.value ->> 'name') as name,
    case
      when (t.value ->> 'rate') ~ '^[0-9]+(\.[0-9]+)?$' then (t.value ->> 'rate')::numeric
      else 0
    end as rate,
    ql.updated_at
  from public.quotation_labour ql
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(ql.technicians) = 'array' then ql.technicians else '[]'::jsonb end
  ) as t(value)
  where coalesce(trim(t.value ->> 'name'), '') <> ''
),
newest as (
  select distinct on (lower(name)) name, rate
  from typed
  order by lower(name), updated_at desc nulls last
)
insert into public.technicians (name, daily_rate)
select n.name, n.rate
from newest n
where not exists (
  select 1 from public.technicians x where lower(x.name) = lower(n.name)
);

do $$
declare
  v_total int;
  v_active int;
begin
  select count(*), count(*) filter (where is_active)
    into v_total, v_active
    from public.technicians;
  raise notice 'technician list ready: % names (% active)', v_total, v_active;
end $$;

-- ============================================================
-- 5. What the list looks like now
-- ============================================================

select
  name,
  daily_rate,
  is_active,
  created_at
from public.technicians
order by is_active desc, name;
