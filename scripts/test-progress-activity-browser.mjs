import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const {chromium}=createRequire(join(tmpdir(),'pfp-browser-test','package.json'))('playwright');
const source=readFileSync('src/main.tsx','utf8');
assert.equal(source.includes('function ProgressStory('),false);
assert.equal(source.includes('activityPanelMode'),false);
const story=source.slice(source.indexOf('function ActivityStory('),source.indexOf('function OverallJourneyProgress('));
const handlers=source.slice(source.indexOf('  const handleActivitySelect = useCallback('),source.indexOf('  const handleSearchActivitySelect = useCallback('));
const focus=source.slice(source.indexOf('  const handleActivityFocus = useCallback('),source.indexOf('  const handleActivitySaved = useCallback('));
const action=source.slice(source.indexOf('function ActivityActionContent('),source.indexOf('function VoyagerSeasonIcon('));
const {outputFiles}=await build({stdin:{contents:`import React,{useState,useRef,useCallback}from'react';import{createRoot}from'react-dom/client';import ActivityOverlapNavigator from './src/ActivityOverlapNavigator';import{cycleActivityIndex}from'./src/activityOverlaps';
const activity={id:'walk',pfp_type:'Voyager',name:'Afternoon Walk',trail_name:null,text_description:'The actual activity description.',corrected_distance:4.33,distance_made_good:3.49,started_at:'2026-12-01T16:11:00Z'};
const useProjectActivityImages=()=>({activityImages:[],reloadActivityImages:()=>{}});const getActivityImagePublicUrl=()=>'';const formatKilometers=n=>n+' km';const formatActivityDateTime=()=> '1 Dec 2026';const isProjectOwner=()=>false;const VoyagerSeasonIcon=()=>null;const renderActivityParagraph=(text,index)=><p key={index}>{text}</p>;
${action}
${story}
function Test(){const[selectedActivity,setSelectedActivity]=useState(null);const[activitiesAtClick,setActivitiesAtClick]=useState(null);const[selectedActivityAnimationKey,setSelectedActivityAnimationKey]=useState(0);const cycleFocus=useRef(null);const editedActivities=useRef(new Map());const setMobileMode=()=>{};const setDesktopContentTab=()=>{};const[mapFocusActivityId,setMapFocusActivityId]=useState(null);const[mapFocusActivityKey,setMapFocusActivityKey]=useState(0);const[mapProgressFocusActivityId,setMapProgressFocusActivityId]=useState(null);const[mapProgressFocusActivityKey,setMapProgressFocusActivityKey]=useState(0);
${handlers}
${focus}
return <main style={{maxWidth:800,padding:16}}><button onClick={()=>handleMapActivitiesSelect([activity],'progress')}>Click progress marker</button><output data-camera>{JSON.stringify({mapFocusActivityId,mapFocusActivityKey,mapProgressFocusActivityId,mapProgressFocusActivityKey})}</output>{selectedActivity&&<ActivityStory key={selectedActivity.id+'-'+selectedActivityAnimationKey} activity={selectedActivity} session={null} onActivitySaved={()=>{}} onBack={handleBackToIntro} onFocusActivity={handleActivityFocus} onFocusProgressPosition={handleProgressPositionFocus} activityNavigation={activityNavigation}/>}</main>}
createRoot(document.getElementById('root')).render(<Test/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',loader:{'.css':'empty'}});
const css=readFileSync('src/styles.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:`<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><style>${css} [data-camera]{display:none}</style><div id='root'></div><script src='/app.js'></script>`)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{for(const width of [1440,390,320]){const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}`);await page.getByRole('button',{name:'Click progress marker'}).click();await page.getByRole('heading',{name:'Afternoon Walk'}).waitFor();await page.getByText('The actual activity description.',{exact:true}).waitFor();assert.equal(await page.getByText('Progress reflections will appear here.').count(),0);await page.getByRole('button',{name:'Zoom to Activity',exact:true}).click();let camera=JSON.parse(await page.locator('[data-camera]').textContent());assert.equal(camera.mapFocusActivityId,'walk');assert.equal(camera.mapFocusActivityKey,1);await page.getByRole('button',{name:'Zoom to Progress',exact:true}).click();camera=JSON.parse(await page.locator('[data-camera]').textContent());assert.equal(camera.mapProgressFocusActivityId,'walk');assert.equal(camera.mapProgressFocusActivityKey,1);assert.equal(await page.getByRole('heading',{name:'Afternoon Walk'}).count(),1,'zoom keeps activity page');await page.getByRole('button',{name:'Back to Project Far Point'}).click();assert.equal(await page.getByRole('heading',{name:'Afternoon Walk'}).count(),0);assert.equal(await page.getByRole('button',{name:'Zoom to Activity',exact:true}).count(),0,'zoom controls leave with activity');assert.deepEqual(errors,[]);await page.close();console.log('PASS '+width+'px: progress marker opens activity, both zoom controls preserve it, controls disappear on leaving');}}finally{await browser.close();server.close();}
