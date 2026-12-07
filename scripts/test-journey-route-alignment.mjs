import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {transform} from 'esbuild';
const source=ts.createSourceFile('main.tsx',readFileSync('src/main.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const functions=['degreesToRadians','radiansToDegrees','normalizeLongitude','toVector','toLatLon','dot','normalize','greatCirclePoint','splitPathAtAntimeridian','createAntipodalRoutePath','createVoyagerRoutePath','createFarPointTrailPath','clampJourneyProgressKilometers','createVoyagerProgressPath','createFarPointProgressPath','getGreatCirclePosition'];
const constants=['journeyRouteCache','voyagerStart','voyagerWaypoint','farPointTrailWaypoint','halfJourneyKilometers'];
const snippets=source.statements.filter(n=>ts.isFunctionDeclaration(n)?functions.includes(n.name?.text):ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>constants.includes(d.name.getText(source)))).map(n=>n.getText(source));
const {code}=await transform(snippets.join('\n'),{loader:'ts'});
const route=new Function(`${code};return {${[...functions,...constants].join(',')}};`)();
const close=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
function meters(a,b){
 const toRad=x=>x*Math.PI/180;
 const dLat=toRad(a[1]-b[1]),dLon=toRad(a[0]-b[0]);
 return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.sin(dLat/2)**2+Math.cos(toRad(a[1]))*Math.cos(toRad(b[1]))*Math.sin(dLon/2)**2)));
}
for(const [guide,progress,waypoint] of [
 [route.createVoyagerRoutePath,route.createVoyagerProgressPath,route.voyagerWaypoint],
 [route.createFarPointTrailPath,route.createFarPointProgressPath,route.farPointTrailWaypoint],
]){
 const full=guide();
 assert.ok(full.flat().length>10000,'Guide must be dense enough for close zoom');
 for(const path of full)for(let i=1;i<path.length;i++)assert.ok(Math.abs(path[i][0]-path[i-1][0])<=180,'No line across the date line');
 assert.deepEqual(progress(0),[]);assert.deepEqual(progress(-5),[]);
 assert.deepEqual(progress(20038),full);assert.deepEqual(progress(40000),full);
 for(const distance of [.001,1,2,13.7,20.127,65.3,500,1000,5000,10000,17000,20037.999]){
  const partial=progress(distance);
  for(let p=0;p<partial.length;p++){
   const actual=partial[p],expected=full[p];
   for(let i=0;i<actual.length-1;i++){close(actual[i][0],expected[i][0]);close(actual[i][1],expected[i][1]);}
   const end=actual.at(-1),a=expected[actual.length-2],b=expected[actual.length-1];
   // The final endpoint must be on the very same straight guide segment.
   const cross=(end[0]-a[0])*(b[1]-a[1])-(end[1]-a[1])*(b[0]-a[0]);
   assert.ok(Math.abs(cross)<1e-9,'Progress endpoint must lie on the guide');
  }
  const exact=route.getGreatCirclePosition(route.voyagerStart,waypoint,distance);
  const error=meters(partial.at(-1).at(-1),[exact.longitude,exact.latitude]);
  assert.ok(error<1,`Endpoint must remain within one meter of exact credited position; error ${error}`);
 }
 const previous=progress(63.6);progress(100);assert.deepEqual(progress(63.6),previous,'Cached route must not be mutated by animation');
}
assert.equal(route.journeyRouteCache.size,2,'Each journey is cached once, not rebuilt per animation frame');
console.log('PASS: both journeys share dense guide/progress vertices and final segments; zero/full/partial progress, endpoint accuracy, date-line splitting and immutable cache verified.');
