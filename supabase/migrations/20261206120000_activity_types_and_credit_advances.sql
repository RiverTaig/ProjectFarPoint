-- Apply after the earlier Extra Credit migrations and the Dec 5 distance fix.
-- Then deploy BOTH Strava import functions before using the new import UI.
begin;

-- Install the season helper required by the Voyager function below.
create or replace function public.pfp_activity_season(
  activity_started_at timestamptz,
  activity_geometry_geojson jsonb
)
returns text language sql immutable set search_path = public, extensions as $$
  with northern as (
    select public.pfp_activity_season(activity_started_at) as season,
      (activity_geometry_geojson #>> '{coordinates,0,1}')::double precision as latitude
  )
  select case when latitude < 0 then
    case season when 'winter' then 'summer' when 'spring' then 'fall'
      when 'summer' then 'winter' when 'fall' then 'spring' else null end
    else season end
  from northern;
$$;

create or replace function public.pfp_direct_credit_sport(p_type text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(lower(p_type) in ('walk','hike','run','trailrun','virtualrun','snowshoe','snowshoeing'), false);
$$;

alter table public.project_activities
  add column extra_credit_requested boolean not null default false;
alter table public.extra_credit_entries
  add column activity_id uuid unique references public.project_activities(id) on delete cascade;

create or replace function public.pfp_enforce_activity_credit_type()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.pfp_direct_credit_sport(new.sport_type) then
    new.distance_made_good := 0;
  else
    new.extra_credit_requested := false;
  end if;
  return new;
end;
$$;
create trigger project_activity_credit_type
before insert or update of sport_type,distance_made_good,extra_credit_requested on public.project_activities
for each row execute function public.pfp_enforce_activity_credit_type();

-- Activity and allocation commit or roll back together. One allocation per activity
-- makes repeated imports and description edits safe from double spending.
create or replace function public.pfp_sync_activity_extra_credit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('pfp-extra-credit',0));
  if new.extra_credit_requested and not public.pfp_direct_credit_sport(new.sport_type)
     and new.superseded_by_activity_id is null then
    if not exists(select 1 from auth.users where id=new.owner_user_id
      and lower(email)='rivermadsen23@gmail.com' and email_confirmed_at is not null) then
      raise exception 'Only the project owner can allocate Extra Credit.';
    end if;
    if new.pfp_type is null or new.pfp_type not in ('Voyager','Far Point Trail') then
      raise exception 'Choose a journey before applying Extra Credit.';
    end if;
    if new.corrected_distance is null or round(new.corrected_distance,3) <= 0 then
      raise exception 'A positive activity distance is required to apply Extra Credit.';
    end if;
    insert into public.extra_credit_entries(owner_user_id,kind,kilometers,occurred_on,description,destination,activity_id)
    values(new.owner_user_id,'transfer',round(new.corrected_distance,3),
      (coalesce(new.started_at,now()) at time zone 'UTC')::date,
      left(coalesce(new.name,'Activity') || ' - ' || new.sport_type || ' activity allocation',500),new.pfp_type,new.id)
    on conflict(activity_id) do update set
      owner_user_id=excluded.owner_user_id,kilometers=excluded.kilometers,
      occurred_on=excluded.occurred_on,description=excluded.description,destination=excluded.destination;
  else
    delete from public.extra_credit_entries where activity_id=new.id;
  end if;
  return new;
end;
$$;
create trigger project_activity_extra_credit
  after insert or update on public.project_activities
  for each row execute function public.pfp_sync_activity_extra_credit();

create or replace view public.extra_credit_ledger as
select id, kind, kilometers, occurred_on, description, destination, (activity_id is not null) as automatic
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
  and lower(a.sport_type) in ('walk', 'hike', 'run', 'trailrun', 'virtualrun', 'snowshoe', 'snowshoeing')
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
declare existing public.extra_credit_entries%rowtype;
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
  insert into public.extra_credit_entries(id,owner_user_id,kind,kilometers,occurred_on,description,destination)
    values (p_id,auth.uid(),p_kind,round(p_kilometers,3),p_occurred_on,trim(p_description),p_destination);
  return p_id;
end;
$$;
create or replace function public.pfp_remove_extra_credit(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare entry public.extra_credit_entries%rowtype;
begin
  if not exists (select 1 from auth.users where id = auth.uid()
    and lower(email) = 'rivermadsen23@gmail.com' and email_confirmed_at is not null) then
    raise exception 'Only the project owner can correct Extra Credit.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pfp-extra-credit',0));
  select * into entry from public.extra_credit_entries where id = p_id and owner_user_id = auth.uid();
  if not found then return; end if;
  if entry.activity_id is not null then
    raise exception 'Activity allocations are managed by reimporting the source activity.';
  end if;
  delete from public.extra_credit_entries where id = p_id;
end;
$$;

create or replace function public.pfp_offline_far_point_credit_km(
  p_owner uuid, p_geometry jsonb, p_started timestamptz, p_source text, p_source_id bigint,
  p_distance double precision
)
returns numeric language plpgsql stable set search_path = public, extensions as $$
declare
  line geometry;
  covered geometry;
  meters double precision;
  uncovered double precision;
begin
  line := public.pfp_activity_geometry_from_geojson(p_geometry);
  if line is null then return null; end if;
  meters := st_length(line::geography);
  if meters <= 0 then return 0; end if;
  select st_unaryunion(st_collect(st_buffer(a.activity_geometry::geography,15)::geometry))
  into covered from public.project_activities a
  where public.pfp_direct_credit_sport(a.sport_type)
    and a.owner_user_id = p_owner and a.pfp_type = 'Far Point Trail'
    and a.activity_geometry is not null and a.superseded_by_activity_id is null
    and a.started_at < p_started
    and not (a.source = p_source and a.source_activity_id = p_source_id);
  if covered is null then return round((p_distance/1000)::numeric,3); end if;
  uncovered := st_length(st_difference(line,covered)::geography);
  return round((p_distance * least(1, uncovered/meters)/1000)::numeric,3);
end;
$$;

create or replace function public.pfp_distance_made_good_km(
  new_geometry_geojson jsonb,
  new_started_at timestamptz,
  new_source text default 'strava',
  new_source_activity_id bigint default null,
  threshold_meters double precision default 15,
  new_distance_meters double precision default null
)
returns numeric
language plpgsql
stable
set search_path = public, extensions
as $$
declare
  new_line geometry;
  previous_buffer geometry;
  uncovered_line geometry;
  total_geometry_meters double precision;
  uncovered_geometry_meters double precision;
  trusted_total_meters double precision;
  threshold_degrees double precision;
  new_season text;
begin
  new_line := public.pfp_activity_geometry_from_geojson(new_geometry_geojson);
  new_season := public.pfp_activity_season(new_started_at, new_geometry_geojson);

  if new_line is null then
    return null;
  end if;

  if st_isempty(new_line) then
    return 0;
  end if;

  total_geometry_meters := st_length(new_line::geography);

  if total_geometry_meters = 0 then
    return 0;
  end if;

  trusted_total_meters := case
    when new_distance_meters is not null and new_distance_meters > 0
      then new_distance_meters
    else total_geometry_meters
  end;
  threshold_degrees := threshold_meters / 111320.0;

  with nearby_previous_lines as (
    select activity_geometry as line
    from public.project_activities
    where public.pfp_direct_credit_sport(sport_type) and pfp_type = 'Voyager'
      and activity_geometry is not null
      and activity_geometry && st_expand(new_line, threshold_degrees)
      and public.pfp_activity_season(started_at, geometry_geojson) = new_season
      and (
        new_started_at is null
        or started_at < new_started_at
      )
      and not (
        source = new_source
        and source_activity_id is not distinct from new_source_activity_id
      )
      and st_dwithin(activity_geometry::geography, new_line::geography, threshold_meters)
  )
  select st_unaryunion(
    st_collect(st_buffer(line::geography, threshold_meters)::geometry)
  )
  into previous_buffer
  from nearby_previous_lines;

  if previous_buffer is null or st_isempty(previous_buffer) then
    return round((trusted_total_meters / 1000)::numeric, 3);
  end if;

  uncovered_line := st_difference(new_line, previous_buffer);

  if uncovered_line is null or st_isempty(uncovered_line) then
    return 0;
  end if;

  uncovered_geometry_meters := st_length(uncovered_line::geography);

  return round(
    (
      trusted_total_meters
      * least(1, uncovered_geometry_meters / total_geometry_meters)
      / 1000
    )::numeric,
    3
  );
end;
$$;

commit;
