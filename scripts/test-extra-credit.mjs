import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {creditSummary,equatorPaths,equatorKilometers} from '../src/creditLedger.ts';
const require=createRequire(join(tmpdir(),'pfp-geometry-db-test','package.json'));
const {PGlite}=require('@electric-sql/pglite');
const pg=new PGlite();
const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
try {
 await pg.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 insert into auth.users values('${owner}','rivermadsen23@gmail.com',now()),('${other}','other@example.com',now());
 grant usage on schema auth to anon,authenticated;`);
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261201140000_extra_credit_ledger.sql',import.meta.url),'utf8'));
 await pg.exec(`create table public.project_activities(
 id uuid primary key default gen_random_uuid(), owner_user_id uuid, name text,
 pfp_type text, sport_type text, started_at timestamptz, corrected_distance numeric,
 distance_made_good numeric, superseded_by_activity_id uuid);`);
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261201150000_automatic_repeat_credit.sql',import.meta.url),'utf8'));
 await pg.exec(`set role authenticated; set request.jwt.claim.sub='${owner}';`);
 const add=(kind,km,dest=null,id=crypto.randomUUID())=>pg.query('select pfp_record_extra_credit($1,$2,$3,$4,$5,$6)',[kind,km,'2026-12-01','Documented session',dest,id]);
 const id=crypto.randomUUID();
 await add('treadmill',16.093,null,id); await add('treadmill',16.093,null,id);
 await add('opening',100); await add('repeat',5);
 await add('transfer',40,'Voyager'); await add('transfer',20,'Far Point Trail');
 let entries=(await pg.query('select * from extra_credit_entries')).rows;
 assert.equal(entries.length,5,'retry must be idempotent');
 const totals=creditSummary(entries);assert.equal(totals.earned,121.093);assert.equal(totals.transferred,60);assert.equal(totals.available,61.093);
 assert.deepEqual(totals.destinations,{Voyager:40,'Far Point Trail':20});
 await assert.rejects(add('transfer',62,'Voyager'),/Insufficient/);
 await assert.rejects(add('transfer',1,null),/check constraint/);
 await assert.rejects(add('repeat',0),/check constraint/);
 await assert.rejects(pg.query('delete from extra_credit_entries where id=$1',[id]),/permission denied/);
 const opening=entries.find(x=>x.kind==='opening');
 await assert.rejects(pg.query('select pfp_remove_extra_credit($1)',[opening.id]),/Remove the related transfers/);
 const transfer=entries.find(x=>x.kind==='transfer'&&x.destination==='Voyager');
 await pg.query('select pfp_remove_extra_credit($1)',[transfer.id]);
 assert.equal(creditSummary((await pg.query('select * from extra_credit_entries')).rows).available,101.093);
 await pg.exec(`set request.jwt.claim.sub='${other}';`);
 await assert.rejects(add('treadmill',1),/Only the project owner/);
 await assert.rejects(pg.query('select pfp_remove_extra_credit($1)',[id]),/Only the project owner/);
 await pg.exec('set role anon');
 assert.equal((await pg.query('select * from extra_credit_entries')).rows.length,4);
 await assert.rejects(add('treadmill',1),/permission denied/);
 await pg.exec(`reset role;
 insert into project_activities(owner_user_id,name,pfp_type,sport_type,started_at,corrected_distance,distance_made_good)
 values ('${owner}','Repeat','Voyager','Walk',now(),10,3),
 ('${owner}','Season eligible','Voyager','Hike',now(),10,10),
 ('${owner}','Unprocessed','Voyager','Walk',now(),10,null),
 ('${owner}','Kayak','Voyager','Kayaking',now(),10,0),
 ('${other}','Other owner','Voyager','Walk',now(),10,0),
 ('${owner}','Trail repeat','Far Point Trail','Hike',now(),5,2);
 set role anon;`);
 let automatic=(await pg.query('select * from extra_credit_ledger where automatic')).rows;
 assert.equal(automatic.length,2);
 assert.equal(creditSummary(automatic).earned,10);
 assert.equal((await pg.query('select * from extra_credit_ledger where automatic')).rows.length,2,'refresh does not duplicate credit');
 await pg.exec(`set role authenticated; set request.jwt.claim.sub='${owner}';`);
 await add('transfer',110,'Voyager'); // 101.093 manual + 10 automatic
 await assert.rejects(add('transfer',2,'Voyager'),/Insufficient/);
 await pg.exec(`reset role; update project_activities set distance_made_good=5 where name='Repeat';`);
 assert.equal(creditSummary((await pg.query('select * from extra_credit_ledger where automatic')).rows).earned,8);
 await pg.exec(`update project_activities set superseded_by_activity_id=gen_random_uuid() where name='Repeat';`);
 assert.equal(creditSummary((await pg.query('select * from extra_credit_ledger where automatic')).rows).earned,3);
 await pg.exec(`delete from project_activities where name='Trail repeat';`);
 assert.equal((await pg.query('select * from extra_credit_ledger where automatic')).rows.length,0);
 console.log('PASS: automatic historical/future repeats, seasonal credit, null exclusion, owner/sport filtering, corrections, supersession, deletion and transfer validation');
 console.log('PASS: durable earning, transfers, idempotent retries, overspend protection, correction rules and public/owner permissions');
 for(const [start,end] of [[0,equatorKilometers],[0,10],[100,6000],[19000,22000],[21000,30000]]){
  const paths=equatorPaths(start,end);
  for(const path of paths)for(let i=1;i<path.length;i++)assert.ok(Math.abs(path[i][0]-path[i-1][0])<=1.01);
  assert.ok(paths.flat().every(([x,y])=>x>=-180&&x<=180&&y===0));
 }
 assert.equal(equatorPaths(0,equatorKilometers).length,2);
 assert.deepEqual(equatorPaths(0,0),[]);
 console.log('PASS: equator follows earned/available distance and splits cleanly at date line');
} finally { await pg.close(); }
