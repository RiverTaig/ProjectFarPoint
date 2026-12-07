import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { creditSummary } from '../src/creditLedger.ts';
import { activityTypes, earnsDirectCredit, importActivityType } from '../supabase/functions/_shared/activityTypes.ts';
const require=createRequire(join(tmpdir(),'pfp-geometry-db-test','package.json'));
const {PGlite}=require('@electric-sql/pglite');const {postgis}=require('@electric-sql/pglite-postgis');
const pg=new PGlite({extensions:{postgis}});
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const sql=name=>readFileSync(`supabase/migrations/${name}.sql`,'utf8');
try {
 assert.equal(importActivityType(undefined),'Walk');assert.throws(()=>importActivityType('Bike'));
 assert.deepEqual(activityTypes.filter(earnsDirectCredit),['Walk','Hike','Run','Snowshoe']);
 await pg.exec(`create extension postgis;create schema extensions;create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 insert into auth.users values('${owner}','rivermadsen23@gmail.com',now()),('${other}','other@example.com',now());
 create table project_activities(id uuid primary key default gen_random_uuid(),owner_user_id uuid,name text,
 pfp_type text,sport_type text,started_at timestamptz,corrected_distance numeric,distance_made_good numeric,
 superseded_by_activity_id uuid,geometry_geojson jsonb,activity_geometry geometry,source text,source_activity_id bigint);
 create function pfp_activity_geometry_from_geojson(g jsonb) returns geometry language sql immutable as $$select st_setsrid(st_geomfromgeojson(g),4326)$$;
`);
 const legacy=sql('20260620180000_distance_made_good_same_season');
 await pg.exec(legacy.slice(0,legacy.indexOf('$$;')+3));
 assert.equal((await pg.query("select to_regprocedure('public.pfp_activity_season(timestamptz,jsonb)') as helper")).rows[0].helper,null,'Start with the older production schema, not a stub');
 await pg.exec(sql('20261201140000_extra_credit_ledger'));
 await pg.exec(sql('20261201150000_automatic_repeat_credit'));
 await pg.exec(sql('20261206120000_activity_types_and_credit_advances'));
 const id=crypto.randomUUID();
 const insert=(sport,request,km=10,which=id)=>pg.query(`insert into project_activities(id,owner_user_id,name,pfp_type,sport_type,started_at,corrected_distance,distance_made_good,extra_credit_requested)
 values($1,$2,'Test route','Far Point Trail',$3,'2026-12-06', $4, $4,$5) returning distance_made_good`,[which,owner,sport,km,request]);
 const summary=async()=>creditSummary((await pg.query('select * from extra_credit_ledger')).rows);
 for(const sport of ['Kayak','Raft','Ski']){
  assert.equal(Number((await insert(sport,false,10,crypto.randomUUID())).rows[0].distance_made_good),0);
 }
 assert.equal((await summary()).earned,0,'Unsupported activities must not earn automatic repeat reserves');
 await insert('Kayak',true);
 assert.equal((await summary()).available,-10);assert.equal((await summary()).destinations['Far Point Trail'],10);
 await pg.query(`update project_activities set name='Updated name' where id=$1`,[id]);
 assert.equal((await summary()).available,-10,'Description edits do not double allocate');
 await pg.query(`insert into project_activities select * from project_activities where id=$1 on conflict(id) do update set corrected_distance=excluded.corrected_distance`,[id]);
 assert.equal((await summary()).available,-10,'Upsert retry does not double allocate');
 await pg.query(`update project_activities set corrected_distance=12,pfp_type='Voyager' where id=$1`,[id]);
 assert.equal((await summary()).available,-12);assert.equal((await summary()).destinations['Far Point Trail'],0);assert.equal((await summary()).destinations.Voyager,12);
 await pg.exec(`set role authenticated;set request.jwt.claim.sub='${owner}';`);
 const earn=async(km,entry=crypto.randomUUID())=>pg.query(`select pfp_record_extra_credit('treadmill',$1,'2026-12-06','Treadmill payback',null,$2)`,[km,entry]);
 const entry=crypto.randomUUID();await earn(5,entry);await earn(5,entry);assert.equal((await summary()).available,-7);
 await earn(8);assert.equal((await summary()).available,1);
 const linked=(await pg.query('select id from extra_credit_entries where activity_id=$1',[id])).rows[0].id;
 await assert.rejects(pg.query('select pfp_remove_extra_credit($1)',[linked]),/source activity/);
 await pg.query(`select pfp_record_extra_credit('transfer',3,'2026-12-06','Ski section','Voyager')`);
 assert.equal((await summary()).available,-2,'Manual transfers may also overdraw');
 await pg.query('select pfp_remove_extra_credit($1)',[entry]);assert.equal((await summary()).available,-7,'Corrections may leave a deficit');
 await pg.exec(`set request.jwt.claim.sub='${other}';`);await assert.rejects(earn(1),/Only the project owner/);
 await pg.exec('reset role');
 await assert.rejects(pg.query(`insert into project_activities(owner_user_id,name,pfp_type,sport_type,corrected_distance,extra_credit_requested)
 values($1,'Unauthorized transfer','Voyager','Raft',10,true)`,[other]),/Only the project owner/);
 await pg.query(`update project_activities set extra_credit_requested=false where id=$1`,[id]);assert.equal((await summary()).destinations.Voyager,3);
 await pg.query(`update project_activities set extra_credit_requested=true where id=$1`,[id]);
 await pg.query('delete from project_activities where id=$1',[id]);assert.equal((await summary()).destinations.Voyager,3,'Deleting source removes its allocation');
 for(const sport of ['Walk','Hike','Run','Snowshoe']){
  const row=(await insert(sport,true,2,crypto.randomUUID())).rows[0];assert.equal(Number(row.distance_made_good),2);
 }
 assert.equal((await pg.query('select count(*)::int as n from extra_credit_entries where activity_id is not null')).rows[0].n,0,'Foot activities cannot get both direct and transferred credit');
 const bad=crypto.randomUUID();await assert.rejects(insert('Raft',true,1000001,bad));
 assert.equal((await pg.query('select count(*)::int as n from project_activities where id=$1',[bad])).rows[0].n,0,'Allocation failure rolls back the activity');
 // A raft on the same track must not block a later walk on either journey.
 await pg.exec(`delete from project_activities;`);
 const geometry={type:'LineString',coordinates:[[-122.65,45.56],[-122.64,45.56]]};
 for(const path of ['Far Point Trail','Voyager']){
  await pg.query(`insert into project_activities(owner_user_id,name,pfp_type,sport_type,started_at,corrected_distance,distance_made_good,geometry_geojson,activity_geometry,source,source_activity_id)
   values($1,'Earlier raft',$2,'Raft','2026-12-05',1,0,$3::jsonb,st_geomfromgeojson($3::jsonb),'strava',123)`,[owner,path,geometry]);
  const result=path==='Voyager'
   ?await pg.query(`select pfp_distance_made_good_km($1,'2026-12-06','strava',999,15,1000) as km`,[geometry])
   :await pg.query(`select pfp_offline_far_point_credit_km($1,$2,'2026-12-06','strava',999,1000) as km`,[owner,geometry]);
  assert.equal(Number(result.rows[0].km),1,`${path}: raft must not consume walk credit`);
 }
 await pg.exec('drop function public.pfp_activity_season(timestamptz,jsonb)');
 await assert.rejects(pg.query(`select pfp_distance_made_good_km($1,'2026-12-06','strava',999,15,1000)`,[geometry]),/pfp_activity_season/);
 await pg.exec(sql('20261206140000_restore_voyager_season_helper'));
 assert.equal(Number((await pg.query(`select pfp_distance_made_good_km($1,'2026-12-06','strava',999,15,1000) as km`,[geometry])).rows[0].km),1);
 const seasons=(await pg.query(`select pfp_activity_season('2026-12-06','{"coordinates":[[0,45]]}') as north,
 pfp_activity_season('2026-12-06','{"coordinates":[[0,-45]]}') as south,
 pfp_activity_season(null,null) as missing`)).rows[0];
 assert.deepEqual(seasons,{north:'fall',south:'spring',missing:null});
 console.log('PASS: missing-helper failure reproduced; migration dependency and standalone repair restore Voyager calculation, hemisphere handling and null-date behavior.');
 console.log('PASS: type eligibility, zero non-foot direct/repeat credit, atomic allocation, idempotent retries, reallocation, negative balances, repayment, corrections, permissions, deletion and overlap eligibility.');
}finally{await pg.close();}
