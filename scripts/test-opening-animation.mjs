import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
const source = ts.createSourceFile('main.tsx', readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const destination = { longitude: -122.64, latitude: 45.56 };
const opening = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'playOpeningGlobeAnimation');
function harness(reducedMotion = false) {
  const frames = [], cameras = [], moves = [];
  let camera = { position: { longitude:174, latitude:-41, z:28000000 } };
  const view = { interacting:false, get camera(){return camera;}, set camera(value){camera=value;cameras.push(value);}, async goTo(target,options){moves.push({target,options});} };
  const context = vm.createContext({ Camera:class{constructor(properties){Object.assign(this,properties);}}, window:{matchMedia:()=>({matches:reducedMotion}),requestAnimationFrame:callback=>frames.push(callback)} });
  vm.runInContext(ts.transpile(opening.getText(source), {target:ts.ScriptTarget.ES2022}),context);
  return {view,frames,cameras,moves,run:(cancelled=()=>false)=>context.playOpeningGlobeAnimation(view,cancelled,destination),step:now=>frames.shift()?.(now)};
}
test('a cancelled opening never moves or schedules a frame', async () => {
  const h=harness();await h.run(()=>true);assert.equal(h.frames.length,0);assert.equal(h.cameras.length,0);
});
test('cancellation and direct map interaction stop the continuous animation', async () => {
  for(const interaction of [false,true]) {
    const h=harness();let cancelled=false;const pending=h.run(()=>cancelled);h.step(0);
    if(interaction)h.view.interacting=true;else cancelled=true;
    h.step(16);await pending;assert.equal(h.cameras.length,1);assert.equal(h.frames.length,0);
  }
});
test('one continuous pan travels west over Asia and smoothly reaches the activity', async () => {
  const h=harness();const pending=h.run();
  for(let now=0;h.frames.length;now+=16)h.step(now);
  await pending;
  assert.equal(h.moves.length,0,'normal animation never restarts goTo at waypoints');
  assert.ok(h.cameras.length>900);
  const points=h.cameras.map(camera=>camera.position);
  assert.equal(points[0].longitude,174);assert.equal(points[0].latitude,-41);
  assert.ok(points.some(p=>p.longitude>=80&&p.longitude<=120&&p.latitude>20&&p.latitude<65),'pan crosses Asia');
  for(let i=1;i<points.length;i++)assert.ok(points[i].longitude<points[i-1].longitude,'westward movement never pauses or reverses');
  for(let i=2;i<points.length;i++) {
    const before=points[i-1].longitude-points[i-2].longitude;
    const after=points[i].longitude-points[i-1].longitude;
    assert.ok(Math.abs(after-before)<0.01,'pan speed changes smoothly');
    assert.ok(points[i].z<=points[i-1].z+0.000001,'zoom never pulls back between stages');
  }
  const final=points.at(-1);assert.ok(Math.abs(final.longitude-destination.longitude)<1e-9);assert.equal(final.latitude,destination.latitude);assert.equal(final.z,6500000);
});
test('reduced motion still uses a single non-animated move', async () => {
  const h=harness(true);await h.run();assert.equal(h.frames.length,0);assert.equal(h.moves.length,1);assert.equal(h.moves[0].options.animate,false);assert.equal(h.moves[0].target.position.longitude,destination.longitude);
});

function centerFor(activities) {
  const declarations = source.statements.filter(node => ts.isFunctionDeclaration(node) && ['getRecentActivityCenter', 'normalizeLongitude'].includes(node.name?.text));
  const context = vm.createContext({});
  vm.runInContext(ts.transpile(declarations.map(node => node.getText(source)).join('\n'), { target: ts.ScriptTarget.ES2022 }), context);
  return context.getRecentActivityCenter(activities);
}
const activity = (created_at, coordinates, started_at = '2026-01-01') => ({ created_at, started_at, geometry_simplified_medium: { coordinates } });
test('opening uses the newest upload with valid geometry and centers the whole activity', () => {
  const center = centerFor([
    activity('2026-12-14', [[10, 10], [12, 14]], '2026-12-14'),
    activity('2026-12-15', [[-123, 45], [-121, 47]], '2026-01-01'),
    activity('2026-12-16', [[NaN, 20]]),
  ]);
  assert.equal(center.longitude, -122);
  assert.equal(center.latitude, 46);
});
test('opening handles full geometry, missing tracks and date-line routes', () => {
  assert.equal(centerFor([]), null);
  const center = centerFor([{ created_at:'2026-12-15', geometry_geojson:{coordinates:[[179, 10], [-179, 12]]}}]);
  assert.equal(Math.abs(center.longitude), 180);
  assert.equal(center.latitude, 11);
});
