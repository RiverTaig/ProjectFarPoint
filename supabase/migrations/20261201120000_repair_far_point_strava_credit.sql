-- Strava imports previously left Far Point Trail progress credit null.
-- Repair only missing credits, using the same lifetime overlap rules as offline walks.
begin;

update public.project_activities a
set distance_made_good = public.pfp_offline_far_point_credit_km(
  a.owner_user_id, a.geometry_geojson, a.started_at,
  a.source, a.source_activity_id, a.distance_meters::double precision
), updated_at = now()
where a.pfp_type = 'Far Point Trail'
  and a.source in ('strava', 'strava_route')
  and a.distance_made_good is null
  and a.superseded_by_activity_id is null
  and a.activity_geometry is not null;

commit;
