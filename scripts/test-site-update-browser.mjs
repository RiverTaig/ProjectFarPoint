import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const {chromium}=createRequire(join(tmpdir(),'pfp-browser-test','package.json'))('playwright');
const current=readFileSync('src/siteVersion.ts','utf8').match(/'([0-9-]+)'/)[1];
const newer='991231-2358', newest='991231-2359';
const {outputFiles}=await build({stdin:{contents:`import React,{StrictMode} from 'react';import{createRoot}from'react-dom/client';import SiteUpdateNotice from './src/SiteUpdateNotice';createRoot(document.getElementById('root')).render(<StrictMode><input aria-label='Activity draft' defaultValue='Unsaved activity'/><SiteUpdateNotice/></StrictMode>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'},define:{'import.meta.env.BASE_URL':'"/"'}});
const css=readFileSync('src/siteUpdateNotice.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><style>body{background:#020611}${css}</style><div id='root'></div><script src='/app.js'></script>`)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:800}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{const now=Date.now;window.checkTimeOffset=0;Date.now=()=>now()+window.checkTimeOffset;});
  let version=current, status=200, calls=0;
  await page.route('**/site-version.json?*',route=>{calls++;assert.ok(new URL(route.request().url()).searchParams.has('check'));return route.fulfill({status,contentType:'application/json',body:JSON.stringify({version})});});
  async function checked(action){const response=page.waitForResponse(r=>r.url().includes('/site-version.json?'));await action();await response;await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,20)));}
  await checked(()=>page.goto(`http://127.0.0.1:${server.address().port}/?view=progress#journey`));
  await page.waitForFunction(()=>document.querySelector('input'));
  assert.equal(await page.getByRole('complementary',{name:'Website update'}).count(),0,'same version does not show notice');
  async function resume(){await page.evaluate(()=>{window.checkTimeOffset+=31000;window.dispatchEvent(new Event('focus'));});}
  status=503;await checked(resume);
  assert.equal(await page.getByRole('button',{name:'Reload',exact:true}).count(),0,'failed checks stay quiet');
  const backgroundCalls=calls;
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});window.checkTimeOffset+=31000;document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(calls,backgroundCalls,'hidden pages do not check');
  await checked(()=>page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));}));
  status=200;version='invalid';await checked(resume);
  assert.equal(await page.getByRole('button',{name:'Reload',exact:true}).count(),0,'invalid metadata stays quiet');
  version=newer;await resume();await page.getByRole('button',{name:'Reload',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Activity draft').inputValue(),'Unsaved activity','no automatic reload');
  const notice=await page.getByRole('complementary',{name:'Website update'}).boundingBox();assert(notice.x>=0&&notice.x+notice.width<=width,'notice fits viewport');
  const count=calls;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));assert.equal(calls,count,'resume checks are throttled');
  await page.getByRole('button',{name:'Later',exact:true}).click();
  await checked(resume);
  assert.equal(await page.getByRole('button',{name:'Reload',exact:true}).count(),0,'dismissed version stays dismissed');
  version=newest;await resume();await page.getByRole('button',{name:'Reload',exact:true}).click();
  await page.waitForURL(url=>url.searchParams.get('_siteUpdate')===newest);
  const url=new URL(page.url());assert.equal(url.searchParams.get('view'),'progress');assert.equal(url.hash,'#journey');
  assert.deepEqual(errors,[]);await page.close();console.log(`PASS ${width}px: checks, failures, invalid/current versions, dismissal, throttle, preserved drafts and cache-busting reload`);
 }
}finally{await browser.close();server.close();}
