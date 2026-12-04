// 注目の記事と購入記録の札を、はさみで切ったような枠と斜線のかすれの柄に（2026-12-05）
const test=require('node:test');const assert=require('node:assert');const fs=require('fs');const path=require('path');
const DOCS=path.join(__dirname,'..','docs');
const html=fs.readFileSync(path.join(DOCS,'index.html'),'utf8');
const css=html.slice(html.indexOf('<style>'),html.indexOf('</style>'));
test('枠と柄の素材がそろっている',()=>{
  for(const f of ['hatch-soft-d.png','hatch-soft-l.png','wob-1.svg','wob-2.svg','wob-3.svg'])assert.ok(fs.statSync(path.join(DOCS,'deco',f)).size>200,f);
});
test('切り口の形は波にしない（直線だけで、ふちの振れが小さい）',()=>{
  for(const n of [1,2,3]){const s=fs.readFileSync(path.join(DOCS,'deco',`wob-${n}.svg`),'utf8');
    assert.match(s,/preserveAspectRatio="none"/);assert.doesNotMatch(s,/ Q/);
    const ys=[...s.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map(m=>+m[2]).filter(y=>y<3);assert.ok(Math.max(...ys)-Math.min(...ys)<1.6,`wob-${n} の上のふち`);}
});
test('注目の記事（明るい・暗い）と購入記録の札に、切り口と柄が付き、角丸と影が外れる',()=>{
  assert.match(css,/\.hero \.feat,\.hero \.feat\.lead,#buy-list \.by-card\{border:0;border-radius:0;box-shadow:none;background-image:var\(--cut-tex\)/);
  assert.match(css,/mask:url\("deco\/wob-2\.svg"\)/);assert.match(css,/-webkit-mask:url\("deco\/wob-2\.svg"\)/);
  assert.match(css,/@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{--cut-tex:url\("deco\/hatch-soft-l\.png"\)\}\}/);
  assert.match(css,/:root\[data-theme="dark"\]\{--cut-tex:url\("deco\/hatch-soft-l\.png"\)\}/);
  // 柄は background-image だけで足す（色は今までの物を残す）
  assert.doesNotMatch(css.slice(css.indexOf('はさみで切ったような枠')),/\.feat[^{]*\{[^}]*background:/);
});
test('枠の外の線は切り口で消えるので、キーで選んだ印を内側に出す',()=>{
  assert.match(css,/\.hero \.feat:focus-visible\{outline:none;box-shadow:inset 0 0 0 2px var\(--caramel\)\}/);
});
