import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const {outputFiles}=await build({stdin:{contents:`
import React,{useEffect}from'react';import{createRoot}from'react-dom/client';
import ResilientMap from './src/ResilientMap';import RasterMap from './src/RasterMap';
const activity={id:'walk',name:'River walk',trail_name:null,pfp_type:'Far Point Trail',geometry_simplified_medium:{coordinates:[[171.60,-42.90],[171.625,-42.905],[171.65,-42.91]]}};
const positions=[{activity,position:{latitude:-42.905,longitude:171.625}}];
function Scene({fail,ready}){
 useEffect(()=>{
  const mode=new URLSearchParams(location.search).get('mode');
  if(mode==='reject')fail('graphics');else if(mode!=='hang')ready(true);
 },[]);
 return <canvas data-scene aria-label='3D globe'/>;
}
function App(){return <ResilientMap onReadyChange={v=>window.mapReady=v}
 render3D={(fail,ready)=><Scene fail={fail} ready={ready}/>}
 render2D={onReady=><RasterMap activities={[activity]} positions={positions}
 journeys={[{name:'Far Point Trail',color:'#a6e031',paths:[[[171,-43],[172,-42]]],progressPaths:[[[171,-43],[171.5,-42.5]]]}]}
 viewerLocation={null} locationFocusKey={0} selectedActivityId='walk' focusActivityId='walk' focusActivityKey={1} focusProgressActivityId={null} focusProgressActivityKey={0}
 extraCredit={{earned:42,transferred:4}} onCreditOpen={()=>window.creditOpened=true}
 onReady={onReady} onSelect={(a,mode)=>window.selected={id:a.id,mode}}/>}/>}
createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'}});
const css=readFileSync('node_modules/leaflet/dist/leaflet.css','utf8')+readFileSync('src/mapFallback.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;font:14px Arial;background:#020611}${css}</style><div id="root"></div><script src="/app.js"></script>`)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-webgl','--disable-gpu']});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:800}});const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#456272"/><path d="M0 128H256M128 0V256" stroke="#536f7e"/></svg>'}));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('region',{name:'2D activity map'}).waitFor();await page.waitForFunction(()=>window.mapReady===true);
  assert.equal(await page.locator('[data-scene]').count(),0,'No 3D scene is initialized without WebGL');
  assert.equal(await page.evaluate(()=>document.createElement('canvas').getContext('webgl2')),null,'Test genuinely disables WebGL');
  assert.ok(await page.locator('.leaflet-tile').count()>0,'Raster tiles must be ordinary image elements');
  assert.ok(await page.locator('.leaflet-overlay-pane svg path').count()>0,'Routes must render as SVG, without WebGL');
  assert.equal(await page.locator('.map-fallback-notice').count(),0,'No explanatory panel takes space from the map');
  assert.equal(await page.getByRole('button',{name:'Switch to 3D map'}).textContent(),'3D');
  const equator=page.locator('.leaflet-overlay-pane path.leaflet-interactive[stroke="#f6b750"]').first();
  await equator.dispatchEvent('click');
  assert.equal(await page.evaluate(()=>window.creditOpened),true,'orange equator line opens Extra Credit');
  const shape=page.locator('.leaflet-overlay-pane path.leaflet-interactive[stroke="#ffdc46"]').first();await shape.dispatchEvent('click');
  assert.equal(await page.evaluate(()=>window.selected.id),'walk');
  const marker=page.locator('.leaflet-overlay-pane path.leaflet-interactive[fill="#fff"]').first();
  await marker.dispatchEvent('click');
  assert.deepEqual(await page.evaluate(()=>window.selected),{id:'walk',mode:'progress'},'progress marker selects its source activity');
  await page.getByRole('button',{name:'Zoom in',exact:true}).click();
  await page.getByRole('button',{name:'Switch to 3D map',exact:true}).click();assert.equal(await page.locator('[data-scene]').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No mobile overflow');
  assert.deepEqual(errors,[]);mkdirSync('artifacts',{recursive:true});await page.screenshot({path:`artifacts/map-fallback-${width}.png`});
  // Allow only the feature probe in order to exercise subsequent scene failures.
  await page.addInitScript(()=>{
   const original=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,...rest){return type==='webgl2'?{getExtension:()=>null}:original.call(this,type,...rest)};
   const timeout=window.setTimeout;window.setTimeout=(callback,ms,...args)=>timeout(callback,ms===35000?40:ms,...args);
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/?mode=reject`);
  await page.getByRole('region',{name:'2D activity map'}).waitFor();
  await page.goto(`http://127.0.0.1:${server.address().port}/?mode=hang`);
  await page.getByRole('region',{name:'2D activity map'}).waitFor();
  await page.goto(`http://127.0.0.1:${server.address().port}/?mode=normal`);
  await page.waitForFunction(()=>window.mapReady===true);
  await page.locator('[data-scene]').evaluate(el=>el.dispatchEvent(new Event('webglcontextlost')));
  await page.getByRole('region',{name:'2D activity map'}).waitFor();
  await page.goto(`http://127.0.0.1:${server.address().port}/?mode=normal`);
  await page.getByRole('button',{name:'Switch to 2D map'}).click();
  await page.getByRole('region',{name:'2D activity map'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Switch to 3D map'}).textContent(),'3D');
  await page.getByRole('button',{name:'Switch to 3D map'}).click();await page.locator('[data-scene]').waitFor();
  assert.deepEqual(errors,[]);await page.close();
  console.log(`PASS: ${width}px - disabled WebGL, real Leaflet raster/SVG, click selection, zoom, compact controls, initialization failure, timeout, context loss, manual switch, retry and layout`);
 }
 // A blocked satellite host must fall back to a second raster provider.
 const page=await browser.newPage({viewport:{width:390,height:800}});
 await page.route('https://server.arcgisonline.com/**',route=>route.abort());
 await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'}));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.getByText('Satellite imagery is unavailable. Showing the street map instead.').waitFor();
 assert.ok(await page.locator('img[src*="tile.openstreetmap.org"]').count()>0);
 await page.close();console.log('PASS: failed imagery switches to street tiles without blocking activity overlays');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
