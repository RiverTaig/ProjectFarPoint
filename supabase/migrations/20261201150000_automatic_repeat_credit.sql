-- Run after 20261201140000_extra_credit_ledger.sql. No import redeployment required.
begin;
-- Deliberately expose only the public ledger fields, never auth user details.
-- Derived rows avoid backfill duplication and follow source corrections/deletions.
create or replace view public.extra_credit_ledger as
select id, kind, kilometers, occurred_on, description, destination, false as automatic
from public.extra_credit_entries
union all
select a.id, 'repeat'::text,
  round(greatest(0, a.corrected_distance - a.distance_made_good)::numeric, 3),
  (a.started_at at time zone 'UTC')::date,
  coalesce(a.name, 'Walking activity') || ' - uncredited repeat distance (' || a.pfp_type || ')',
  null::text, true
from public.project_activities a
where a.pfp_type in ('Voyager', 'Far Point Trail')
  and a.superseded_by_activity_id is null
  and lower(a.sport_type) in ('walk', 'hike', 'run', 'trailrun', 'virtualrun')
  and a.started_at is not null
  and a.corrected_distance > 0
  and a.distance_made_good >= 0
  and round((a.corrected_distance - a.distance_made_good)::numeric, 3) > 0
  and exists (select 1 from auth.users u where u.id = a.owner_user_id
    and lower(u.email) = 'rivermadsen23@gmail.com' and u.email_confirmed_at is not null);
grant select on public.extra_credit_ledger to anon, authenticated;

create or replace function public.pfp_record_extra_credit(
  p_kind text, p_kilometers numeric, p_occurred_on date,
  p_description text, p_destination text default null, p_id uuid default gen_random_uuid()
) returns uuid language plpgsql security definer set search_path = '' as $$
declare balance numeric; existing public.extra_credit_entries%rowtype;
begin
  if not exists (select 1 from auth.users where id = auth.uid()
    and lower(email) = 'rivermadsen23@gmail.com' and email_confirmed_at is not null) then
    raise exception 'Only the project owner can record Extra Credit.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pfp-extra-credit',0));
  select * into existing from public.extra_credit_entries where id = p_id;
  if found then
    if existing.owner_user_id = auth.uid() and existing.kind = p_kind
      and existing.kilometers = round(p_kilometers,3) and existing.occurred_on = p_occurred_on
      and existing.description = trim(p_description) and existing.destination is not distinct from p_destination then
      return p_id;
    end if;
    raise exception 'This entry identifier is already in use.';
  end if;
  select coalesce(sum(case when kind = 'transfer' then -kilometers else kilometers end),0)
    into balance from public.extra_credit_ledger;
  if p_kind = 'transfer' and round(p_kilometers,3) > balance then
    raise exception 'Insufficient Extra Credit available.';
  end if;
  insert into public.extra_credit_entries(id,owner_user_id,kind,kilometers,occurred_on,description,destination)
    values (p_id,auth.uid(),p_kind,round(p_kilometers,3),p_occurred_on,trim(p_description),p_destination);
  return p_id;
end;
$$;
create or replace function public.pfp_remove_extra_credit(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare entry public.extra_credit_entries%rowtype; balance numeric;
begin
  if not exists (select 1 from auth.users where id = auth.uid()
    and lower(email) = 'rivermadsen23@gmail.com' and email_confirmed_at is not null) then
    raise exception 'Only the project owner can correct Extra Credit.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pfp-extra-credit',0));
  select * into entry from public.extra_credit_entries where id = p_id and owner_user_id = auth.uid();
  if not found then return; end if;
  select coalesce(sum(case when kind = 'transfer' then -kilometers else kilometers end),0)
    into balance from public.extra_credit_ledger;
  if entry.kind <> 'transfer' and balance < entry.kilometers then
    raise exception 'Remove the related transfers before removing this earned distance.';
  end if;
  delete from public.extra_credit_entries where id = p_id;
end;
$$;
revoke all on function public.pfp_record_extra_credit(text,numeric,date,text,text,uuid) from public, anon;
revoke all on function public.pfp_remove_extra_credit(uuid) from public, anon;
grant execute on function public.pfp_record_extra_credit(text,numeric,date,text,text,uuid) to authenticated;
grant execute on function public.pfp_remove_extra_credit(uuid) to authenticated;
commit;
