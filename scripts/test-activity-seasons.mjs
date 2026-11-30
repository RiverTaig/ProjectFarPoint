import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getActivitySeason } from '../src/activitySeason.ts';
const boundaries = [['01-01','winter'],['03-21','winter'],['03-22','spring'],['06-20','spring'],['06-21','summer'],['09-21','summer'],['09-22','fall'],['12-20','fall'],['12-21','winter'],['12-31','winter']];
const opposite = {winter:'summer',spring:'fall',summer:'winter',fall:'spring'};
test('retains northern cutoffs and reverses every cutoff in the south', () => {
  for (const [day,season] of boundaries) {
    const date = `2027-${day}T12:00:00Z`;
    assert.equal(getActivitySeason(date,45),season);
    assert.equal(getActivitySeason(date,-41),opposite[season]);
    assert.equal(getActivitySeason(date,0),season);
  }
});
test('January and February are summer in New Zealand and winter in the north', () => {
  for (const month of ['01','02']) {
    assert.equal(getActivitySeason(`2027-${month}-15T12:00:00Z`,-41.3),'summer');
    assert.equal(getActivitySeason(`2027-${month}-15T12:00:00Z`,45.6),'winter');
  }
});
test('UTC interpretation is stable across viewer time zones', () => {
  assert.equal(getActivitySeason('2027-03-22T01:00:00+13:00',-41),'summer');
  assert.equal(getActivitySeason('2027-03-22T13:00:00+13:00',-41),'fall');
});
test('missing dates or unknown coordinates do not show a misleading season', () => {
  for (const date of [null,'','invalid']) assert.equal(getActivitySeason(date,-41),null);
  for (const latitude of [null,undefined,NaN,Infinity,91]) assert.equal(getActivitySeason('2027-01-15',latitude),null);
});
