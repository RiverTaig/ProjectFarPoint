import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
const require = createRequire(join(tmpdir(), 'pfp-browser-test', 'package.json'));
const { chromium } = require('playwright');
const { outputFiles } = await build({
  entryPoints: ['src/activityDirectionOverlay.ts'], bundle: true, write: false,
  format: 'iife', globalName: 'directions', plugins: [{ name: 'point-fixture', setup(b) {
    b.onResolve({ filter: /@arcgis\/core\/geometry\/Point.js/ }, () => ({ path: 'point', namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default class Point { constructor(p) { Object.assign(this,p); } }' }));
  } }],
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
  const css = readFileSync('src/styles.css', 'utf8').match(/\.activity-direction-overlay\s*\{[^}]+\}/)[0];
  await page.setContent(`<style>${css}</style><div id="host" style="position:relative;width:600px;height:400px;background:#aaa"><svg width="600" height="400" style="position:absolute"><path d="M20 100H580" stroke="#33c6ff" stroke-width="5"/><path d="M20 300H580" stroke="#a6e031" stroke-width="5"/></svg><button id="map-click" style="position:absolute;left:200px;top:200px">Map</button></div>`);
  await page.addScriptTag({ content: outputFiles[0].text });
  const count = await page.evaluate(async () => {
    window.watchers = [];
    window.removed = false;
    window.view = {
      ready: true, stationary: true, scale: 20000, width: 600, height: 400,
      groundView: {}, toScreen: p => ({ x: p.longitude, y: p.latitude }),
      watch(keys, cb) { watchers.push(cb); return { remove() { window.removed = true; } }; },
    };
    window.graphics = [
      { visible: true, geometry: { type: 'polyline', paths: [[[20,100],[580,100]]] } },
      { visible: true, geometry: { type: 'polyline', paths: [[[20,300],[580,300],[20,300]]] } },
    ];
    window.selected = null;
    window.overlay = directions.attachActivityDirectionOverlay(view, document.querySelector('#host'), () => selected);
    await new Promise(requestAnimationFrame);
    return document.querySelectorAll('.activity-direction-overlay path').length;
  });
  assert.equal(count, 0);
  await page.evaluate(async () => { window.selected = graphics[0]; overlay.refresh(); await new Promise(requestAnimationFrame); });
  const forwardMarks = await page.locator('.activity-direction-overlay path').evaluateAll(marks => marks.map(m => ({ d: m.getAttribute('d'), transform: m.getAttribute('transform') })));
  assert.ok(forwardMarks.length >= 5);
  assert.ok(forwardMarks.every(m => m.transform.includes(' 100)') && !m.d.includes('M-2 -3')));
  await page.evaluate(async () => { window.selected = graphics[1]; overlay.refresh(); await new Promise(requestAnimationFrame); });
  const returnMarks = await page.locator('.activity-direction-overlay path').evaluateAll(marks => marks.map(m => ({ d: m.getAttribute('d'), transform: m.getAttribute('transform') })));
  assert.ok(returnMarks.length >= 5);
  assert.ok(returnMarks.every(m => m.transform.includes(' 300)') && m.d.includes('M-2 -3')));
  await page.evaluate(async () => { window.selected = null; overlay.refresh(); await new Promise(requestAnimationFrame); });
  assert.equal(await page.locator('.activity-direction-overlay path').count(), 0);
  await page.evaluate(async () => { window.selected = graphics[0]; overlay.refresh(); await new Promise(requestAnimationFrame); });
  if (process.env.PFP_DIRECTION_SCREENSHOT) {
    await page.screenshot({ path: process.env.PFP_DIRECTION_SCREENSHOT });
  }
  assert.equal(await page.locator('.activity-direction-overlay').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  await page.locator('#map-click').click();
  await page.evaluate(() => { view.stationary = false; watchers[0](); });
  assert.equal(await page.locator('.activity-direction-overlay').evaluate(el => getComputedStyle(el).visibility), 'hidden');
  await page.evaluate(async () => { view.stationary = true; view.toScreen = p => ({ x: p.latitude, y: 600-p.longitude }); watchers[0](); await new Promise(requestAnimationFrame); });
  assert.ok((await page.locator('.activity-direction-overlay path').first().getAttribute('transform')).includes('rotate(-90)'));
  await page.evaluate(async () => { view.scale = 24001; watchers[0](); await new Promise(requestAnimationFrame); });
  assert.equal(await page.locator('.activity-direction-overlay path').count(), 0);
  await page.evaluate(async () => { view.scale = 24000; watchers[0](); await new Promise(requestAnimationFrame); });
  assert.ok(await page.locator('.activity-direction-overlay path').count() > 0);
  await page.evaluate(() => overlay.remove());
  assert.equal(await page.locator('.activity-direction-overlay').count(), 0);
  assert.equal(await page.evaluate(() => removed), true);
  console.log('PASS: only selected activity gets arrows; switching and clearing selection update immediately; camera, scale threshold, click-through and cleanup checks pass.');
} finally { await browser.close(); }
