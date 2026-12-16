/*
# Approval gate for internal tables

## What this does
1. Creates public.is_approved(): true when the signed-in user's profile is
   approved (or the user is an admin) and the account is not suspended and not
   declined. Missing profile = false.
2. Adds that condition to every policy on the internal tables below that today
   lets any signed-in session read or write every row (policy condition = true),
   and to the "own row" write policies on those same tables, so an unapproved
   account cannot write into them either. Policies that are already admin-only
   are left exactly as they are, and quotations / expenses / profiles are not
   touched.

Why: the app hides its UI from unapproved accounts, but the database never
checked. Any confirmed Supabase session could read and edit these rows straight
through the API. The worst of them is quotation_labour (technician daily rates
and crew cost per job).

## Before you run
Look at the roster at the end of this file (it is also the last query in the
script). Anyone who needs to keep working must be approved first
(Admin page -> approve), or this script locks them out of these tables.

## Safety
- Runs as one transaction: if any statement fails, nothing is applied.
- Safe to run twice: after the first run no policy condition is `true` any
  more, so a second run finds nothing to change and reports "policies gated: 0".
- No DROP. No table, column, policy or row is deleted. Policies are altered in
  place. The only new objects are two backup tables and one function.
- Nothing changes for approved staff: they keep full read access to all rows,
  including the pooled Analytics and monthly fees views.
- Backup tables are created first and are readable only from the SQL editor /
  service role (RLS on, no policies, no grants to anon/authenticated).

## Rollback
Restore one policy to its old shape, e.g.
  alter policy "read quotation labour" on public.quotation_labour to authenticated using (true);
The exact old definitions are in public.policy_backup_20261216.
*/

-- ============================================================
-- 1. Backups (definitions + who is approved right now)
-- ============================================================

create table if not exists public.policy_backup_20261216 as
select * from pg_policies where schemaname = 'public';

alter table public.policy_backup_20261216 enable row level security;
revoke all on public.policy_backup_20261216 from anon, authenticated;

create table if not exists public.profile_approval_backup_20261216 as
select id, username, role, approved, approved_by, approved_at,
       suspended, suspended_at, declined, declined_at, created_at
  from public.profiles;

alter table public.profile_approval_backup_20261216 enable row level security;
revoke all on public.profile_approval_backup_20261216 from anon, authenticated;

-- ============================================================
-- 2. The gate function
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

comment on function public.is_approved() is
  'True when the signed-in user is approved (or admin) and not suspended or declined. Used by RLS policies.';

revoke all on function public.is_approved() from public;
grant execute on function public.is_approved() to authenticated;

-- ============================================================
-- 3. Gate every policy on these tables that is currently wide open
--    (condition = true). Policies that are already scoped by owner or by
--    admin are left exactly as they are.
-- ============================================================

do $$
declare
  r record;
  v_using text;
  v_check text;
  v_sql text;
  v_count int := 0;
begin
  for r in
    select tablename, policyname, cmd, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and tablename = any (array[
         'quotation_labour',
         'price_approvals',
         'price_history',
         'device_prices',
         'device_brands',
         'category_settings',
         'device_templates',
         'expense_categories',
         'icu_items',
         'icu_settings'
       ])
       and ('authenticated' = any (roles) or 'public' = any (roles))
       and (qual = 'true' or with_check = 'true')
     order by tablename, policyname
  loop
    v_using := case when r.qual = 'true' then 'public.is_approved()' else null end;
    v_check := case when r.with_check = 'true' then 'public.is_approved()' else null end;

    v_sql := format('alter policy %I on public.%I to authenticated', r.policyname, r.tablename);
    if v_using is not null then
      v_sql := v_sql || format(' using (%s)', v_using);
    end if;
    if v_check is not null then
      v_sql := v_sql || format(' with check (%s)', v_check);
    end if;

    execute v_sql;
    v_count := v_count + 1;
    raise notice 'gated: % / % (%) using=% check=%',
      r.tablename, r.policyname, r.cmd,
      coalesce(v_using, 'kept'), coalesce(v_check, 'kept');
  end loop;

  raise notice 'policies gated in this run: %', v_count;
end $$;

-- ============================================================
-- 3b. Same tables: the "own row" write policies (create your own price
--     history, your own device template) also need the gate, or an unapproved
--     session can still write into internal tables. Admin-only policies are
--     left alone - they are already admin-scoped.
-- ============================================================

do $$
declare
  r record;
  v_using text;
  v_check text;
  v_sql text;
  v_count int := 0;
begin
  for r in
    select tablename, policyname, cmd, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and tablename = any (array[
         'quotation_labour',
         'price_approvals',
         'price_history',
         'device_prices',
         'device_brands',
         'category_settings',
         'device_templates',
         'expense_categories',
         'icu_items',
         'icu_settings'
       ])
       and 'authenticated' = any (roles)
       and (coalesce(qual, '') like '%auth.uid()%'
            or coalesce(with_check, '') like '%auth.uid()%')
       and coalesce(qual, '') not like '%is_approved%'
       and coalesce(with_check, '') not like '%is_approved%'
       and coalesce(qual, '') not like '%is_admin%'
       and coalesce(with_check, '') not like '%is_admin%'
     order by tablename, policyname
  loop
    v_using := case when r.qual is not null
                    then format('(%s) and public.is_approved()', r.qual) end;
    v_check := case when r.with_check is not null
                    then format('(%s) and public.is_approved()', r.with_check) end;

    v_sql := format('alter policy %I on public.%I to authenticated', r.policyname, r.tablename);
    if v_using is not null then
      v_sql := v_sql || format(' using (%s)', v_using);
    end if;
    if v_check is not null then
      v_sql := v_sql || format(' with check (%s)', v_check);
    end if;

    execute v_sql;
    v_count := v_count + 1;
    raise notice 'gated own-row policy: % / % (%)', r.tablename, r.policyname, r.cmd;
  end loop;

  raise notice 'own-row policies gated in this run: %', v_count;
end $$;

-- ============================================================
-- 4. Verify: nothing on those tables may still be open to every session
-- ============================================================

do $$
declare
  n int;
  v_names text;
begin
  select count(*), string_agg(tablename || ' / ' || policyname, '; ')
    into n, v_names
    from pg_policies
   where schemaname = 'public'
     and tablename = any (array[
       'quotation_labour',
       'price_approvals',
       'price_history',
       'device_prices',
       'device_brands',
       'category_settings',
       'device_templates',
       'expense_categories',
       'icu_items',
       'icu_settings'
     ])
     and (qual = 'true' or with_check = 'true');

  if n > 0 then
    raise exception 'Still open after gating (%): %', n, v_names;
  end if;

  raise notice 'verification passed: no gated table is open to every session';
end $$;

-- ============================================================
-- 5. Report: every account and whether it keeps access
-- ============================================================

select
  p.username,
  p.role::text as role,
  p.approved,
  p.suspended,
  p.declined,
  ((p.approved or p.role = 'admin'::user_role)
    and not p.suspended and not p.declined) as keeps_access,
  p.created_at
from public.profiles p
order by p.created_at;
