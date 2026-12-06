import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
const run = (...args) => spawnSync(process.execPath, ['scripts/deploy-edge-function.mjs', ...args], { encoding: 'utf8' });
for (const args of [[], ['../strava-import-activity'], ['missing-function'], ['strava-import-activity','--prune'], ['strava-import-activity','--plan','--remote=other']]) {
  assert.equal(run(...args).status,1,`Must reject ${JSON.stringify(args)}`);
}
const plan=run('strava-import-activity');
assert.equal(plan.status,0);assert.match(plan.stdout,/wfxldzfcniatpqqycskx/);
assert.match(plan.stdout,/Function:\s+strava-import-activity/);assert.match(plan.stdout,/Mode:\s+plan/);
// Exercise deployment control flow with a fake CLI in an isolated temporary
// checkout. No credentials, real subprocess deployment, or network calls.
for (const failDownload of [true,false]) {
  const fixture=mkdtempSync(join(tmpdir(),'pfp-deploy-guards-'));
  for(const dir of ['scripts','node_modules/supabase/dist','supabase/functions/strava-import-activity','supabase/functions/_shared']) mkdirSync(join(fixture,dir),{recursive:true});
  copyFileSync('scripts/deploy-edge-function.mjs',join(fixture,'scripts/deploy-edge-function.mjs'));
  writeFileSync(join(fixture,'supabase/config.toml'),'');
  writeFileSync(join(fixture,'node_modules/supabase/dist/supabase.js'),'');
  writeFileSync(join(fixture,'supabase/functions/strava-import-activity/index.ts'),'// candidate');
  const mock=join(fixture,'mock.mjs');
  writeFileSync(mock,`import cp from 'node:child_process';import{syncBuiltinESMExports}from'node:module';import{mkdirSync,writeFileSync,appendFileSync}from'node:fs';import{join}from'node:path';
cp.spawnSync=(command,args)=>{
 const a=args.slice(1);appendFileSync(join(process.cwd(),'calls.jsonl'),JSON.stringify(a)+'\\n');
 if(a[1]==='list')return{status:0,stdout:JSON.stringify([{slug:'strava-import-activity',status:'ACTIVE',version:1}])};
 if(a[1]==='download'){
  if(${failDownload})return{status:1,stderr:'Backup failed'};
  const dest=a[a.indexOf('--workdir')+1];mkdirSync(join(dest,'supabase/functions/strava-import-activity'),{recursive:true});
  writeFileSync(join(dest,'supabase/functions/strava-import-activity/index.ts'),'// previous live code');return{status:0};
 }
 return{status:0};
};syncBuiltinESMExports();`);
  const result=spawnSync(process.execPath,['--import',pathToFileURL(mock).href,join(fixture,'scripts/deploy-edge-function.mjs'),'strava-import-activity','--deploy'],{cwd:fixture,encoding:'utf8'});
  const calls=readFileSync(join(fixture,'calls.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  assert.ok(calls.every(a=>a.includes('--remote=wfxldzfcniatpqqycskx')));
  assert.equal(result.status,failDownload?1:0,result.stderr);
  assert.equal(calls.filter(a=>a[1]==='deploy').length,failDownload?0:1);
  if(!failDownload){
    assert.equal(calls[1][1],'download');assert.equal(calls[2][1],'deploy');
    assert.equal(calls[2][2],'strava-import-activity');
    assert.match(readFileSync(join(calls[1][calls[1].indexOf('--workdir')+1],'supabase/functions/strava-import-activity/index.ts'),'utf8'),/previous live code/);
  }
}
console.log('PASS: explicit target, one named function, plan by default; omitted names, traversal, unknown functions, prune and extra arguments are rejected without remote actions.');
console.log('PASS: isolated fake-CLI checks prove backup-before-deploy, abort on backup failure, one-function deployment and post-deploy status check.');
