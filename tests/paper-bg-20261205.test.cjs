// 背景を厚紙の質感に（2026-12-05）。ライトとダークの両方・張りついて残る帯も同じ質感
const test=require('node:test');const assert=require('node:assert');const fs=require('fs');const path=require('path');
const DOCS=path.join(__dirname,'..','docs');
const html=fs.readFileSync(path.join(DOCS,'index.html'),'utf8');
const css=html.slice(html.indexOf('<style>'),html.indexOf('</style>'));
test('厚紙の素材がある（ライト・ダーク。重すぎない）',()=>{
  for(const f of ['paper-l.png','paper-d.png']){const n=fs.statSync(path.join(DOCS,'deco',f)).size;assert.ok(n>5000&&n<150000,`${f} ${n}`);}
});
test('ライトとダークで素材が切りかわる（OS に合わせる・手で選ぶの両方）',()=>{
  assert.match(css,/:root\{--paper:url\("deco\/paper-l\.png"\)\}/);
  assert.match(css,/@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{--paper:url\("deco\/paper-d\.png"\)\}\}/);
  assert.match(css,/:root\[data-theme="dark"\]\{--paper:url\("deco\/paper-d\.png"\)\}/);
});
test('ページの地に敷き、張りつく帯とオープニングにも同じ質感',()=>{
  assert.match(css,/html\{background:var\(--bg\) var\(--paper\) 0 0\/192px 192px repeat\}/);
  assert.match(css,/body\{background:transparent\}/);
  assert.match(css,/\.toolbar,\.tabs,\.top-band,\.splash\{background-image:var\(--paper\)/);
});
