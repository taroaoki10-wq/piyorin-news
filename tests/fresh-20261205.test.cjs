// 新しい版を自分で取りに行く（2026-12-05。iPhone で前のページが残り、デザインが変わらなかった件）
const test=require('node:test');const assert=require('node:assert');const fs=require('fs');const path=require('path');const vm=require('vm');
const html=fs.readFileSync(path.join(__dirname,'..','docs','index.html'),'utf8');
const SRC=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('window.PiyoFresh='));
async function run(opts={}){const {now='2026.12.05-2',served='2026.12.05-3',classes=[],tried='',protocol='https:'}=opts;
  const store={};if(tried)store['piyo-ver-reload']=tried;let reloads=0,fetches=[];const listeners={};
  const c={window:{},document:{querySelector:()=>({content:now}),documentElement:{classList:{contains:k=>classes.includes(k)}},addEventListener:(t,f)=>{listeners[t]=f},visibilityState:'visible'},
    location:{protocol,pathname:'/piyorin-news/',reload:()=>{reloads++}},
    sessionStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v}},
    fetch:async(u,o)=>{fetches.push([u,o]);return {ok:true,text:async()=>`<meta name="piyo-ver" content="${served}">`}},Date,RegExp};
  const timers=[];c.setTimeout=(fn,ms)=>{timers.push(ms);return 0};vm.runInNewContext(SRC,c);if(!opts.noCheck)await c.window.PiyoFresh.check();
  return {reloads,fetches,store,listeners,timers,api:c.window.PiyoFresh};
}
test('仕組みがページの頭（<body> の直後）にある',()=>{assert.ok(SRC);assert.ok(html.indexOf('window.PiyoFresh=')<html.indexOf('id="splash"'))});
test('版がちがえば、覚えたページを使わずに取り直して 1 回だけ読み直す',async()=>{
  const r=await run();assert.equal(r.reloads,1);assert.equal(r.fetches[0][0],'/piyorin-news/');assert.equal(r.fetches[0][1].cache,'reload');assert.equal(r.store['piyo-ver-reload'],'2026.12.05-3');
});
test('同じ版なら読み直さない',async()=>{assert.equal((await run({served:'2026.12.05-2'})).reloads,0)});
test('ぴよ・購入の記録・記事を開いている間は読み直さない',async()=>{for(const k of ['piyo-open','buy-open','reader-open'])assert.equal((await run({classes:[k]})).reloads,0,k)});
test('同じ版で 2 回は読み直さない（空回りしない）',async()=>{assert.equal((await run({tried:'2026.12.05-3'})).reloads,0)});
test('ファイルで開いたときは何もしない・アプリに戻ったときも確かめる',async()=>{
  const r=await run({protocol:'file:'});assert.equal(r.fetches.length,0);
  const r2=await run({served:'2026.12.05-2'});assert.equal(typeof r2.listeners.visibilitychange,'function');
});
test('版の印を読む',async()=>{const r=await run({served:'2026.12.05-2'});assert.equal(r.api.pick('<meta name="piyo-ver" content="x-1">'),'x-1');assert.equal(r.api.pick('なし'),'')});
test('開いた直後は取り直さず、6 秒あとから（オープニング画面と記事の読み込みを先に）',async()=>{const r=await run({noCheck:true});assert.equal(r.fetches.length,0);assert.deepEqual(r.timers,[6000])});
test('画面の外の記事のまとまりは、描画をあとにする',()=>{assert.match(html,/#feed \.day\{content-visibility:auto;contain-intrinsic-size:auto 480px\}/)});
