import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(join(tmpdir(), 'pfp-browser-test', 'package.json'));
const { chromium } = require('playwright');
const stub = `export const supabase={
 from(table){return {
  update(patch){window.lastPatch=patch;return this},eq(key,id){window.savedId=id;return this},select(){return this},
  async single(){return window.failSave?{error:{message:'Save rejected'}}:{data:{id:window.savedId,...window.lastPatch}}},
  async insert(row){window.imageRow=row;return window.failImage?{error:{message:'Image record rejected'}}:{error:null}}
 }},
 storage:{from(){return {
  async upload(path,file){window.uploadedPath=path;return {error:null}},
  async remove(paths){window.removedPaths=paths;return {error:null}},
  getPublicUrl(path){return {data:{publicUrl:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}}}
 }}}
};`;
const { outputFiles } = await build({ stdin: { contents: `
 import React,{useState}from'react';import{createRoot}from'react-dom/client';import ActivityEditor from './src/ActivityEditor';
 function Test(){const[activity,setActivity]=useState({id:'11111111-1111-4111-8111-111111111111',name:'Original title',trail_name:'Displayed title',text_description:'Original description'});const[images,setImages]=useState([]);
 return <main style={{maxWidth:680,margin:'20px auto',padding:16}}><h2>{activity.trail_name}</h2><p data-description>{activity.text_description}</p><ActivityEditor activity={activity} images={images} onSaved={setActivity} onImagesChanged={()=>setImages(current=>[...current,{id:crypto.randomUUID(),...window.imageRow}])}/></main>}
 createRoot(document.getElementById('root')).render(<Test/>);`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', loader: { '.css': 'empty' }, plugins: [{ name: 'fake-db', setup(b) {
 b.onResolve({ filter: /supabaseClient$/ }, () => ({ path: 'db', namespace: 'test' }));
 b.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: stub }));
 } }] });
const css = readFileSync('src/styles.css', 'utf8') + readFileSync('src/activityEditor.css', 'utf8') + readFileSync('src/activityMediaTools.css', 'utf8');
const server = createServer((req,res)=>{res.setHeader('Content-Type', req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 for(const width of [1440,390,320]) {
  const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('button',{name:'Edit activity',exact:true}).click();
  assert.equal(await page.getByLabel('Activity title').inputValue(),'Displayed title');
  await page.getByLabel('Activity title').fill('Updated walk');
  await page.getByLabel('Description',{exact:true}).fill('New description');
  await page.evaluate(()=>window.failSave=true);
  await page.getByRole('button',{name:'Save activity',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Save rejected'}).waitFor();
  assert.equal(await page.getByLabel('Description',{exact:true}).inputValue(),'New description','failed saves preserve draft');
  await page.evaluate(()=>window.failSave=false);
  const png={name:'walk.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64')};
  await page.getByLabel('Image file',{exact:true}).setInputFiles(png);
  await page.getByLabel('Image caption').fill('Trail view');
  await page.evaluate(()=>window.failImage=true);
  await page.getByRole('button',{name:'Upload image',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Image record rejected'}).waitFor();
  assert.equal(await page.evaluate(()=>window.removedPaths[0]===window.uploadedPath),true,'failed metadata inserts clean up uploaded file');
  await page.evaluate(()=>window.failImage=false);
  await page.getByRole('button',{name:'Upload image',exact:true}).click();
  await page.getByRole('status').filter({hasText:'Image uploaded and added to the draft'}).waitFor();
  let draft=await page.getByLabel('Description',{exact:true}).inputValue();
  assert.match(draft,/New description\n\n\{Image name="photo_[a-f0-9]+"\}/);
  await page.getByRole('button',{name:'Insert image: Trail view'}).click();
  assert.equal(await page.getByLabel('Description',{exact:true}).inputValue(),draft,'inserting same photo twice avoids duplicate');
  await page.getByRole('button',{name:'Add all images as carousel'}).click();
  const name=await page.evaluate(()=>window.imageRow.name);
  draft+=`\n\n{ImageCarousel images="${name}"}`;
  assert.equal(await page.getByLabel('Description',{exact:true}).inputValue(),draft);
  await page.getByRole('button',{name:'Add all images as carousel'}).click();
  assert.equal(await page.getByLabel('Description',{exact:true}).inputValue(),draft);
  await page.getByLabel('YouTube video URL').fill('https://youtu.be/abc123');
  await page.getByRole('button',{name:'Insert video',exact:true}).click();
  draft+='\n\n{Video url="https://youtu.be/abc123"}';
  assert.equal(await page.getByLabel('Description',{exact:true}).inputValue(),draft);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal overflow');
  mkdirSync('artifacts',{recursive:true});await page.screenshot({path:`artifacts/activity-editor-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Save activity',exact:true}).click();
  await page.getByRole('heading',{name:'Updated walk',exact:true}).waitFor();
  assert.equal(await page.locator('[data-description]').textContent(),draft);
  const patch=await page.evaluate(()=>window.lastPatch);
  assert.deepEqual(Object.keys(patch).sort(),['name','text_description','trail_name','updated_at']);
  await page.getByRole('button',{name:'Edit activity',exact:true}).click();
  await page.getByLabel('Activity title').fill('Discarded title');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Edit activity',exact:true}).click();
  assert.equal(await page.getByLabel('Activity title').inputValue(),'Updated walk');
  assert.deepEqual(errors,[]);
  await page.close();console.log(`PASS: ${width}px - save, failure recovery, upload, cleanup, insertion, cancel and layout`);
 }
 const main=readFileSync('src/main.tsx','utf8');
 assert.match(main,/isProjectOwner\(session\) && <ActivityEditor/,'activity editor is gated by owner session');
} finally {await browser.close();server.close();}
