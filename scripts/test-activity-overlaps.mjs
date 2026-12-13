import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';
import { uniqueActivitiesAtPoint, cycleActivityIndex } from '../src/activityOverlaps.ts';

const activities = [
  { id: 'older', started_at: '2026-11-01' },
  { id: 'newer', started_at: '2026-12-01' },
];
assert.deepEqual(uniqueActivitiesAtPoint([...activities, activities[0]]).map(a => a.id), ['newer', 'older']);
assert.deepEqual(uniqueActivitiesAtPoint([{id:'b'}, {id:'a'}]).map(a=>a.id), ['a','b']);
assert.equal(cycleActivityIndex(0, -1, 4), 3);
assert.equal(cycleActivityIndex(3, 1, 4), 0);
assert.equal(cycleActivityIndex(0, 1, 1), 0);
assert.equal(cycleActivityIndex(0, 1, 0), -1);

// Exercise the actual SceneView click handler with synthetic hit results.
const source = readFileSync('src/main.tsx', 'utf8');
const start = source.indexOf('    let clickSequence = 0;');
const end = source.indexOf('    return () => {', start);
const { code } = await transform(source.slice(start, end), {loader:'ts'});
let click;
let results = [];
let resolver;
let selections = [];
let cameraMoves = 0;
const context = {
  view: {
    on(event, handler) { click=handler; },
    hitTest() { return resolver ? new Promise(resolve=>resolver(resolve)) : Promise.resolve({results}); },
    goTo() { cameraMoves++;return Promise.resolve(); },
  },
  importedActivitiesLayer: {}, progressMarkerLayer: {graphics:{length:1}}, equatorLayer: {}, onCreditOpen() {},
  isDestroyed:false, uniqueActivitiesAtPoint,
  focusedProgressLayer:{removeAll(){}},
  selectedProgressGraphic:{current:null}, selectedActivityGraphic:{current:null},
  createProgressMarkerSymbol:(activity,selected)=>({id:activity.id,selected}),
  createActivityLineSymbol:(activity,selected)=>({id:activity.id,selected}),
  onMapActivitiesSelect:(activities,mode)=>selections.push({ids:activities.map(a=>a.id),mode}),
};
new Function(...Object.keys(context),code)(...Object.values(context));
const hit=(activity,progress=false)=>({graphic:{attributes:{activityId:activity.id,activity,isProgressPosition:progress},geometry:{}}});
results=[hit(activities[0]),hit(activities[1]),hit(activities[0]),{type:'ground'}];
await click({});
assert.deepEqual(selections.at(-1),{ids:['newer','older'],mode:'story'});
assert.equal(context.selectedActivityGraphic.current.attributes.activityId,'newer');
assert.equal(cameraMoves,0,'route selection preserves map camera');
results=[hit(activities[0],true),hit(activities[1],true),hit(activities[0])];
await click({});
assert.deepEqual(selections.at(-1),{ids:['newer','older'],mode:'progress'});
assert.equal(context.selectedProgressGraphic.current.attributes.activityId,'newer');
results=[];await click({});
assert.deepEqual(selections.at(-1),{ids:[],mode:'story'},'empty click clears overlap controls');
const pending=[];
resolver=resolve=>pending.push(resolve);
const earlier=click({});const later=click({});
pending[1]({results:[hit(activities[1])]});await later;
const count=selections.length;
pending[0]({results:[hit(activities[0])]});await earlier;
assert.equal(selections.length,count,'late hit-test responses cannot replace a newer selection');
console.log('PASS: deduplication, stable newest-first order, wraparound, actual route/progress hit handling, empty clicks and async ordering');
