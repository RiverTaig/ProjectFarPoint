// Browser check: real icon component, season calculation, and CSS at mobile size.
// Requires playwright under OS temp pfp-browser-test and installed Chrome.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import ts from 'typescript';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const source=ts.createSourceFile('main.tsx',readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const component=source.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='VoyagerSeasonIcon').getText(source);
const {outputFiles}=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {getActivitySeason} from './src/activitySeason.ts';${component}
const examples=[['01',45],['04',45],['07',45],['10',45],['01',-41],['02',-41]];
createRoot(document.getElementById('root')).render(<>{examples.map(([month,latitude],i)=><p key={i} className="eyebrow route-story-category"><span>Voyager</span><VoyagerSeasonIcon activity={{pfp_type:'Voyager',started_at:'2027-'+month+'-15T12:00:00Z',geometry_simplified_medium:{type:'LineString',coordinates:[[170,latitude],[170.001,latitude]]}}}/></p>)}<div id="far-point"><VoyagerSeasonIcon activity={{pfp_type:'Far Point Trail',started_at:'2027-01-15',geometry_simplified_medium:{coordinates:[[170,-41]]}}}/></div></>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'}});
const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root" style="padding:24px"></div><script src="/app.js"></script>`);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.getByRole('img',{name:'Winter'}).waitFor();
 assert.deepEqual(await page.getByRole('img').evaluateAll(icons=>icons.map(el=>el.getAttribute('aria-label'))),['Winter','Spring','Summer','Fall','Summer','Summer']);
 for(const icon of await page.getByRole('img').all()){const bounds=await icon.boundingBox();assert.equal(bounds.width,22);assert.equal(bounds.height,22);assert.ok(bounds.x+bounds.width<=390);}
 const colors=await page.getByRole('img').evaluateAll(icons=>icons.slice(0,4).map(el=>getComputedStyle(el).color));assert.equal(new Set(colors).size,4);
 assert.equal(await page.locator('#far-point svg').count(),0);
 await page.screenshot({path:join(tmpdir(),'pfp-season-icons.png')});
 console.log('PASS: mobile icons have correct accessible season labels, four distinct colors, compact 22px sizing, New Zealand summer, and no Far Point Trail icon.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
