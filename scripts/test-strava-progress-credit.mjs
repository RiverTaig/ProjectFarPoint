import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importActivityType, earnsDirectCredit } from '../supabase/functions/_shared/activityTypes.ts';

for (const kind of ['activity', 'route']) {
  const source = readFileSync(new URL(`../supabase/functions/strava-import-${kind}/index.ts`, import.meta.url), 'utf8');
  const calculation = source.slice(source.indexOf('    const activityType ='), source.indexOf('    const { data: importedActivity'))
    .replace(': number | null', '');
  const runCalculation = new Function('serviceClient', 'pfpType', 'metadata', 'importActivityType', 'earnsDirectCredit', `return (async () => {
    const user = { id: 'owner' }, geometry = { type: 'LineString' }, startedAt = '2026-12-01T23:13:00Z';
    const activity = { id: 123, distance: 2039 }, route = { distance: 2039 }, routeIdString = '456';
    const cleanNumber = Number;
    ${calculation}
    return distanceMadeGood;
  })()`);
  const calculate = (client, path, activityType='Walk') => runCalculation(client, path, {activityType}, importActivityType, earnsDirectCredit);
  for (const type of ['Kayak','Raft','Ski']) test(`${kind}: ${type} bypasses direct credit`, async () => {
    assert.equal(await calculate({rpc(){throw new Error('Non-foot activity must not calculate direct credit');}}, 'Far Point Trail', type),0);
  });

  test(`${kind}: Far Point credit uses owner and lifetime overlap RPC`, async () => {
    let called = false;
    const result = await calculate({ async rpc(name, args) {
      called = true;
      assert.equal(name, 'pfp_offline_far_point_credit_km');
      assert.equal(args.p_owner, 'owner');
      assert.equal(args.p_source, kind === 'activity' ? 'strava' : 'strava_route');
      assert.equal(args.p_distance, 2039);
      return { data: '2.039', error: null };
    } }, 'Far Point Trail');
    assert.equal(called, true);
    assert.equal(result, 2.039);
  });

  for (const type of ['Hike','Run','Snowshoe']) test(`${kind}: ${type} earns direct credit`, async () => {
    for (const path of ['Voyager','Far Point Trail']) {
      let calls=0;
      const result=await calculate({async rpc(){calls++;return{data:'1.5',error:null};}},path,type);
      assert.equal(result,1.5);assert.equal(calls,1);
    }
  });

  test(`${kind}: Voyager keeps its seasonal calculation`, async () => {
    assert.equal(await calculate({ async rpc(name) {
      assert.equal(name, 'pfp_distance_made_good_km');
      return { data: '1.5', error: null };
    } }, 'Voyager'), 1.5);
  });

  test(`${kind}: calculation errors prevent saving a blank credit`, async () => {
    const failure = new Error('Calculation failed');
    await assert.rejects(calculate({ async rpc() { return { error: failure }; } }, 'Far Point Trail'), failure);
  });
}
