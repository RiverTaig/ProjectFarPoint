// Isolated PostGIS diagnostic regression checks; uses the same temporary dependencies as test-offline-database.mjs.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const require = createRequire(join(process.env.PFP_SQL_TEST_MODULE_ROOT ?? join(tmpdir(), 'pfp-offline-db-test'), 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const { postgis } = require('@electric-sql/pglite-postgis');
const pg = new PGlite({ extensions: { postgis } });
const sql = name => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
const install = async (file, name) => {
  const match = sql(file).match(new RegExp('create or replace function public\\.' + name + '\\([\\s\\S]*?\\$\\$;','i'));
  assert.ok(match, name);
  await pg.exec(match[0]);
};
try {
  await pg.exec(`create schema extensions; create extension postgis with schema extensions;
    create table project_activities (
      id uuid primary key default gen_random_uuid(), pfp_type text, sport_type text,
      started_at timestamptz, source text default 'strava', source_activity_id bigint,
      geometry_geojson jsonb, activity_geometry extensions.geometry,
      corrected_distance numeric, distance_made_good numeric, superseded_by_activity_id uuid);`);
  await install('20260618131500_index_project_activity_geometry.sql','pfp_activity_geometry_from_geojson');
  await install('20260620180000_distance_made_good_same_season.sql','pfp_activity_season');
  const current = '20261206120000_activity_types_and_credit_advances.sql';
  await install(current,'pfp_activity_season');
  await install(current,'pfp_direct_credit_sport');
  await install(current,'pfp_distance_made_good_km');
  await pg.exec(sql('20261207120000_voyager_overlap_preview.sql'));
  await pg.exec(sql('20261207140000_voyager_minimum_overlap.sql'));
  await pg.exec(sql('20261207160000_voyager_directional_overlap.sql'));
  await pg.exec(sql('20261207180000_voyager_credit_precision.sql'));
  const add = async (sourceId, date, coordinates, sport = 'Walk') => {
    const geometry = JSON.stringify({ type: 'LineString', coordinates });
    return (await pg.query(`insert into project_activities(pfp_type,sport_type,started_at,source_activity_id,
      geometry_geojson,activity_geometry,corrected_distance,distance_made_good)
      values ('Voyager',$1,$2,$3,$4,public.pfp_activity_geometry_from_geojson($4),2,1) returning id`,
      [sport,date,sourceId,geometry])).rows[0].id;
  };
  const preview = async id => { const r=await pg.query('select public.pfp_voyager_overlap_preview($1) as result',[id]); assert.ok(r.rows[0], JSON.stringify(r)); return r.rows[0].result; };
  await add(1,'2026-06-01',[[0,40],[0.01,40]]);
  const partial = await add(2,'2026-06-02',[[0,40],[0.02,40]]);
  const result = await preview(partial);
  assert.ok(['LineString','MultiLineString'].includes(result.geometry.type));
  assert.ok(result.calculatedKilometers > 0.9 && result.calculatedKilometers < 1);
  const path = result.geometry.type === 'LineString' ? result.geometry.coordinates : result.geometry.coordinates[0];
  assert.ok(path.at(-1)[0] < 0.011);
  const repeated = await add(3,'2026-06-03',[[0,40],[0.02,40]]);
  assert.equal((await preview(repeated)).calculatedKilometers,0);
  const seasonal = await add(4,'2026-12-02',[[0,40],[0.02,40]]);
  assert.equal((await preview(seasonal)).geometry,null);
  assert.equal((await preview(seasonal)).calculatedKilometers,2);
  assert.equal((await preview(await add(5,'2026-12-03',[[0,40],[0.02,40]],'Kayaking'))).reason,'sport');
  assert.equal(await preview('11111111-1111-4111-8111-111111111111'),null);
  // Three separate street crossings are each ~30 m, even though their sum exceeds 50 m.
  await add(10,'2026-07-01',[[10,40],[10.02,40]]);
  await add(11,'2026-07-01',[[10,40.003],[10.02,40.003]]);
  await add(12,'2026-07-01',[[10,40.006],[10.02,40.006]]);
  const crossing = await add(13,'2026-07-02',[[10.01,39.999],[10.01,40.007]]);
  assert.equal((await preview(crossing)).geometry,null);
  assert.equal((await preview(crossing)).calculatedKilometers,2);
  const credit = async id => (await pg.query(`select public.pfp_distance_made_good_km(
    geometry_geojson,started_at,source,source_activity_id,15,corrected_distance::float8*1000) as km
    from project_activities where id=$1`,[id])).rows[0].km;
  assert.equal(Number(await credit(crossing)),2);
  assert.equal(Number(await credit(partial)),result.calculatedKilometers);
  // Dense GPS vertices form one continuous repeat longer than 50 m.
  await add(20,'2026-07-01',[[20,40],[20.0002,40],[20.0004,40],[20.0006,40],[20.0008,40],[20.001,40]]);
  const dense = await add(21,'2026-07-02',[[20,40],[20.0002,40],[20.0004,40],[20.0006,40],[20.0008,40],[20.001,40]]);
  assert.equal((await preview(dense)).calculatedKilometers,0);
  await pg.exec(sql('20261207160000_voyager_directional_overlap.sql'));
  assert.equal(Number((await pg.query('select distance_made_good from project_activities where id=$1',[crossing])).rows[0].distance_made_good),2);
  await add(30,'2026-07-01',[[30,40],[30.01,40]]);
  const reverse = await add(31,'2026-07-02',[[30.01,40],[30,40]]);
  assert.equal((await preview(reverse)).geometry,null);
  assert.equal(Number(await credit(reverse)),2);
  // Each traversal is measured separately even when it occupies exactly the same coordinates.
  const outback = await add(32,'2026-07-02',[[30,40],[30.01,40],[30,40]]);
  assert.equal(Number(await credit(outback)),1);
  assert.equal((await preview(outback)).calculatedKilometers,1);
  const bothRepeated = await add(33,'2026-07-03',[[30,40],[30.01,40],[30,40]]);
  assert.equal(Number(await credit(bothRepeated)),0);
  assert.equal(Number(await credit(repeated)),0);
  await pg.exec(sql('20261207160000_voyager_directional_overlap.sql'));
  assert.equal(Number((await pg.query('select distance_made_good from project_activities where id=$1',[reverse])).rows[0].distance_made_good),2);
  await pg.exec(sql('20261207180000_voyager_credit_precision.sql'));
  // Full credit preserves the 6.8445 km source distance rather than first rounding to 6.845.
  const precise = await add(40,'2026-07-02',[[40,40],[40.01,40]]);
  await pg.query('update project_activities set corrected_distance=6.8445, distance_made_good=6.845 where id=$1',[precise]);
  assert.equal(Number(await credit(precise)),6.8445);
  assert.equal((await preview(precise)).calculatedKilometers,6.8445);
  const capped = async (total,fraction) => Number((await pg.query('select public.pfp_voyager_credited_km($1,$2) as km',[total,fraction])).rows[0].km);
  assert.equal(await capped(6.8445,1),6.8445);
  assert.equal(await capped(6.8444,1),6.8444);
  assert.equal(await capped(6.8446,0.999999),6.8446);
  assert.equal(await capped(6.8445,0.5),3.422);
  assert.equal(await capped(6.8445,1.0000001),6.8445);
  assert.equal(await capped(6.8445,-0.00001),0);
  for(const total of [0,0.0004,1.4075,3.5236,6.8445,8.0407]) {
    for(const fraction of [0,0.5,0.9999,1]) {
      const amount=await capped(total,fraction);
      assert.ok(amount>=0 && amount<=total);
      const fmt=x=>x.toLocaleString('en-US',{maximumFractionDigits:2});
      assert.ok(Number(fmt(amount).replaceAll(',',''))<=Number(fmt(total).replaceAll(',','')));
    }
  }
  await pg.exec(sql('20261207180000_voyager_credit_precision.sql'));
  assert.equal(Number((await pg.query('select distance_made_good from project_activities where id=$1',[precise])).rows[0].distance_made_good),6.8445);
  await pg.exec(sql('20261207180000_voyager_credit_precision.sql'));
  assert.equal(Number(await credit(precise)),6.8445);
  const priorPreviews = (await pg.query('select id,public.pfp_voyager_overlap_preview(id) as preview,distance_made_good from project_activities order by id')).rows;
  // Simulate the production spheroid failure in the optional geography prefilter.
  // Buffered intersections must still identify repeats without that distance call.
  await pg.exec(`create function public.st_dwithin(extensions.geography,extensions.geography,double precision)
    returns boolean language plpgsql as $$begin raise exception 'lwgeom_distance_spheroid returned negative!'; end;$$;`);
  await install('20261207160000_voyager_directional_overlap.sql','pfp_voyager_overlap_analysis');
  await assert.rejects(preview(partial), /lwgeom_distance_spheroid/);
  await pg.exec(sql('20261213210000_voyager_overlap_preview_distance_guard.sql'));
  const fixedPreviews = (await pg.query('select id,public.pfp_voyager_overlap_preview(id) as preview,distance_made_good from project_activities order by id')).rows;
  assert.deepEqual(fixedPreviews, priorPreviews, 'previews and saved credits survive a failing geography-distance prefilter');
  await pg.exec(sql('20261213210000_voyager_overlap_preview_distance_guard.sql'));
  assert.equal((await preview(partial)).calculatedKilometers,result.calculatedKilometers);
  console.log('PASS: spheroid-error regression, unchanged overlap geometry and credited kilometers, migration replay');
  console.log('PASS exact full-credit precision, partial-credit bounds, double-rounding display, backfill/replay; reverse-direction credit, same-direction repeats, out-and-back traversal accounting; street crossings, connected dense repeats, recalculation, preview/calculator parity; partial/full overlap, later-route exclusion, seasonal credit, sport exclusion, missing activity');
} finally { await pg.close(); }
