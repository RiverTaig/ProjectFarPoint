// Real renderer + browser network check. No requests are sent to YouTube.
// Requires playwright under OS temp pfp-browser-test and installed Chrome.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import ts from 'typescript';
const require=createRequire(join(tmpdir(),'pfp-browser-test','package.json'));
const {chromium}=require('playwright');
const source=ts.createSourceFile('main.tsx',readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const functions=['parseYouTubeStartSeconds','getYouTubeEmbedUrl','splitTrailingUrlPunctuation','parseQuotedAttributes','renderActivityParagraph'];
const constants=['videoShortcodeOrYouTubeUrlPattern','quotedAttributePattern','trailingUrlPunctuationPattern'];
const extracted=source.statements.filter(node=>ts.isFunctionDeclaration(node)&&functions.includes(node.name?.text)||ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>constants.includes(d.name.getText(source)))).map(node=>node.getText(source)).join('\n');
const paragraphs=['{Video url="https://youtube.com/shorts/Syso4sje4UM?is=YFTrqWXFeUENExKT"}','{Video url="https://www.youtube.com/watch?v=Syso4sje4UM&t=1m2s" caption="Trail"}','https://youtu.be/Syso4sje4UM'];
const {outputFiles}=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';${extracted}\nconst paragraphs=${JSON.stringify(paragraphs)};createRoot(document.getElementById('root')).render(<>{paragraphs.flatMap((text,i)=>renderActivityParagraph(text,i,[],()=>{}))}</>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'}});
const server=createServer((req,res)=>{res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?outputFiles[0].text:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><div id="root"></div><script src="/app.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const requests=[];
 await page.route('https://www.youtube-nocookie.com/**',async route=>{requests.push({url:route.request().url(),headers:await route.request().allHeaders()});await route.fulfill({status:200,contentType:'text/html',body:'<p>Test player</p>'});});
 await page.goto(origin+'/activity/private-path?example=not-for-youtube');
 await page.waitForFunction(()=>document.querySelectorAll('iframe').length===3);
 for(const frame of await page.locator('iframe').all()){
  await frame.scrollIntoViewIfNeeded();assert.equal(await frame.getAttribute('referrerpolicy'),'strict-origin-when-cross-origin');
 }
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('iframe')).every(el=>el.contentWindow));
 // Wait for intercepted document requests, rather than depending on live YouTube playback.
 const deadline=Date.now()+5000;while(requests.length<3&&Date.now()<deadline)await page.waitForTimeout(50);
 assert.equal(requests.length,3);
 for(const request of requests){assert.equal(request.headers.referer,origin+'/');assert.equal(new URL(request.url).pathname,'/embed/Syso4sje4UM');}
 assert.ok(requests.some(request=>new URL(request.url).searchParams.get('start')==='62'));
 assert.ok(requests.every(request=>!new URL(request.url).searchParams.has('is')));
 console.log('PASS: Shorts, watch, and short links render the right video; embeds send only the site origin despite no-referrer page settings; timestamps work and sharing tags are dropped.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
