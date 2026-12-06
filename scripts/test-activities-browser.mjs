import assert from 'node:assert/strict';
import {build} from 'esbuild';
import ts from 'typescript';
import {readFileSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const raw=readFileSync('src/main.tsx','utf8');
const source=ts.createSourceFile('main.tsx',raw,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const funcs=new Map(source.statements.filter(ts.isFunctionDeclaration).map(n=>[n.name?.text,n]));
const needed=new Set(['ActivitiesPanel','SearchPanel']);
function dependencies(node){
 if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&funcs.has(node.expression.text)&&!needed.has(node.expression.text)){
  needed.add(node.expression.text);dependencies(funcs.get(node.expression.text));
 }
 ts.forEachChild(node,dependencies);
}
for(const name of ['ActivitiesPanel','SearchPanel'])dependencies(funcs.get(name));
const extracted=[...needed].map(n=>funcs.get(n).getText(source)).join('\n');
const {outputFiles}=await build({stdin:{contents:`
import React,{useState,useEffect,useMemo}from'react';import{createRoot}from'react-dom/client';
const projectActivitySelectColumns='id,progress_story',projectActivityBaseSelectColumns='id';
window.requests=[];
const rows=Array.from({length:27},(_,i)=>({id:String(i).padStart(2,'0'),name:'Walk '+i,trail_name:null,
 pfp_type:i===26?null:i%2?'Far Point Trail':'Voyager',superseded_by_activity_id:i===25?'replacement':null,
 started_at:new Date(Date.UTC(2026,10,i+1)).toISOString(),created_at:new Date(Date.UTC(2026,10,i+1)).toISOString(),
 corrected_distance:2.5,sport_type:'Walk',city:'Portland',country:'United States',state:'Oregon',text_description:'River walk',
 geometry_simplified_medium:{type:'LineString',coordinates:[[0,0],[1,1]]}}));
const supabase={from(){let filters=[],orders=[],max=null;const q={select(){return q},
 in(k,values){filters.push(r=>values.includes(r[k]));return q},is(k,v){filters.push(r=>r[k]===v);return q},or(){return q},
 order(k,options){orders.push([k,options]);return q},limit(n){max=n;return q},returns(){return q},
 then(done){window.requests.push({orders,max});let data=rows.filter(r=>filters.every(f=>f(r)));
 data.sort((a,b)=>{for(const[k,o]of orders){const c=String(a[k]).localeCompare(String(b[k]));if(c)return o.ascending?c:-c;}return 0});
 const fail=window.failOnce&&max===20;if(fail)window.failOnce=false;
 return Promise.resolve({data:fail?null:max?data.slice(0,max):data,error:fail?{message:'Network failure'}:null}).then(done)}
 };return q;}};
${extracted}
function App(){const[active,setActive]=useState(true);return <main style={{maxWidth:900,margin:'20px auto',padding:16}}><button onClick={()=>setActive(v=>!v)}>Toggle tab</button><ActivitiesPanel key={String(active)} active={active} activityRevision={0} onActivitySelect={a=>window.selectedActivity=a}/></main>}
createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic'});
const css=readFileSync('src/styles.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('.activities-result').first().waitFor();
  assert.equal(await page.locator('.activities-result').count(),20);
  assert.equal(await page.locator('.search-result-name').first().textContent(),'Walk 24');
  assert.equal(await page.locator('.search-result-name').last().textContent(),'Walk 5');
  assert.equal(await page.locator('.activities-voyager').count(),10);assert.equal(await page.locator('.activities-far-point').count(),10);
  assert.equal(await page.locator('.activities-journey').first().textContent(),'Voyager');
  assert.equal(await page.locator('.activities-journey').nth(1).textContent(),'Far Point Trail');
  await page.locator('.activities-result').first().click();assert.equal(await page.evaluate(()=>selectedActivity.id),'24');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('heading',{name:'Find an Activity'}).waitFor();
  await page.getByRole('button',{name:'Voyager',exact:true}).click();
  await page.locator('.search-result').first().waitFor();
  assert.ok(await page.locator('.search-result').count()>0,'Existing search still works');
  await page.getByRole('button',{name:'Back to Activities'}).click();assert.equal(await page.locator('.activities-result').count(),20);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Mobile layout fits');
  mkdirSync('artifacts',{recursive:true});await page.screenshot({path:'artifacts/activities-'+width+'.png',fullPage:true});
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('button',{name:'Toggle tab'}).click();await page.getByRole('button',{name:'Toggle tab'}).click();
  await page.getByRole('heading',{name:'Latest Activities'}).waitFor();
  await page.evaluate(()=>window.failOnce=true);
  await page.getByRole('button',{name:'Toggle tab'}).click();await page.getByRole('button',{name:'Toggle tab'}).click();
  await page.getByRole('alert').waitFor();await page.getByRole('button',{name:'Retry',exact:true}).click();
  await page.locator('.activities-result').first().waitFor();assert.equal(await page.locator('.activities-result').count(),20);
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS: '+width+'px - latest 20, combined journeys, labels, selection, existing search, back navigation, tab reset, retry and layout');
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
