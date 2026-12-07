-- Short, isolated crossings retain Voyager credit. Far Point Trail is unchanged.
begin;
create or replace function public.pfp_voyager_excluded_geometry(
  new_geometry_geojson jsonb, new_started_at timestamptz,
  new_source text, new_source_activity_id bigint, threshold_meters double precision default 15
) returns extensions.geometry language plpgsql stable
set search_path = public, extensions as $$
declare
  new_line geometry;
  previous_buffer geometry;
  excluded geometry;
begin
  new_line := public.pfp_activity_geometry_from_geojson(new_geometry_geojson);
  if new_line is null or st_isempty(new_line) then return null; end if;
  select st_unaryunion(st_collect(st_buffer(activity_geometry::geography, threshold_meters)::geometry))
  into previous_buffer from public.project_activities
  where public.pfp_direct_credit_sport(sport_type) and pfp_type = 'Voyager'
    and activity_geometry is not null
    and activity_geometry && st_expand(new_line, threshold_meters / 111320.0)
    and public.pfp_activity_season(started_at, geometry_geojson) =
      public.pfp_activity_season(new_started_at, new_geometry_geojson)
    and (new_started_at is null or started_at < new_started_at)
    and not (source = new_source and source_activity_id is not distinct from new_source_activity_id)
    and st_dwithin(activity_geometry::geography, new_line::geography, threshold_meters);
  if previous_buffer is null then return null; end if;
  -- Merge adjacent pieces before measuring: a GPS vertex must not split a repeat.
  select st_collect(piece.geom) into excluded
  from st_dump(st_linemerge(st_collectionextract(st_intersection(new_line, previous_buffer), 2))) piece
  where st_length(piece.geom::geography) >= 50;
  return excluded;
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

  previous_buffer := public.pfp_voyager_excluded_geometry(
    new_geometry_geojson, new_started_at, new_source, new_source_activity_id, threshold_meters);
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

create or replace function public.pfp_voyager_overlap_preview(activity_id uuid)
returns jsonb language plpgsql stable set search_path = public, extensions as $$
declare
  selected public.project_activities%rowtype;
  line geometry;
  excluded geometry;
  total_meters double precision;
  trusted_meters double precision;
  calculated numeric;
begin
  select * into selected from public.project_activities where id = activity_id;
  if not found or selected.pfp_type <> 'Voyager' then return null; end if;
  if not public.pfp_direct_credit_sport(selected.sport_type) then
    return jsonb_build_object('reason', 'sport');
  end if;
  line := public.pfp_activity_geometry_from_geojson(selected.geometry_geojson);
  if line is null or st_isempty(line) then return null; end if;
  excluded := public.pfp_voyager_excluded_geometry(selected.geometry_geojson,
    selected.started_at, selected.source, selected.source_activity_id, 15);
  total_meters := st_length(line::geography);
  trusted_meters := case when selected.corrected_distance > 0
    then selected.corrected_distance::double precision * 1000 else total_meters end;
  calculated := case when total_meters = 0 then 0
    when excluded is null or st_isempty(excluded) then round((trusted_meters / 1000)::numeric, 3)
    else round((trusted_meters * least(1, st_length(st_difference(line, excluded)::geography) / total_meters) / 1000)::numeric, 3) end;
  return jsonb_build_object('geometry', case when excluded is null or st_isempty(excluded)
    then null else st_asgeojson(excluded)::jsonb end,
    'calculatedKilometers', calculated, 'storedKilometers', selected.distance_made_good);
end;
$$;

-- Refresh existing active, eligible Voyager credit using the same rule as future imports.
update public.project_activities a
set distance_made_good = public.pfp_distance_made_good_km(
  a.geometry_geojson, a.started_at, a.source, a.source_activity_id, 15,
  a.corrected_distance::double precision * 1000)
where a.pfp_type = 'Voyager' and public.pfp_direct_credit_sport(a.sport_type)
  and a.superseded_by_activity_id is null and a.geometry_geojson is not null;
notify pgrst, 'reload schema';
commit;
