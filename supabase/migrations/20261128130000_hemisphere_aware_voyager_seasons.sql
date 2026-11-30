-- Seasons use the activity start latitude; the equator uses northern seasons.
-- Existing UTC date cutoffs are retained. The one-argument helper stays compatible.
begin;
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
    where pfp_type = 'Voyager'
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

create or replace function public.pfp_complete_offline_request(p_request uuid, p_token uuid, p_geometry jsonb)
returns jsonb language plpgsql set search_path = public, extensions as $$
declare
  r public.offline_activity_requests%rowtype;
  t public.trails%rowtype;
  line geometry;
  meters double precision;
  activity_id uuid;
  later record;
  credit numeric;
begin
  -- All offline completions serialize progress calculation as well as inserts.
  perform pg_advisory_xact_lock(hashtextextended('pfp-offline-progress',0));
  select * into r from public.offline_activity_requests where id = p_request for update;
  if not found then raise exception 'Offline request not found.'; end if;
  if r.status = 'completed' then return public.pfp_offline_request_result(r.id,'already_processed'); end if;
  if r.status <> 'processing' or r.processing_token is distinct from p_token or p_token is null then
    raise exception 'Offline request processing claim has expired or changed.';
  end if;
  select * into t from public.trails where id = r.trail_id;
  line := public.pfp_activity_geometry_from_geojson(p_geometry);
  if line is null or st_isempty(line) or not st_isvalid(line) or st_npoints(line) < 2 then
    raise exception 'Invalid extracted trail geometry.';
  end if;
  if st_xmin(box3d(line)) < -180 or st_xmax(box3d(line)) > 180
    or st_ymin(box3d(line)) < -90 or st_ymax(box3d(line)) > 90 then
    raise exception 'Extracted geometry exceeds WGS84 coordinate bounds.';
  end if;
  -- Spherical snap distances match the shared extractor; hiking length below
  -- uses PostGIS spheroidal geography for authoritative stored distance.
  if st_distance(st_startpoint(line)::geography,
      st_setsrid(st_makepoint(r.start_longitude::float8,r.start_latitude::float8),4326)::geography,false) > t.snap_tolerance_meters
    or st_distance(st_endpoint(line)::geography,
      st_setsrid(st_makepoint(r.end_longitude::float8,r.end_latitude::float8),4326)::geography,false) > t.snap_tolerance_meters then
    raise exception 'Extracted endpoints exceed the trail snapping tolerance.';
  end if;
  meters := st_length(line::geography);
  if not (meters > 0 and meters < 'Infinity'::float8) then raise exception 'Invalid trail distance.'; end if;

  insert into public.project_activities (
    owner_user_id, source, source_activity_id, offline_request_id, trail_version_id,
    name, sport_type, started_at, distance_meters, corrected_distance,
    trail_name, pfp_type, text_description, geometry_geojson,
    geometry_simplified_low, geometry_simplified_medium, geometry_simplified_high
  ) values (
    r.owner_user_id,'offline',r.source_activity_id,r.id,r.trail_version_id,
    t.name || ' - ' || to_char(r.started_at at time zone r.trail_timezone,'YYYY-MM-DD') || ' (offline)',
    'Hike',r.started_at,meters,round((meters/1000)::numeric,3),t.name,r.applies_to,
    'Reported by satellite message; path reconstructed from registered trail geometry.',
    p_geometry,p_geometry,p_geometry,p_geometry
  ) returning id into activity_id;

  -- Recompute the inserted hike and affected later credits so late reports
  -- don't count the same geometry twice. Preserve Voyager's existing function
  -- with hemisphere-aware seasons. Equal-time behavior remains unchanged.
  for later in select a.* from public.project_activities a
    where a.pfp_type = r.applies_to and a.started_at >= r.started_at
      and a.superseded_by_activity_id is null
      and a.activity_geometry is not null
      and ((r.applies_to = 'Voyager' and public.pfp_activity_season(a.started_at, a.geometry_geojson) = public.pfp_activity_season(r.started_at, p_geometry))
        or (r.applies_to = 'Far Point Trail' and a.owner_user_id = r.owner_user_id))
    order by a.started_at,a.id
  loop
    if r.applies_to = 'Voyager' then
      credit := public.pfp_distance_made_good_km(later.geometry_geojson,later.started_at,
        later.source,later.source_activity_id,15,later.distance_meters::float8);
    else
      credit := public.pfp_offline_far_point_credit_km(later.owner_user_id,later.geometry_geojson,
        later.started_at,later.source,later.source_activity_id,later.distance_meters::float8);
    end if;
    update public.project_activities set distance_made_good = credit, updated_at = now() where id = later.id;
  end loop;
  update public.offline_activity_requests set status = 'completed', result_activity_id = activity_id,
    completed_at = now(), updated_at = now(), processing_token = null, error_details = null
  where id = r.id;
  return public.pfp_offline_request_result(r.id,'completed');
end;
$$;

-- Recalculate Voyager credit from existing tracks using the corrected season rule.
-- Preserve text, images, IDs, full geometry, and Far Point Trail credit.
update public.project_activities as activity
set distance_made_good = public.pfp_distance_made_good_km(
  activity.geometry_geojson, activity.started_at, activity.source,
  activity.source_activity_id, 15, activity.distance_meters::double precision
)
where activity.pfp_type = 'Voyager'
  and activity.activity_geometry is not null
  and activity.superseded_by_activity_id is null;

commit;
