// Browser checks for location consent, lifecycle, markers and compact controls.
// Uses the same temporary Playwright installation as test-mobile-lightbox.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { build } from 'esbuild';
const require = createRequire(join(tmpdir(), 'pfp-browser-test', 'package.json'));
const { chromium } = require('playwright');
const contents = `import React,{useEffect,useRef} from 'react';import {createRoot} from 'react-dom/client';
import ResilientMap from './src/ResilientMap';import RasterMap from './src/RasterMap';
import {useViewerLocation} from './src/useViewerLocation';import {attachViewerLocation} from './src/viewerLocation3D';
function Scene({position}){const host=useRef(null);useEffect(()=>{if(!position)return;const view={ready:true,width:390,height:500,camera:{position:{latitude:47,longitude:-122,z:1200}},groundView:{},toScreen:()=>({x:195,y:250}),watch:()=>({remove(){}})};return attachViewerLocation(view,host.current,position);},[position]);return <div ref={host} data-mode='3d' style={{height:'100%',position:'relative'}}/>;}
function Test(){const l=useViewerLocation();window.currentLocation=l;return <><output data-testid='focus'>{l.focusKey}</output><div style={{height:500}}><ResilientMap onReadyChange={()=>{}} onLocate={l.locate} locationBusy={l.busy} locationMessage={l.message}
 render3D={()=><Scene position={l.position}/>} render2D={onReady=><RasterMap activities={[]} journeys={[]} positions={[]} selectedActivityId={null} focusActivityId={null} focusActivityKey={0} focusProgressActivityId={null} focusProgressActivityKey={0} onSelect={()=>{}} onReady={onReady} viewerLocation={l.position} locationFocusKey={l.focusKey}/>}/></div></>;}
const root=createRoot(document.getElementById('root'));window.unmount=()=>root.unmount();root.render(<Test/>);`;
const {outputFiles}=await build({stdin:{contents,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}});
const css=readFileSync('src/mapFallback.css','utf8')+readFileSync('node_modules/leaflet/dist/leaflet.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
const mock=state=>{
 window.watchCount=0;window.activeWatches=new Set();window.testHidden=false;
 Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.testHidden});
 const permission=Object.assign(new EventTarget(),{state});window.mockPermission=permission;
 Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async()=>permission}});
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{watchPosition:(success,error)=>{const id=++window.watchCount;window.activeWatches.add(id);window.sendPosition=(latitude=47,longitude=-122)=>success({coords:{latitude,longitude,accuracy:20}});window.deny=()=>error({code:1});return id;},clearWatch:id=>window.activeWatches.delete(id)}});
 const original=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind==='webgl2'?{getExtension:()=>null}:original.call(this,kind,...args);};
};
try {
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.route(/(arcgisonline|openstreetmap)\.org|server\.arcgisonline\.com/,route=>route.abort());
 await page.addInitScript(mock,'prompt');
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.getByRole('button',{name:'Switch to 2D map'}).waitFor();
 assert.equal(await page.evaluate(()=>window.watchCount),0,'Do not prompt until requested');
 assert.equal(await page.getByRole('button',{name:'Switch to 2D map'}).textContent(),'2D');
 await page.getByRole('button',{name:'Zoom to my location'}).click();
 await page.evaluate(()=>window.sendPosition());
 await page.locator('.viewer-location-3d').waitFor();
 await page.evaluate(()=>window.sendPosition(-47,58));
 await page.waitForFunction(()=>document.querySelector('.viewer-location-3d')?.hidden);
 await page.evaluate(()=>window.sendPosition());
 await page.locator('.viewer-location-3d').waitFor();
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.locator('.viewer-location-dot').evaluate(el=>getComputedStyle(el,'::before').animationName),'none');
 assert.equal(await page.locator('[data-testid="focus"]').textContent(),'1');
 await page.evaluate(()=>window.sendPosition(47.001,-122));
 assert.equal(await page.locator('[data-testid="focus"]').textContent(),'1','GPS updates must not recenter');
 await page.getByRole('button',{name:'Switch to 2D map'}).click();
 await page.locator('.viewer-location-icon').waitFor();
 const centered=await page.locator('.viewer-location-icon').evaluate(el=>{const a=el.getBoundingClientRect(),b=document.querySelector('.raster-map').getBoundingClientRect();return Math.abs(a.x+a.width/2-b.x-b.width/2)<10&&Math.abs(a.y+a.height/2-b.y-b.height/2)<10;});
 assert.ok(centered,'2D location focus centers the marker');
 await page.getByRole('button',{name:'Zoom to my location'}).click();
 assert.equal(await page.evaluate(()=>window.watchCount),1,'Reuse the active location watch');
 await page.evaluate(()=>window.deny());
 await page.getByRole('status').filter({hasText:'Location blocked'}).waitFor();
 assert.equal(await page.locator('.viewer-location-icon').count(),0,'Remove dot on denied permission');
 assert.equal(await page.evaluate(()=>window.activeWatches.size),0);
 await page.close();
 const returning=await browser.newPage();await returning.addInitScript(mock,'granted');
 await returning.goto(`http://127.0.0.1:${server.address().port}`);
 await returning.waitForFunction(()=>window.watchCount===1);
 await returning.evaluate(()=>window.sendPosition());
 assert.equal(await returning.locator('[data-testid="focus"]').textContent(),'0','Returning users get a dot without automatic zoom');
 await returning.evaluate(()=>{window.testHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(await returning.evaluate(()=>window.activeWatches.size),0,'Stop GPS in hidden tabs');
 await returning.evaluate(()=>{window.testHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(await returning.evaluate(()=>window.activeWatches.size),1);
 await returning.evaluate(()=>window.unmount());
 assert.equal(await returning.evaluate(()=>window.activeWatches.size),0,'Clean up GPS on unmount');
 console.log('PASS consent, remembered grant, 3D/2D pulsing dots, 2D centering, updates without auto-follow, denial, visibility and cleanup');
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
