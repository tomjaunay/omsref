-- Rolling 3-month referral periods: atomic replace-all with backup + import log.
-- Period keys are now the END month of the 3 months ('2026-11' = Sep-Nov 2026). Legacy '2026Q3' keys still read fine.
-- Runs as the caller (security invoker) so existing RLS / practice scoping still applies.

create table if not exists referral_import_log (
  id          uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  imported_at timestamptz not null default now(),
  imported_by uuid,
  new_periods jsonb not null,      -- [{period, referrers, referrals, income}]
  backup      jsonb not null       -- previous periods + referrer_rows, for restore
);
alter table referral_import_log enable row level security;
create policy "import_log_practice" on referral_import_log for all
  using (exists (select 1 from user_profiles p where p.id = auth.uid()
                 and (p.role = 'superadmin' or p.practice_id = referral_import_log.practice_id)))
  with check (exists (select 1 from user_profiles p where p.id = auth.uid()
                 and (p.role = 'superadmin' or p.practice_id = referral_import_log.practice_id)));

create or replace function replace_referral_periods(p_practice uuid, p_user uuid, p_periods jsonb)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_backup jsonb;
  v_old int;
  v_summary jsonb;
  per jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into v_backup
    from referrer_rows r where r.practice_id = p_practice;
  select count(*) into v_old from periods where practice_id = p_practice;

  select coalesce(jsonb_agg(jsonb_build_object(
      'period', e->>'period',
      'referrers', jsonb_array_length(e->'rows'),
      'referrals', (select coalesce(sum((x->>'referrals')::int), 0) from jsonb_array_elements(e->'rows') x),
      'income', (select coalesce(sum((x->>'income')::numeric), 0) from jsonb_array_elements(e->'rows') x))), '[]'::jsonb)
    into v_summary from jsonb_array_elements(p_periods) e;

  insert into referral_import_log (practice_id, imported_by, new_periods, backup)
  values (p_practice, p_user, v_summary,
          jsonb_build_object('periods', (select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) from periods p where p.practice_id = p_practice),
                             'rows', v_backup));

  delete from referrer_rows where practice_id = p_practice;
  delete from periods where practice_id = p_practice;

  for per in select * from jsonb_array_elements(p_periods) loop
    insert into periods (practice_id, period, uploaded_by) values (p_practice, per->>'period', p_user);
    insert into referrer_rows (practice_id, period, referrer, practice, specialty, suburb, referrals, income)
      select p_practice, per->>'period', x->>'referrer', coalesce(x->>'practice',''), coalesce(x->>'specialty','Unknown'),
             coalesce(x->>'suburb',''), (x->>'referrals')::int, (x->>'income')::numeric
        from jsonb_array_elements(per->'rows') x;
  end loop;

  return jsonb_build_object('replaced_periods', v_old, 'new_periods', jsonb_array_length(p_periods));
end;
$$;
