// Run after npm run build. Real application, no WebGL, mocked public data/tiles.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import {join,extname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const root=resolve('dist');
const server=createServer((req,res)=>{
 const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 let file=resolve(root,'.'+path);if(!file.startsWith(root)||path==='/'||!existsSync(file))file=join(root,'index.html');
 const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.html':'text/html'};
 try{res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(readFileSync(file));}catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const activity={id:'11111111-1111-4111-8111-111111111111',name:'Fallback test walk',sport_type:'Walk',started_at:'2026-12-07T12:00:00Z',created_at:'2026-12-07T12:00:00Z',
 pfp_type:'Far Point Trail',trail_name:'Fallback test walk',city:null,state:null,province:null,country:null,continent:null,corrected_distance:1.25,distance_made_good:1.25,
 strava_type:'Activity',strava_url:null,text_description:'A walk shown on the 2D fallback.',progress_story:null,
 geometry_simplified_medium:{type:'LineString',coordinates:[[171.60,-42.90],[171.625,-42.905],[171.65,-42.91]]}};
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-webgl','--disable-gpu']});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/rest/v1/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify(new URL(route.request().url()).pathname.endsWith('/project_activities')?[activity]:[])}));
  await page.route('**/MapServer/tile/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#456272"/></svg>'}));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByRole('region',{name:'2D activity map'}).waitFor({timeout:60000});
  assert.equal(await page.locator('.esri-view canvas').count(),0);
  const region=await page.getByRole('region',{name:'2D activity map'}).boundingBox();assert.ok(region.height>100&&region.width>100);
  const recent=width>980?page.locator('.recent-activity-button').first():page.locator('.recent-activity-mobile-button');
  await recent.waitFor();await page.waitForFunction(()=>Array.from(document.querySelectorAll('.recent-activity-button')).some(el=>!el.disabled));
  await recent.click();
  await page.locator('.raster-map path[stroke="#ffdc46"]').waitFor();
  await page.getByRole(width>980?'tab':'button',{name:'Activities',exact:true}).click();
  await page.locator('.activities-panel:visible .activities-result').first().waitFor();
  assert.equal(await page.locator('.activities-panel:visible .activities-result').count(),1);
  assert.deepEqual(errors,[]);mkdirSync('artifacts',{recursive:true});await page.screenshot({path:`artifacts/full-site-map-fallback-${width}.png`});
  await page.close();console.log(`PASS: production app ${width}px - no WebGL, visible 2D map, loaded activity/progress data, Recent Activity selection/zoom, Activities navigation, no uncaught errors`);
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
