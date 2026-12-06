// Browser regression check using the real viewer component and application CSS.
// Install playwright under the OS temp directory pfp-browser-test; uses installed Chrome.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import ts from 'typescript';
const require = createRequire(join(tmpdir(), 'pfp-browser-test', 'package.json'));
const { chromium } = require('playwright');
const source = ts.createSourceFile('main.tsx', readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'ImageLightbox').getText(source);
const { outputFiles } = await build({ stdin: { contents: `import React, {useRef,useLayoutEffect,useState,StrictMode} from 'react'; import ImageZoomSurface from './src/ImageZoomSurface'; import {createPortal} from 'react-dom'; import {createRoot} from 'react-dom/client'; ${component}
function Test(){ const [open,setOpen]=useState(false); return <main style={{transform:'translateY(0)',height:2000}}><button id="open" onClick={()=>setOpen(true)}>Open photo</button>{open && <ImageLightbox label="Test photo" onClose={()=>setOpen(false)}><figure className="route-story-lightbox-figure"><img alt="Test" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='400'%3E%3Crect width='300' height='400' fill='green'/%3E%3C/svg%3E" /></figure></ImageLightbox>}</main>};createRoot(document.getElementById('root')).render(<StrictMode><Test/></StrictMode>);`, loader: 'tsx', resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', jsx: 'automatic', loader: {'.css':'empty'}, define: { 'process.env.NODE_ENV': '"development"' } });
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8') + readFileSync(new URL('../src/imageZoomSurface.css', import.meta.url), 'utf8');
const server = createServer((req,res) => { res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html'); res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div style="position:fixed;top:0;left:0;right:0;height:150px;background:black;z-index:9999;pointer-events:none">Mobile navigation</div><button id="login" style="position:fixed;top:12px;right:12px;width:76px;height:44px;z-index:10000" onclick="window.loginOpened=(window.loginOpened||0)+1">Sign in</button><div id="root"></div><script src="/app.js"></script>`); });
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const open = page.locator('#open');
  const close = page.getByRole('button',{name:'Close image'});
  await open.click();
  await close.waitFor();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('dialog').evaluate(el=>el.open),true,'StrictMode must leave the dialog open');
  assert.equal(await close.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el}),true,'Close must be above fixed navigation');
  const bounds=await close.boundingBox();assert.ok(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=390 && bounds.height>=44);
  // Real two-finger input: the image must zoom without scaling the page.
  const cdp=await page.context().newCDPSession(page);
  const image=await page.getByAltText('Test',{exact:true}).boundingBox();
  const cx=image.x+image.width/2, cy=image.y+image.height/2;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:cx-30,y:cy},{id:2,x:cx+30,y:cy}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:cx-80,y:cy},{id:2,x:cx+80,y:cy}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForFunction(()=>document.querySelector('.image-zoom-surface')?.dataset.zoomed==='true');
  assert.equal(await page.evaluate(()=>visualViewport.scale),1,'Pinching the photo must not zoom the page');
  assert.equal(await page.locator('dialog').evaluate(el=>el.open),true,'Pinch must not dismiss the dialog');
  await page.getByRole('button',{name:'Reset image zoom'}).tap();
  assert.equal(await page.getByRole('button',{name:'Reset image zoom'}).textContent(),'100%');
  for(let i=0;i<8;i++)await page.getByRole('button',{name:'Zoom in image',exact:true}).evaluate(el=>el.click());
  assert.equal(await page.getByRole('button',{name:'Reset image zoom'}).textContent(),'400%');
  assert.equal(await page.getByRole('button',{name:'Zoom in image',exact:true}).isDisabled(),true);
  const beforePan=await page.locator('.image-zoom-content').getAttribute('style');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:3,x:cx,y:cy}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:3,x:cx+60,y:cy+40}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.notEqual(await page.locator('.image-zoom-content').getAttribute('style'),beforePan,'Zoomed image should pan');
  assert.equal(await close.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.className}), 'route-story-lightbox-close', 'Close stays above zoomed content');
  await close.tap();await page.locator('dialog').waitFor({state:'detached'});assert.equal(await page.locator('dialog').count(),0);
  // Let any delayed compatibility click fire after the modal is removed.
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>window.loginOpened||0),0,'Closing must not click Sign in underneath');
  assert.equal(await open.evaluate(el=>document.activeElement===el),true,'Opening button should regain focus');
  await open.click();await close.waitFor();
  assert.equal(await page.getByRole('button',{name:'Reset image zoom'}).textContent(),'100%','Reopening resets image zoom');
  await page.touchscreen.tap(5,500);await page.locator('dialog').waitFor({state:'detached'});assert.equal(await page.locator('dialog').count(),0);
  await open.click();await close.waitFor();await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});assert.equal(await page.locator('dialog').count(),0);
  assert.equal(await page.locator('body').evaluate(el=>el.style.overflow),'');
  assert.deepEqual(errors,[]);
  await page.setViewportSize({width:844,height:390});
  await open.click();await close.waitFor();
  const landscape=await close.boundingBox();
  assert.ok(landscape.y>=0 && landscape.y+landscape.height<=390);
  await close.tap();await page.locator('dialog').waitFor({state:'detached'});assert.equal(await page.locator('dialog').count(),0);
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>window.loginOpened||0),0,'Landscape close must not click Sign in');
  await page.getByRole('button',{name:'Sign in',exact:true}).tap();
  assert.equal(await page.evaluate(()=>window.loginOpened),1,'A separate intentional Sign in tap must still work');
  console.log('PASS: real pinch keeps page at 1x; image zoom, bounded pan, 4x cap and reset work; Close remains usable while zoomed; backdrop, Escape, focus, scroll unlock, StrictMode reopening and landscape work.');
} finally { await browser?.close(); await new Promise(resolve=>server.close(resolve)); }
