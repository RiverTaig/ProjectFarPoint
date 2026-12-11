-- Preserve full-credit precision and prevent double rounding from exceeding total distance.
begin;
create or replace function public.pfp_voyager_credited_km(
  total_km numeric, uncovered_fraction double precision
) returns numeric language sql immutable strict set search_path = '' as $$
  select case
    when total_km <= 0 then 0
    when uncovered_fraction >= 1 then total_km
    else least(total_km, round(total_km * greatest(0, least(1, uncovered_fraction))::numeric, 3))
  end;
$$;

create or replace function public.pfp_distance_made_good_km(
  new_geometry_geojson jsonb,new_started_at timestamptz,new_source text default 'strava',
  new_source_activity_id bigint default null,threshold_meters double precision default 15,
  new_distance_meters double precision default null
) returns numeric language plpgsql stable set search_path=public,extensions as $$
declare
  line geometry;
  analysis jsonb;
  meters double precision;
begin
  line:=public.pfp_activity_geometry_from_geojson(new_geometry_geojson);
  if line is null then return null; end if;
  meters:=st_length(line::geography);
  if meters=0 then return 0; end if;
  analysis:=public.pfp_voyager_overlap_analysis(new_geometry_geojson,new_started_at,new_source,new_source_activity_id,threshold_meters);
  return public.pfp_voyager_credited_km(
    case when new_distance_meters>0 then new_distance_meters::numeric / 1000 else meters::numeric / 1000 end,
    (analysis->>'uncoveredFraction')::double precision);
end;
$$;

create or replace function public.pfp_voyager_overlap_preview(activity_id uuid)
returns jsonb language plpgsql stable set search_path=public,extensions as $$
declare
  selected public.project_activities%rowtype;
  analysis jsonb;
  meters double precision;
begin
  select * into selected from public.project_activities where id=activity_id;
  if not found or selected.pfp_type<>'Voyager' then return null; end if;
  if not public.pfp_direct_credit_sport(selected.sport_type) then return jsonb_build_object('reason','sport'); end if;
  analysis:=public.pfp_voyager_overlap_analysis(selected.geometry_geojson,selected.started_at,selected.source,selected.source_activity_id,15);
  if analysis is null then return null; end if;
  meters:=case when selected.corrected_distance>0 then selected.corrected_distance::double precision*1000
    else st_length(public.pfp_activity_geometry_from_geojson(selected.geometry_geojson)::geography) end;
  return jsonb_build_object('geometry',analysis->'geometry','storedKilometers',selected.distance_made_good,
    'calculatedKilometers',public.pfp_voyager_credited_km(
      case when selected.corrected_distance>0 then selected.corrected_distance else meters::numeric / 1000 end,
      (analysis->>'uncoveredFraction')::double precision));
end;
$$;

-- Recalculate eligible active Voyager rows; only write values that actually change.
with recalculated as materialized (
  select a.id,public.pfp_distance_made_good_km(a.geometry_geojson,a.started_at,a.source,
    a.source_activity_id,15,a.corrected_distance::double precision*1000) as credit
  from public.project_activities a
  where a.pfp_type='Voyager' and public.pfp_direct_credit_sport(a.sport_type)
    and a.superseded_by_activity_id is null and a.geometry_geojson is not null
)
update public.project_activities a set distance_made_good=r.credit
from recalculated r where a.id=r.id and a.distance_made_good is distinct from r.credit;
notify pgrst,'reload schema';
commit;
