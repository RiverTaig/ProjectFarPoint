-- Avoid the geography ST_DWithin failure: lwgeom_distance_spheroid returned negative.
-- Compare all earlier eligible Far Point Trail buffers instead. Distant buffers
-- cannot subtract from this track; the 15 m lifetime overlap rule is unchanged.
-- No existing activities or credits are updated. CREATE OR REPLACE preserves grants.
begin;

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
  where a.owner_user_id = p_owner and a.pfp_type = 'Far Point Trail'
    and a.activity_geometry is not null and a.superseded_by_activity_id is null
    and a.started_at < p_started
    and not (a.source = p_source and a.source_activity_id = p_source_id);
  if covered is null then return round((p_distance/1000)::numeric,3); end if;
  uncovered := st_length(st_difference(line,covered)::geography);
  return round((p_distance * least(1, uncovered/meters)/1000)::numeric,3);
end;
$$;

commit;
