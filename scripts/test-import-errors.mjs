import assert from 'node:assert/strict';
import { importErrorMessage } from '../supabase/functions/_shared/importError.ts';
assert.equal(importErrorMessage({message:'canceling statement due to statement timeout',code:'57014'}),
  'canceling statement due to statement timeout (57014)');
assert.equal(importErrorMessage({message:'permission denied for function',code:'42501'}),
  'permission denied for function (42501)');
assert.equal(importErrorMessage(new Error('Strava is unavailable.')), 'Strava is unavailable.');
assert.equal(importErrorMessage({message:'Database error'}),'Database error');
assert.match(importErrorMessage(null), /Edge Function logs/);
assert.match(importErrorMessage({message:123}), /Edge Function logs/);
console.log('PASS: database timeouts and permissions retain their messages and codes; normal errors and unknown failures are handled.');
