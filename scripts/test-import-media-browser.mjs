import assert from 'node:assert/strict';
import { build } from 'esbuild';
import ts from 'typescript';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(join(tmpdir(), 'pfp-browser-test', 'package.json'));
const { chromium } = require('playwright');
const source = ts.createSourceFile('main.tsx', readFileSync('src/main.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const functions = ['AddActivityPage','ActivityImagePreview','createActivityMetadata','formatDateTimeLocalInput','localDateTimeInputToIso','prepareActivityMetadata','getFunctionErrorMessage','extractStravaRouteId','createActivityImageInput','getImageFileExtension','formatKilometers'];
const extracted = source.statements.filter(s => ts.isFunctionDeclaration(s) && functions.includes(s.name?.text)).map(s => s.getText(source)).join('\n');
const { outputFiles } = await build({ stdin: { contents: `
import React,{useState,useEffect} from 'react';import{createRoot}from'react-dom/client';
import ActivityMediaTools from './src/ActivityMediaTools';
import {imageTag,insertMediaTag} from './src/activityMediaTags';
import {activityTypes,earnsDirectCredit} from './src/activityTypes';
const useCreditLedger=()=>({ready:true,status:'',summary:{available:1},refresh:async()=>{}});
const isProjectOwner=()=>true,AuthPanel=()=>null;
const imageNamePattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const supabase={functions:{async invoke(name,{body}){
 if(name==='strava-list-activities')return{data:{activities:[{id:123,name:'River walk',start_date:'2026-12-03T12:00:00Z',distance:1000,sport_type:'Walk'}]}};
 if(name==='strava-activity-content'){
  if(body.photoIndex!==undefined)return{data:new Blob([new Uint8Array([137,80,78,71])],{type:'image/png'}),response:new Response('',{headers:{'X-Image-Type':'image/png'}})};
  return{data:{description:'A walk by the river.',photos:[{index:0,name:'strava_1',caption:'First'},{index:1,name:'strava_2',caption:'Second'}]}};
 }
 if(name==='strava-import-activity'){window.imported=body;return{data:{activity:{id:'saved',name:'River walk'}}};}
 throw new Error('Unexpected request '+name);
}},storage:{from(){return{async upload(){return{error:null}}}}},from(){return{async upsert(row){(window.savedImages??=[]).push(row);return{error:null}}}}};
${extracted}
createRoot(document.getElementById('root')).render(<AddActivityPage session={{user:{id:'owner'}}}/>);
`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', loader: { '.css': 'empty' } });
const css = readFileSync('src/styles.css','utf8') + readFileSync('src/activityMediaTools.css','utf8');
const server = createServer((req,res) => {
  res.setHeader('Content-Type', req.url === '/app.js' ? 'text/javascript' : 'text/html');
  res.end(req.url === '/app.js' ? outputFiles[0].text : `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`);
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
 for (const width of [1440,390,320]) {
  const page = await browser.newPage({viewport:{width,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('button',{name:'Load Strava activities',exact:true}).click();
  await page.getByRole('status').filter({hasText:'Loaded description and 2 Strava photos.'}).waitFor();
  assert.equal(await page.getByRole('button',{name:/Lorem Ipsum/i}).count(),0);
  assert.equal(await page.locator('select[name=activityType]').inputValue(),'Walk');
  assert.equal(await page.locator('select[name=activityType] option').count(),7);
  const draft=page.locator('textarea[name="textDescription"]');
  await draft.fill('Keep my story.\n\n{ImageCarousel images="please,add,images,here!"}');
  await page.getByRole('button',{name:'Add all images as carousel'}).click();
  const carousel='Keep my story.\n\n{ImageCarousel images="strava_1,strava_2"}';
  assert.equal(await draft.inputValue(),carousel);
  await page.getByRole('button',{name:'Add all images as carousel'}).click();
  assert.equal(await draft.inputValue(),carousel);
  await page.getByRole('button',{name:'Insert image strava_2',exact:true}).click();
  assert.equal(await draft.inputValue(),carousel+'\n\n{Image name="strava_2"}');
  await page.getByLabel('YouTube video URL').fill('https://example.com/not-youtube');
  await page.getByRole('button',{name:'Insert video',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'YouTube'}).waitFor();
  await page.getByLabel('YouTube video URL').fill('https://youtu.be/abc123?t=62');
  await page.getByRole('button',{name:'Insert video',exact:true}).click();
  const final=carousel+'\n\n{Image name="strava_2"}\n\n{Video url="https://youtu.be/abc123?t=62"}';
  assert.equal(await draft.inputValue(),final);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile layout fits');
  await page.getByRole('button',{name:'Import selected activity',exact:true}).click();
  await page.getByText('Imported River walk. Uploaded 2 images.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>imported.metadata.textDescription),final);
  assert.deepEqual(await page.evaluate(()=>savedImages.map(x=>[x.name,x.sort_order])),[['strava_1',0],['strava_2',1]]);
  await page.locator('select[name=activityType]').selectOption('Kayak');
  await page.getByRole('button',{name:'Import selected activity',exact:true}).click();
  await page.getByText('Choose whether to apply Extra Credit to this activity.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>imported.metadata.activityType),'Walk','No import until Extra Credit choice is made');
  await page.getByLabel('Apply Extra Credit?',{exact:true}).selectOption('yes');
  await page.getByRole('button',{name:'Import selected activity',exact:true}).click();
  await page.waitForFunction(()=>window.imported.metadata.activityType==='Kayak');
  assert.equal(await page.evaluate(()=>imported.metadata.applyExtraCredit),true);
  await page.locator('select[name=activityType]').selectOption('Ski');
  assert.equal(await page.getByLabel('Apply Extra Credit?',{exact:true}).inputValue(),'','Changing type resets consent');
  await page.getByLabel('Apply Extra Credit?',{exact:true}).selectOption('no');
  await page.getByRole('button',{name:'Import selected activity',exact:true}).click();
  await page.waitForFunction(()=>window.imported.metadata.activityType==='Ski');
  assert.equal(await page.evaluate(()=>imported.metadata.applyExtraCredit),false);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('PASS: actual import form loads photos, fills carousel placeholder in order, inserts individual images and video, preserves draft through import, and fits desktop/mobile.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
