import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const dbStub=`let entries=[]; export const supabase={
 from(){ const q={select(){return q},order(){return q},async range(){return {data:entries,error:null}}};return q;},
 async rpc(name,p){window.lastCreditRequest=p;if(name==='pfp_remove_extra_credit') entries=entries.filter(e=>e.id!==p.p_id);
 else entries=[{id:p.p_id,kind:p.p_kind,kilometers:p.p_kilometers,occurred_on:p.p_occurred_on,description:p.p_description,destination:p.p_destination},...entries];return {data:p.p_id,error:null};}
};`;
const {outputFiles}=await build({stdin:{contents:`import React,{StrictMode,useState} from 'react';import{createRoot}from'react-dom/client';import{ExtraCreditCard,ExtraCreditManager,useCreditLedger}from'./src/ExtraCredit';function Test(){const ledger=useCreditLedger();const[open,setOpen]=useState(false);return <main style={{maxWidth:760,margin:'30px auto',padding:16}}><div className="journey-summary"><section className="summary-item"><span className="summary-kicker" style={{color:'#33c6ff'}}>Voyager</span><span className="summary-label">New Zealand to Spain</span><span className="summary-progress-text">1,824 km of 20,038 km</span><span className="summary-progress"><span className="summary-progress-fill summary-progress-voyager" style={{width:'9%'}}/></span></section><section className="summary-item"><span className="summary-kicker" style={{color:'#a6e031'}}>Far Point Trail</span><span className="summary-label">New Zealand to Spain</span><span className="summary-progress-text">2.039 km of 20,038 km</span><span className="summary-progress"/></section><ExtraCreditCard ledger={ledger} owner={true} onOpen={()=>setOpen(true)}/></div>{open&&<ExtraCreditManager ledger={ledger} owner={true} onClose={()=>setOpen(false)}/>}</main>}createRoot(document.getElementById('root')).render(<StrictMode><Test/></StrictMode>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',jsx:'automatic',plugins:[{name:'credit-test-db',setup(b){b.onResolve({filter:/supabaseClient$/},()=>({path:'credit-db',namespace:'credit-test'}));b.onLoad({filter:/.*/,namespace:'credit-test'},()=>({contents:dbStub,loader:'js'}));}}],loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}});
const css=readFileSync('src/styles.css','utf8')+readFileSync('src/extraCredit.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const open=page.getByRole('button',{name:'Manage Extra Credit'});await open.click();
  await page.getByLabel('Distance',{exact:true}).fill('10');await page.getByLabel('Notes / Strava reference').fill('Treadmill Strava record');
  await page.getByRole('button',{name:'Log distance',exact:true}).click();
  await page.getByText('Distance added to Extra Credit.').waitFor();
  assert.equal(await page.evaluate(()=>window.lastCreditRequest.p_kilometers),16.093);
  await page.getByLabel('Entry type').selectOption('transfer');await page.getByLabel('Distance',{exact:true}).fill('5');
  await page.getByLabel('Non-walking section / Strava reference').fill('River kayak segment');
  await page.getByRole('button',{name:'Transfer credit',exact:true}).click();
  await page.getByText('Transfer recorded. Journey progress has been updated.').waitFor();
  assert.equal(await page.locator('.credit-account-stats>div').first().innerText(),'Available\n11.093 km');
  await page.getByLabel('Distance',{exact:true}).fill('100');assert.equal(await page.getByRole('button',{name:'Transfer credit',exact:true}).isDisabled(),true);
  await page.getByLabel('Distance',{exact:true}).fill('');
  assert.equal(await page.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth),true,'no horizontal overflow in dialog');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no page overflow');
  await page.getByRole('button',{name:'Close Extra Credit'}).click();assert.equal(await open.evaluate(e=>document.activeElement===e),true,'restore focus');
  await open.click();await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  mkdirSync('artifacts',{recursive:true});await page.screenshot({path:`artifacts/extra-credit-${width}.png`,fullPage:true});
  await open.click();await page.screenshot({path:`artifacts/extra-credit-form-${width}.png`,fullPage:true});
  await page.close();console.log(`PASS: ${width}px - miles, transfer, insufficient balance, focus, Escape, no overflow or errors`);
 }
}finally{await browser.close();server.close();}
