// Rasterize the repository's SVG icon for Safari's home-screen PNG requirement.
// Uses the same local Playwright/Chrome setup as the browser verification scripts.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const require = createRequire(join(tmpdir(), 'pfp-browser-test', 'package.json'));
const { chromium } = require('playwright');
const svg = readFileSync(new URL('../public/app-icon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const [size, file] of [[180, 'apple-touch-icon.png'], [512, 'app-icon-512.png']]) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<style>html,body{margin:0;width:100%;height:100%;background:#020611}svg{display:block;width:100%;height:100%}</style>${svg}`);
    await page.screenshot({ path: fileURLToPath(new URL(`../public/${file}`, import.meta.url)) });
    await page.close();
    console.log(`Created ${file} (${size}×${size}, opaque PNG).`);
  }
} finally { await browser.close(); }
