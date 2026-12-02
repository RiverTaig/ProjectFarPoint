import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const kind of ['activity', 'route']) {
  const source = readFileSync(new URL(`../supabase/functions/strava-import-${kind}/index.ts`, import.meta.url), 'utf8');
  const calculation = source.slice(source.indexOf('    let distanceMadeGood:'), source.indexOf('    const { data: importedActivity'))
    .replace(': number | null', '');
  const calculate = new Function('serviceClient', 'pfpType', `return (async () => {
    const user = { id: 'owner' }, geometry = { type: 'LineString' }, startedAt = '2026-12-01T23:13:00Z';
    const activity = { id: 123, distance: 2039 }, route = { distance: 2039 }, routeIdString = '456';
    const cleanNumber = Number;
    ${calculation}
    return distanceMadeGood;
  })()`);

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
