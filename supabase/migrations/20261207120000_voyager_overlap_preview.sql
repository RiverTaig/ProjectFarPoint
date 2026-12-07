-- Read-only diagnostic: keep candidate selection identical to pfp_distance_made_good_km.
create or replace function public.pfp_voyager_overlap_preview(activity_id uuid)
returns jsonb
language plpgsql stable
set search_path = public, extensions
as $$
declare
  selected public.project_activities%rowtype;
  new_line geometry;
  previous_buffer geometry;
  excluded geometry;
begin
  select * into selected from public.project_activities where id = activity_id;
  if not found or selected.pfp_type <> 'Voyager' then return null; end if;
  if not public.pfp_direct_credit_sport(selected.sport_type) then
    return jsonb_build_object('reason', 'sport');
  end if;
  new_line := public.pfp_activity_geometry_from_geojson(selected.geometry_geojson);
  if new_line is null or st_isempty(new_line) then return null; end if;
  select st_unaryunion(st_collect(st_buffer(activity_geometry::geography, 15)::geometry))
  into previous_buffer
  from public.project_activities
  where public.pfp_direct_credit_sport(sport_type) and pfp_type = 'Voyager'
    and activity_geometry is not null
    and activity_geometry && st_expand(new_line, 15 / 111320.0)
    and public.pfp_activity_season(started_at, geometry_geojson) =
      public.pfp_activity_season(selected.started_at, selected.geometry_geojson)
    and (selected.started_at is null or started_at < selected.started_at)
    and not (source = selected.source and source_activity_id is not distinct from selected.source_activity_id)
    and st_dwithin(activity_geometry::geography, new_line::geography, 15);
  excluded := case when previous_buffer is null then null
    else st_collectionextract(st_intersection(new_line, previous_buffer), 2) end;
  return jsonb_build_object(
    'geometry', case when excluded is null or st_isempty(excluded) then null
      else st_asgeojson(excluded)::jsonb end,
    'calculatedKilometers', public.pfp_distance_made_good_km(
      selected.geometry_geojson, selected.started_at, selected.source,
      selected.source_activity_id, 15, selected.corrected_distance::double precision * 1000),
    'storedKilometers', selected.distance_made_good);
end;
$$;
