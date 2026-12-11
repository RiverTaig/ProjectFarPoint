import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const dbStub=`let entries=[{id:'automatic-repeat',kind:'repeat',kilometers:7,occurred_on:'2026-12-01',description:'Imported repeated walk',destination:null,automatic:true}]; export const supabase={
 from(){ const q={select(){return q},order(){return q},async range(){return {data:entries,error:null}}};return q;},
 async rpc(name,p){window.lastCreditRequest=p;if(name==='pfp_remove_extra_credit') entries=entries.filter(e=>e.id!==p.p_id);
 else entries=[{id:p.p_id,kind:p.p_kind,kilometers:p.p_kilometers,occurred_on:p.p_occurred_on,description:p.p_description,destination:p.p_destination},...entries];return {data:p.p_id,error:null};}
};`;
const mainSource=readFileSync('src/main.tsx','utf8');
const journeySummary=mainSource.slice(mainSource.indexOf('type JourneySummaryProps ='),mainSource.indexOf('function CharityPanel()'));
const {outputFiles}=await build({stdin:{contents:`import React,{StrictMode,useState} from 'react';
import{createRoot}from'react-dom/client';
import{ExtraCreditLink,ExtraCreditManager,useCreditLedger}from'./src/ExtraCredit';
const halfJourneyKilometers=20038;
const formatKilometers=(km)=>km.toLocaleString(undefined,{maximumFractionDigits:3})+' km';
const formatPercent=(pct)=>pct.toFixed(1)+'%';
${journeySummary}
function Test(){const ledger=useCreditLedger();const[open,setOpen]=useState(false);return <main style={{maxWidth:1600,margin:'30px auto',padding:16}}><JourneySummary progress={{Voyager:20.3,'Far Point Trail':2.04}} creditLedger={ledger} onCreditOpen={()=>setOpen(true)}/>{open&&<ExtraCreditManager ledger={ledger} owner={!location.search.includes('viewer')} onClose={()=>setOpen(false)}/>}</main>}
createRoot(document.getElementById('root')).render(<StrictMode><Test/></StrictMode>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',jsx:'automatic',plugins:[{name:'credit-test-db',setup(b){b.onResolve({filter:/supabaseClient$/},()=>({path:'credit-db',namespace:'credit-test'}));b.onLoad({filter:/.*/,namespace:'credit-test'},()=>({contents:dbStub,loader:'js'}));}}],loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}});
const css=readFileSync('src/styles.css','utf8')+readFileSync('src/extraCredit.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const open=page.getByRole('button',{name:'View extra-credit for Voyager'});
  await page.getByRole('button',{name:'View extra-credit for Far Point Trail'}).click();
  await page.getByRole('heading',{name:'Extra Credit',exact:true}).waitFor();
  await page.getByRole('button',{name:'Close Extra Credit'}).click();
  await open.click();
  assert.equal(await page.locator('.credit-history li').count(),0,'automatic activity history is not rendered');
  assert.equal(await page.getByLabel('Entry type').locator('option[value=repeat]').count(),0);
  assert.equal(await page.getByLabel('Unit').inputValue(),'km','kilometers are the default');
  await page.getByLabel('Unit').selectOption('mi');
  await page.getByLabel('Distance',{exact:true}).fill('10');await page.getByLabel('Notes / Strava reference').fill('Treadmill Strava record');
  await page.getByRole('button',{name:'Log distance',exact:true}).click();
  await page.getByText('Distance added to Extra Credit.').waitFor();
  assert.equal(await page.evaluate(()=>window.lastCreditRequest.p_kilometers),16.093);
  const stats=page.locator('.credit-account-stats');
  assert.match(await stats.innerText(),/Treadmill logged\s+16\.093 km/);
  assert.match(await stats.innerText(),/Allocated to Far Point Trail\s+0 km/);
  await page.getByLabel('Entry type').selectOption('transfer');await page.getByLabel('Distance',{exact:true}).fill('5');
  await page.getByLabel('Non-walking section / Strava reference').fill('River kayak segment');
  await page.getByRole('button',{name:'Transfer credit',exact:true}).click();
  await page.getByText('Transfer recorded. Journey progress has been updated.').waitFor();
  assert.equal(await page.locator('.credit-account-stats>div').first().innerText(),'Available\n18.093 km');
  assert.match(await stats.innerText(),/Allocated to Voyager\s+5 km/);
  await page.getByLabel('Distance',{exact:true}).fill('100');assert.equal(await page.getByRole('button',{name:'Transfer credit',exact:true}).isDisabled(),false);
  await page.getByLabel('Non-walking section / Strava reference').fill('Ski advance');
  await page.getByRole('button',{name:'Transfer credit',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.credit-account-stats>div').innerText==='Available\n-81.907 km');
  await page.getByLabel('Entry type').selectOption('treadmill');
  assert.equal(await page.getByLabel('Unit').inputValue(),'km','switching back to treadmill defaults to kilometers');
  await page.getByLabel('Distance',{exact:true}).fill('10');
  await page.getByLabel('Notes / Strava reference').fill('Pay back advance');
  await page.getByRole('button',{name:'Log distance',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.credit-account-stats>div').innerText==='Available\n-71.907 km');
  await page.getByLabel('Distance',{exact:true}).fill('');
  await page.getByText('Manage recorded entries',{exact:true}).click();
  assert.equal(await page.locator('.credit-history li').count(),4,'owner can manage manual entries without automatic activity list');
  await page.getByText('Manage recorded entries',{exact:true}).click();
  assert.equal(await page.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth),true,'no horizontal overflow in dialog');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no page overflow');
  await page.getByRole('button',{name:'Close Extra Credit'}).click();assert.equal(await open.evaluate(e=>document.activeElement===e),true,'restore focus');
  await open.click();await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  mkdirSync('artifacts',{recursive:true});await page.screenshot({path:`artifacts/extra-credit-${width}.png`,fullPage:true});
  await open.click();await page.screenshot({path:`artifacts/extra-credit-form-${width}.png`,fullPage:true});
  await page.goto(`http://127.0.0.1:${server.address().port}/?viewer`);
  await page.getByRole('button',{name:'View extra-credit for Far Point Trail'}).click();
  await page.getByText('Allocated to Voyager',{exact:true}).waitFor();
  assert.equal(await page.locator('.credit-account-stats>div').count(),6);
  assert.equal(await page.locator('.credit-form').count(),0,'visitors can view totals without owner controls');
  assert.equal(await page.locator('.credit-history').count(),0,'no activity history for visitors');
  assert.equal(await page.locator('.credit-owner-entries').count(),0,'no owner instructions for visitors');
  await page.getByText('A repeated segment, illustrated',{exact:true}).waitFor();
  assert.equal(await page.locator('.credit-repeat-example svg').count(),2);
  assert.equal(await page.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth),true,'public explanation and diagram fit narrow screens');
  await page.screenshot({path:`artifacts/extra-credit-explanation-${width}.png`,fullPage:true});
  await page.close();console.log(`PASS: ${width}px - miles, transfer, negative balance and repayment, focus, Escape, no overflow or errors`);
 }
}finally{await browser.close();server.close();}
