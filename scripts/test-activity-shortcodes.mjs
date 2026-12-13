import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const source=ts.createSourceFile('main.tsx',readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const functions=['parseYouTubeStartSeconds','getYouTubeEmbedUrl','splitTrailingUrlPunctuation','parseQuotedAttributes','renderActivityParagraph','renderActivityImageFigure','renderExternalActivityImageFigure','renderActivityImageCarousel','ActivityImageCarousel'];
const constants=['videoShortcodeOrYouTubeUrlPattern','quotedAttributePattern','trailingUrlPunctuationPattern'];
const code=source.statements.filter(node=>ts.isFunctionDeclaration(node)&&functions.includes(node.name?.text)||ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>constants.includes(d.name.getText(source)))).map(node=>node.getText(source)).join('\n');
const context=vm.createContext({React,URL,useState:React.useState,useEffect:React.useEffect,useRef:React.useRef,getActivityImagePublicUrl:image=>'https://example.test/'+image.name+'.jpg'});
const videoSource=ts.createSourceFile('ActivityVideo.tsx',readFileSync(new URL('../src/ActivityVideo.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const videoComponent=videoSource.statements.find(node=>ts.isFunctionDeclaration(node)).getText(videoSource).replace('export default ', '');
vm.runInContext(ts.transpileModule(videoComponent+'\n'+code,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,module:ts.ModuleKind.None}}).outputText,context);
const images=[{id:'one',name:'Mom',caption:'Mom'},{id:'two',name:'view',caption:'The view'}];
const render=(text)=>renderToStaticMarkup(React.createElement(React.Fragment,null,...context.renderActivityParagraph(text,0,images,()=>{})));
test('single images accept straight, smart, and mixed double quotes with optional spacing',()=>{
 for(const shortcode of ['{Image name="Mom"}','{Image name=\u201cMom\u201d}','{Image name = \u201cMom\u201d}','{Image name=\u201cMom"}','{Image name="mom"}']){
  const html=render(shortcode);assert.ok(html.includes('src="https://example.test/Mom.jpg"'),shortcode);assert.ok(!html.includes('{Image'),shortcode);
 }
});
test('smart-quoted carousel attributes resolve saved images',()=>{
 const html=render('{ImageCarousel images=\u201cMom,view\u201d}');assert.match(html,/route-story-carousel/);assert.match(html,/Mom.jpg/);assert.match(html,/1 \/ 2/);
});
test('smart-quoted video URL and caption embed correctly',()=>{
 const html=render('{Video url=\u201chttps://youtube.com/shorts/Syso4sje4UM\u201d caption=\u201cTrail video\u201d}');assert.match(html,/youtube-nocookie.com\/embed\/Syso4sje4UM/);assert.match(html,/<figcaption>Trail video<\/figcaption>/);
});
test('normal smart punctuation in story text is preserved',()=>{
 const text='Mom said \u201cLovely!\u201d and we didn\u2019t need an umbrella.';assert.ok(render(text).includes(text));
});
