import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const source=readFileSync('src/main.tsx','utf8');
const handlers=source.slice(source.indexOf('  const handleActivitySelect = useCallback('),source.indexOf('  const handleSearchActivitySelect = useCallback('));
const {outputFiles}=await build({stdin:{contents:`
import React,{useState,useRef,useCallback}from'react';import{createRoot}from'react-dom/client';
import ActivityOverlapNavigator from './src/ActivityOverlapNavigator';import{cycleActivityIndex}from'./src/activityOverlaps';
const activities=['Prescott','Afternoon walk','A longer activity title that should wrap gracefully on a narrow screen','Wilshire Park'].map((name,index)=>({id:String(index),name}));
function Test(){
 const[selectedActivity,setSelectedActivity]=useState(null);const[activitiesAtClick,setActivitiesAtClick]=useState(null);
 const[activityPanelMode,setActivityPanelMode]=useState('story');const[selectedActivityAnimationKey,setSelectedActivityAnimationKey]=useState(0);
 const cycleFocus=useRef(null);const editedActivities=useRef(new Map());const setMobileMode=()=>{};const setDesktopContentTab=()=>{};
 ${handlers}
 return <main style={{maxWidth:1000,margin:'30px auto',padding:16}}>
 <div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button onClick={()=>handleMapActivitiesSelect(activities,'story')}>Click overlapping routes</button><button onClick={()=>handleMapActivitiesSelect([activities[0]],'story')}>Click single route</button><button onClick={()=>handleMapActivitiesSelect([],'story')}>Click empty map</button><button onClick={()=>handleActivitySelect({id:'search',name:'Search selection'})}>Select search result</button></div>
 {selectedActivity&&<article className='route-story' key={selectedActivity.id+'-'+selectedActivityAnimationKey}><div className='activity-category-row'><p className='eyebrow route-story-category'>Far Point Trail</p>{activityNavigation}</div><h2>{selectedActivity.name}</h2><p data-highlight>{selectedActivity.name} is highlighted</p></article>}
 </main>}
 createRoot(document.getElementById('root')).render(<Test/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'}});
const css=readFileSync('src/styles.css','utf8')+readFileSync('src/activityOverlaps.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('button',{name:'Click overlapping routes',exact:true}).click();
  const nav=page.getByRole('navigation',{name:'Activities at map click point'});
  await nav.getByRole('status').waitFor();
  const initialNavY=await nav.evaluate(element=>element.getBoundingClientRect().y);
  await page.getByRole('button',{name:'Previous activity at this point'}).click();
  await page.getByRole('heading',{name:'Wilshire Park',exact:true}).waitFor();
  assert.equal(await nav.getByRole('status').textContent(),'4 of 4 activities at click point');
  assert.equal(await page.getByRole('button',{name:'Previous activity at this point'}).evaluate(button=>button===document.activeElement),true,'focus survives keyed story remount');
  const next=page.getByRole('button',{name:'Next activity at this point'});
  await next.click();await page.getByRole('heading',{name:'Prescott',exact:true}).waitFor();
  await page.keyboard.press('Enter');await page.getByRole('heading',{name:'Afternoon walk',exact:true}).waitFor();
  assert.equal(await next.evaluate(button=>button===document.activeElement),true);
  assert.equal(await page.locator('[data-highlight]').innerText(),'Afternoon walk is highlighted');
  await next.click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'long title and selector fit mobile');
  assert.equal(await nav.evaluate(element=>element.getBoundingClientRect().y),initialNavY,'selector stays on category row despite title length');
  const category=await page.locator('.route-story-category').boundingBox();
  const controls=await nav.boundingBox();
  assert.ok(controls.x>=category.x+category.width,'controls stay to the right of journey label');
  mkdirSync('artifacts',{recursive:true});await page.screenshot({path:`artifacts/activity-overlaps-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Select search result',exact:true}).click();
  assert.equal(await nav.count(),0,'search clears click group');
  await page.getByRole('button',{name:'Click overlapping routes',exact:true}).click();
  await page.getByRole('button',{name:'Click single route',exact:true}).click();
  assert.equal(await nav.count(),0,'single routes do not show controls');
  await page.getByRole('button',{name:'Click overlapping routes',exact:true}).click();
  await page.getByRole('button',{name:'Click empty map',exact:true}).click();
  assert.equal(await nav.count(),0,'empty click clears controls');
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS: '+width+'px - cycling, wraparound, keyboard focus, title updates, resets and layout');
 }
}finally{await browser.close();server.close();}
