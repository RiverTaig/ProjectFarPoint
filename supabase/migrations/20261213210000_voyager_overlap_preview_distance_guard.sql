-- Avoid a redundant geography distance calculation that can prevent overlap previews.
-- Preserve the directional, seasonal, 15 m buffer, and 50 m minimum-repeat rules.
-- No stored activity distances or source geometries are changed.
begin;
create or replace function public.pfp_voyager_overlap_analysis(
  new_geometry_geojson jsonb, new_started_at timestamptz,
  new_source text, new_source_activity_id bigint, threshold_meters double precision default 15
) returns jsonb language plpgsql stable set search_path = public, extensions as $$
declare
  line geometry;
  result jsonb;
begin
  line := public.pfp_activity_geometry_from_geojson(new_geometry_geojson);
  if line is null then return null; end if;
  -- Remove sub-meter GPS detail before heading analysis, well below the 15 m buffer.
  line := st_simplify(line, 0.00001);
  -- Sixteen heading buckets keep work bounded. Matching buckets are at most two
  -- apart (45 degrees); opposite directions never share an exclusion buffer.
  -- Bounding boxes are the broad-phase filter. The buffered segment intersections
  -- below decide which traversals actually overlap. A geography ST_DWithin here
  -- is redundant and can fail on GPS linework with a spheroid distance error.
  with previous as materialized (
    select st_simplify(a.activity_geometry, 0.00001) as activity_geometry from public.project_activities a
    where public.pfp_direct_credit_sport(a.sport_type) and a.pfp_type='Voyager'
      and a.activity_geometry is not null
      and a.activity_geometry && st_expand(line,threshold_meters/111320.0)
      and public.pfp_activity_season(a.started_at,a.geometry_geojson)=public.pfp_activity_season(new_started_at,new_geometry_geojson)
      and (new_started_at is null or a.started_at<new_started_at)
      and not (a.source=new_source and a.source_activity_id is not distinct from new_source_activity_id)
  ), previous_segments as (
    select s.geom, mod(floor(st_azimuth(st_startpoint(s.geom)::geography,st_endpoint(s.geom)::geography)/(2*pi())*16+0.5)::integer,16) as heading
    from previous p cross join lateral st_dumpsegments(p.activity_geometry) s
    where st_length(s.geom::geography)>0
      and s.geom && st_expand(line,threshold_meters/111320.0)
  ), buffers as materialized (
    select heading,st_buffer(st_linemerge(st_collect(geom))::geography,threshold_meters)::geometry as geom
    from previous_segments group by heading
  ), matching_buffers as materialized (
    select h,st_unaryunion(st_collect(b.geom)) as geom
    from generate_series(0,15) h join buffers b on least(abs(h-b.heading),16-abs(h-b.heading))<=2 group by h
  ), segments as materialized (
    select s.path[1] as ordinal,s.geom,st_length(s.geom::geography) as meters,
      mod(floor(st_azimuth(st_startpoint(s.geom)::geography,st_endpoint(s.geom)::geography)/(2*pi())*16+0.5)::integer,16) as heading
    from st_dumpsegments(line) s where st_length(s.geom::geography)>0
  ), positioned as materialized (
    select *,coalesce(sum(meters) over(order by ordinal rows between unbounded preceding and 1 preceding),0) as offset_m
    from segments
  ), pieces as (
    select s.*,p.geom as piece from positioned s join matching_buffers b on b.h=s.heading
    cross join lateral st_dump(st_collectionextract(st_intersection(s.geom,b.geom),2)) p
    where s.geom && b.geom
  ), intervals as (
    select *,offset_m+meters*least(st_linelocatepoint(geom,st_startpoint(piece)),st_linelocatepoint(geom,st_endpoint(piece))) as lo,
      offset_m+meters*greatest(st_linelocatepoint(geom,st_startpoint(piece)),st_linelocatepoint(geom,st_endpoint(piece))) as hi
    from pieces
  ), boundaries as (
    select *,max(hi) over(order by lo,hi rows between unbounded preceding and 1 preceding) as previous_hi from intervals
  ), grouped as (
    select *,sum(case when previous_hi is null or lo>previous_hi+0.001 then 1 else 0 end) over(order by lo,hi) as grp from boundaries
  ), lengths as (
    select grp,max(hi)-min(lo) as meters from grouped group by grp
  ), retained as materialized (
    select g.* from grouped g join lengths l using(grp) where l.meters>=50
  )
  select jsonb_build_object('geometry',case when count(*)=0 then null else st_asgeojson(st_collect(piece))::jsonb end,
    'uncoveredFraction',case when (select sum(meters) from segments)>0
      then greatest(0,1-coalesce(sum(hi-lo),0)/(select sum(meters) from segments)) else 0 end)
  into result from retained;
  return result;
end;
$$;

notify pgrst,'reload schema';
commit;
