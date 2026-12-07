-- Repair older installations missing the two-argument season helper.
-- Does not recalculate or modify activities, credits, or ledger entries.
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

commit;
