// Uses the real owner toolbar and CSS with mocked session changes; no account writes.
// Requires playwright installed under the OS temp directory pfp-browser-test and Chrome.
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
const fn = (name) => source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text===name).getText(source);
const { outputFiles } = await build({stdin:{contents:`import React,{useState,useEffect} from 'react';import {createRoot} from 'react-dom/client';const ownerEmail='owner@example.test';${fn('isProjectOwner')} ${fn('MobileOwnerActions')}
function Test(){const [session,setSession]=useState(null);useEffect(()=>{window.setTestSession=(email)=>setSession(email?{user:{email}}:null);},[]);return <main className="welcome-page mobile-mode-project"><header className="mobile-shell-header">Project Far Point</header><nav className="mobile-mode-nav"><button>Project Far Point</button><button>Progress</button><button>Search</button></nav><section className="welcome-copy-panel"><MobileOwnerActions session={session}/><article className="intro">Story</article></section></main>};createRoot(document.getElementById('root')).render(<Test/>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'}});
const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.waitForFunction(()=>Boolean(window.setTestSession));
 const tools=page.getByRole('navigation',{name:'Owner tools'});
 assert.equal(await tools.count(),0);
 await page.evaluate(()=>window.setTestSession('visitor@example.test'));assert.equal(await tools.count(),0);
 await page.evaluate(()=>window.setTestSession('OWNER@example.test'));
 await tools.waitFor({state:'visible'});
 for(const width of [320,390,768]){
  await page.setViewportSize({width,height:844});
  const nav=await page.locator('.mobile-mode-nav').boundingBox();
  for(const [name,href] of [['Add Activity to Project Far Point','?adminPage=addActivity'],['Import Trail GPX','?adminPage=importTrail']]){
   const link=tools.getByRole('link',{name});const bounds=await link.boundingBox();
   assert.ok(bounds.height>=44 && bounds.x>=0 && bounds.x+bounds.width<=width);
   assert.ok(bounds.y>=nav.y+nav.height,'Owner tools must not be hidden behind mobile navigation');
   assert.equal(await link.getAttribute('href'),href);
   assert.equal(await link.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;}),true);
  }
 }
 const toolbarBefore=await tools.boundingBox();
 await page.locator('.welcome-page').evaluate(el=>{el.scrollTop=200;});
 const toolbarAfter=await tools.boundingBox();assert.equal(toolbarAfter.y,toolbarBefore.y,'Owner tools should remain available while scrolling');
 await page.setViewportSize({width:1280,height:900});assert.equal(await tools.isVisible(),false);
 await page.evaluate(()=>window.setTestSession(null));await tools.waitFor({state:'detached'});
 console.log('PASS: owner actions appear on sign-in, fit 320/390/768px screens below navigation, link to both import pages, stay hidden on desktop and for other accounts, and disappear on sign-out.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
