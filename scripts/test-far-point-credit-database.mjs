// Isolated database only; does not access or modify Supabase.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(join(process.env.PFP_SQL_TEST_MODULE_ROOT ?? join(tmpdir(), 'pfp-geometry-db-test'), 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const { postgis } = require('@electric-sql/pglite-postgis');
const pg = new PGlite({ extensions: { postgis } });
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const geometry = { type:'LineString',coordinates:[[-122.65,45.56],[-122.64,45.56],[-122.63,45.56]] };
async function credit(sourceId=999) {
  return Number((await pg.query('select public.pfp_offline_far_point_credit_km($1,$2,$3,$4,$5,$6) as km',
    [owner,geometry,'2026-12-05T12:00:00Z','strava',sourceId,2000])).rows[0].km);
}
async function prior({ user=owner, path='Far Point Trail', started='2026-12-04', id=1, superseded=null, coordinates=geometry.coordinates }={}) {
  await pg.query(`insert into project_activities values ($1,$2,$3,'strava',$4,$5,st_setsrid(st_geomfromgeojson($6),4326))`,
    [user,path,started,id,superseded,JSON.stringify({type:'LineString',coordinates})]);
}
try {
  await pg.exec(`create extension postgis; create schema extensions;
    create table project_activities(owner_user_id uuid,pfp_type text,started_at timestamptz,
    source text,source_activity_id bigint,superseded_by_activity_id uuid,activity_geometry geometry);`);
  const helper = readFileSync('supabase/migrations/20260618131500_index_project_activity_geometry.sql','utf8');
  const hStart=helper.indexOf('create or replace function public.pfp_activity_geometry_from_geojson');
  await pg.exec(helper.slice(hStart,helper.indexOf('$$;',hStart)+3).replaceAll('extensions.geometry','public.geometry'));
  const original=readFileSync('supabase/migrations/20261115130000_offline_activity_processing.sql','utf8');
  const start=original.indexOf('create function public.pfp_offline_far_point_credit_km');
  await pg.exec(original.slice(start,original.indexOf('$$;',start)+3));
  // Inject the reported database error into the geography prefilter. Verify
  // that the old function fails, then the actual migration avoids that path.
  const args=(await pg.query(`select pg_get_function_arguments('st_dwithin(geography,geography,double precision,boolean)'::regprocedure) as args`)).rows[0].args;
  await pg.exec(`create or replace function public.st_dwithin(${args}) returns boolean
    language plpgsql immutable as $$ begin raise exception 'lwgeom_distance_spheroid returned negative!'; end; $$;`);
  await prior();
  await assert.rejects(credit(), /lwgeom_distance_spheroid returned negative/);
  await pg.exec(readFileSync('supabase/migrations/20261205120000_fix_far_point_distance_prefilter.sql','utf8'));
  assert.equal(await credit(),0,'Previously traveled route remains uncredited');
  await pg.exec('truncate project_activities');
  assert.equal(await credit(),2,'First route gets full credit');
  await prior({coordinates:[[-123.65,46.56],[-123.64,46.56]]});
  assert.equal(await credit(),2,'Distant buffer does not reduce credit');
  await prior({user:other});await prior({path:'Voyager'});await prior({started:'2026-12-06'});await prior({superseded:other});
  assert.equal(await credit(),2,'Other owners, Voyager, future and superseded routes are excluded');
  await prior({id:999});assert.equal(await credit(),2,'Reimport excludes its own track');
  await prior({id:2,coordinates:geometry.coordinates.slice(0,2)});
  const partial=await credit();assert.ok(partial>0.9&&partial<1.1,`Partial overlap gives about half credit: ${partial}`);
  await pg.exec('truncate project_activities');
  await prior({started:'2025-01-01',coordinates:[...geometry.coordinates].reverse()});
  assert.equal(await credit(),0,'Reverse direction and earlier seasons still count as lifetime repeats');
  console.log('PASS: injected reported error breaks old function; migration succeeds and preserves full, partial, repeated, reverse, owner, journey, date, supersession and reimport credit rules.');
} finally {await pg.close();}
