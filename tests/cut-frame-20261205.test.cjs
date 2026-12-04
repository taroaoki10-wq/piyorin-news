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
test('黄色を少し淡く（#FBDB16 → #FCE14A）。星の色はそのまま',()=>{
  assert.match(css,/--yolk:#FCE14A;/);assert.match(css,/--c-official:#FCE14A;/);assert.match(css,/--k-sale:#FCE14A;/);
  assert.match(html,/<meta name="theme-color" content="#FCE14A">/);assert.match(css,/--star:#FBDB16;/);
  assert.match(fs.readFileSync(path.join(DOCS,'manifest.webmanifest'),'utf8'),/"theme_color": "#FCE14A"/);
});
test('種類・あと何日・分類の札は、丸すぎない角（6px）',()=>{
  assert.match(css,/\.tag,\.cd,\.ktag,\.by-cat,\.trash-item \.why\{border-radius:6px\}/);
  assert.ok(css.indexOf('.tag,.cd,.ktag,.by-cat,.trash-item .why{border-radius:6px}')>css.indexOf('.tag{'),'元の .tag より後ろで効く');
});
test('スマホの近日の予定の札も切り口と柄（PC はそのまま）',()=>{
  assert.doesNotMatch(css,/#events\{padding:2px 16px/);
  assert.match(css,/@media \(max-width:620px\)\{#events \.ev,#events \.ev:last-child\{border:0;border-radius:0;background-image:var\(--cut-tex\)/);
  assert.ok(css.indexOf('#events .ev,#events .ev:last-child{border:0')>css.indexOf('.ev,.ev:last-child{flex:0 0 76%'),'スマホの元の札より後ろで効く');
});
test('丸いボタン・入力欄が残らない（押す物・札は 6px、面は 8px。点・線・アイコンの丸だけ残す）',()=>{
  const left=[...css.matchAll(/([^{}]+)\{[^{}]*border-radius:(99px|999px|50%)/g)].map(m=>m[1].trim().split('\n').pop());
  const ok=/\.yolk|\.stamp i|sync-dot|splash|ptr-ball|fresh-bar i|fresh-tag::before|\.bar\.thin|\.legend i|piyo-wx-bar|scrollbar/;
  assert.deepEqual(left.filter(s=>!ok.test(s)),[]);
  assert.match(css,/\.run-modal\{[^}]*border-radius:8px/);assert.match(css,/\.piyo-bar\{[^}]*border-radius:6px/);assert.match(css,/\.seg button\{[^}]*border-radius:6px/);
});
