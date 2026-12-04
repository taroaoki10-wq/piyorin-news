// ぴよりんニュースモデル（2026-12-03）：指示の文と口調の直しは Claude Pet の元の写し（docs/piyo-model.js）を読む
//   口調の直しの表（piyo-model-cases.json）・直書きが残っていないこと・学び（lessons）・Mac への本文の印・「ちがうよ」を Mac へ送ること
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const plain=v=>JSON.parse(JSON.stringify(v));
const html=read('docs/index.html');
const MODEL_SRC=read('docs/piyo-model.js');
const part=(from,to)=>{const i=html.indexOf(from);assert.ok(i>=0,from);const j=html.indexOf(to,i);assert.ok(j>i,to);return html.slice(i,j)};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const xctx={window:{},TextEncoder,TextDecoder,setTimeout,clearTimeout};
vm.runInNewContext(read('docs/piyo-extras.js'),xctx);
const X=xctx.window.PiyoExtras;
const CASES=JSON.parse(read('tests/piyo-model-cases.json'));
const LESSONS_NOTE='（ぴよへの指摘から学んだこと。答え方の注意。上の決まりが先）';
// 学びを持たせた写し（lessons は写しの中の配列。書いた時点の学び）
function modelWith(lessons){const c={};vm.createContext(c);vm.runInContext(MODEL_SRC,c);c.PiyoModel.lessons.push(...lessons);return c.PiyoModel}

test('口調の直しの表：全部の例が、写しの piyoTone とページの piyoTone で同じ答えになる',()=>{
  const M=require('../docs/piyo-model.js');
  assert.ok(CASES.cases.length>=50);
  assert.equal(CASES.v,M.v);
  const page={};vm.createContext(page);
  vm.runInContext(MODEL_SRC+part('  function piyoTone(','  // 返事の文を表示用にする')+';this.tone=piyoTone;',page);
  for(const {in:input,out} of CASES.cases){
    assert.equal(M.piyoTone(input),out,JSON.stringify(input));
    assert.equal(page.tone(input),out,'ページ: '+JSON.stringify(input));
  }
});

test('index.html に指示と口調の直書きが無く、piyo-model.js を人柄の写しより先に読み込む',()=>{
  assert.ok(!html.includes('  const SYSTEM=`'));
  assert.ok(!html.includes('あなたは、名古屋のひよこ型スイーツ'));
  assert.ok(!html.includes('丁寧語は使わない'));
  assert.ok(!html.includes("['ありませんでした','なかった']"));
  assert.ok(!html.includes('SYSTEM.split('));
  assert.match(html,/\n  const SYSTEM=PiyoModel\.system;\n/);
  assert.match(html,/\n  const SYSTEM_MAC=PiyoModel\.systemMac;\n/);
  assert.match(html,/\n  function piyoTone\(text\)\{return PiyoModel\.piyoTone\(text\)\}\n/);
  assert.equal((html.match(/function piyoTone\(/g)||[]).length,1);
  const tag='<script src="piyo-model.js?v=1"></script>',i=html.indexOf(tag);
  assert.ok(i>0);
  assert.equal((html.match(/src="piyo-model\.js/g)||[]).length,1); // 読み込みは 1 か所
  assert.ok(i<html.indexOf('<script src="piyo-persona.js?v=1"></script>'));
  // 写しは中身のある <script>（PiyoModel を使う所）より前で、defer・async なしで読む
  const uses=[...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].filter(m=>m[1].includes('PiyoModel'));
  assert.ok(uses.length>=1);
  for(const m of uses)assert.ok(i<m.index);
  assert.ok(!/<script src="piyo-model\.js[^>]*(?:defer|async)/.test(html));
});

test('ページの SYSTEM・SYSTEM_MAC は写しのとおりで、移す前の文と 1 字も違わない（指紋）',()=>{
  const c={};vm.createContext(c);
  vm.runInContext(MODEL_SRC+part('  const SYSTEM=','  let history=[];')+';this.S=SYSTEM;this.M=SYSTEM_MAC;',c);
  assert.equal(sha(c.S),'d6b355218b628be3ea6f1696a2bbacb633ca83a1d5d861f7240b204c15e7b031');
  assert.equal(sha(c.M),'3ee9b717eb13f455287907b137a07b58c9d0b9d77b98b70faa42f777f1e754f5');
});

// API の道（callClaude）を、写しと extras つきで走らせて、送った指示の文を返す
async function apiSystem(PiyoModel,store={}){
  const sent=[];
  const c={fetch:async(url,o)=>{sent.push(JSON.parse(o.body));return{ok:true,headers:{get:()=>'application/json'},json:async()=>({content:[{type:'text',text:'答えだぴよ。'}]})}},
    apiKey:'fake-test-key',PiyoExtras:X,PiyoPersona:{text:'ぷるぷるのぴよ'},PiyoModel,
    localStorage:{getItem:k=>k in store?store[k]:null,setItem(k,v){store[k]=String(v)},removeItem(k){delete store[k]}},
    knowledgeParts:()=>({stable:'<knowledge/>',volatile:'<today/>'})};
  vm.createContext(c);
  vm.runInContext(html.match(/const API='[^']+', MODEL='[^']+';/)[0]+'const SYSTEM=PiyoModel.system;'+part('  async function callClaude(','  function errText(')+';this.callClaude=callClaude;',c);
  await c.callClaude({messages:[{role:'user',content:'q'}]});
  return sent[0].system[0].text;
}

test('API の道：学びが 0 個なら今までどおり、1 つ以上なら記憶の札のあと、いちばん最後に <lessons>（Pet の lessonsBlock と同じ形）',async()=>{
  const card=JSON.stringify({text:'甘いのが好き',at:Date.now()});
  const none=await apiSystem(modelWith([]),{'piyo-memory-card':card});
  assert.equal(none,X.composeSystem(require('../docs/piyo-model.js').system,{storage:{getItem:k=>k==='piyo-memory-card'?card:null},persona:{text:'ぷるぷるのぴよ'},memory:true}));
  assert.ok(!none.includes('<lessons>'));
  const two=await apiSystem(modelWith(['  日付を <today> と比べる ','',' ',3,null,'終わった販売は終わったと言う']),{'piyo-memory-card':card});
  assert.equal(two,none+'\n\n<lessons>'+LESSONS_NOTE+'\n・日付を <today> と比べる\n・終わった販売は終わったと言う\n</lessons>');
  assert.ok(two.indexOf('</memory>')<two.indexOf('<lessons>'));
  // 空白だけ・文字でない物だけなら足さない
  assert.equal(await apiSystem(modelWith([' ','',0]),{'piyo-memory-card':card}),none);
});

// Mac の道（askMac）を走らせ、/piyo-news/chat へ送った本文を返す
const TOKEN='abcdefghijklmnopqrstuvwxyz_0123456789-ABCDEFG',URL0='https://mac-studio.tail8a9ae7.ts.net',LINK={url:URL0,token:TOKEN,name:''};
const ev=(event,data)=>`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
function stream(chunks){
  let i=0;const enc=new TextEncoder();
  return {ok:true,status:200,headers:{get:()=>'text/event-stream; charset=utf-8'},body:{getReader(){return{
    read:async()=>i<chunks.length?{value:enc.encode(chunks[i++]),done:false}:{value:undefined,done:true},cancel(){return Promise.resolve()}}}}};
}
async function macBody(store={}){
  const fetched=[];
  const c={PiyoExtras:X,PiyoModel:modelWith([]),PiyoPersona:{text:'ぷるぷるのぴよ'},data:{events:[],basics:null,koyomi:null,weather:[],news:[],memo:{},greeting:null},apiKey:'',mac:LINK,routeMode:'mac-first',pendingQ:'',refMap:{},
    $:()=>({}),todayStr:()=>'2026-12-03',nextDay:s=>s,Math,OMIKUJI:'piyo-omikuji',AbortController,setTimeout,clearTimeout,Date,
    localStorage:{getItem:k=>k in store?store[k]:null,setItem(k,v){store[k]=String(v)},removeItem(k){delete store[k]}},
    esc:s=>String(s),fmt:s=>s,piyoTone:s=>s,userMsg(){},loop(){},idle(){},play(){},sync(){},consumeSuggest(){},freshWeather:()=>null,
    piyoMsg:()=>({say(t,done){done?.()},choices(){},links(){}}),openKey(){},saveMac(){},
    NEED_MORE:{},SYSTEM_MAC:'MAC 用の指示',knowledge:()=>'<knowledge>知識</knowledge>',textOf:r=>(r.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('').trim(),
    errText:()=>'エラーだぴよ。',callClaude:async()=>({content:[]}),
    fetch:async(url,opts={})=>{fetched.push({url,opts});return url.endsWith('/health')?{ok:true,status:200,json:async()=>({ok:true,v:1,name:'Mac-Studio',login:true,busy:false})}
      :stream([ev('done',{text:'答えだぴよ。',stop:'end'})])}};
  vm.createContext(c);
  vm.runInContext('let history=[];'+part('  let busy=false,pendingChip=null;','  const sync=()=>')+part('  function omikujiSeed(','  // ---- API キー')+';this.ask=ask;',c);
  await c.ask('ぴよりんって何？');
  const chat=fetched.find(f=>f.url.endsWith('/piyo-news/chat'));assert.ok(chat);
  return {body:JSON.parse(chat.opts.body),v:c.PiyoModel.v};
}

test('Mac の道：本文に piyoModel・modelV・persona を足す（system と今までの項目もそのまま送る）',async()=>{
  const on=await macBody();
  assert.deepEqual(on.body,{system:'MAC 用の指示\n\n<persona>（ぴよの人柄。あいさつ・雑談・ありがとう・まちがいを言われたときだけ出す。ぴよりん情報の答え方・語尾・長さは上の決まりが先で、人柄で変えない）\nぷるぷるのぴよ\n</persona>',
    knowledge:'<knowledge>知識</knowledge>',history:[],question:'ぴよりんって何？',memory:true,remember:true,piyoModel:'news',modelV:on.v,persona:true});
  assert.match(on.v,/^[0-9a-f]{8}$/);
  const off=await macBody({'piyo-persona-off':'1','piyo-memory-off':'1'});
  assert.equal(off.body.persona,false);assert.equal(off.body.system,'MAC 用の指示');assert.equal(off.body.memory,false);assert.equal(off.body.piyoModel,'news');
  assert.equal((await macBody({'piyo-persona-off':'0'})).body.persona,true); // '1' のときだけ切
});

// 「ちがうよ」を Mac へ送る所（sendReport）だけを走らせる
function reportSetup({mac=LINK,store={},macJson}={}){
  const sent=[];
  const c={mac,PiyoModel:modelWith([]),Date,Math,
    PiyoExtras:{macJson:macJson||(async(link,p,body)=>{sent.push({link,path:p,body});return{ok:true,status:200}})},
    localStorage:{getItem:k=>k in store?store[k]:null}};
  vm.createContext(c);
  vm.runInContext(html.match(/  const plainText=[^\n]+\n/)[0]+part('  // 「ちがうよ」の 1 件を Mac の窓口','  function hideSuggest(')+';this.sendReport=sendReport;',c);
  return {c,sent};
}

test('ちがうよ：Mac のつなぎ方があれば /piyo-news/report に約束の形で送る（中身は切り詰め、modelV は写しの版）',()=>{
  const h=reportSetup();
  const before=Date.now();
  h.c.sendReport({src:'mac',q:'Q'.repeat(600),a:'**11月3日**まで'+'あ'.repeat(2100),lt:'x',chip:'c'},'old','古いよ'.repeat(200));
  assert.equal(h.sent.length,1);
  const {link,path:p,body}=h.sent[0];
  assert.equal(link,LINK);assert.equal(p,'/piyo-news/report');
  assert.deepEqual(Object.keys(body),['id','at','kind','src','q','a','note','modelV']);
  assert.ok(typeof body.id==='string'&&body.id.length>=1&&body.id.length<=64);
  assert.ok(Number.isFinite(body.at)&&body.at>=before);
  assert.equal(body.kind,'old');assert.equal(body.src,'mac');
  assert.equal(body.q.length,500);assert.equal(body.a.length,2000);assert.ok(body.a.startsWith('11月3日まで')); // 太字の印は外す
  assert.equal(body.note.length,500);
  assert.equal(body.modelV,h.c.PiyoModel.v);
  // 毎回ちがう id
  h.c.sendReport({src:'greeting',q:'',a:'a'},'summary','');
  assert.notEqual(h.sent[1].body.id,body.id);assert.equal(h.sent[1].body.note,'');assert.equal(h.sent[1].body.kind,'summary');
  // src は 24 字まで
  h.c.sendReport({src:'x'.repeat(40),q:'',a:''},'answer','');assert.equal(h.sent[2].body.src.length,24);
});

test('ちがうよ：Mac のつなぎ方が無い・設定 piyo-report-off が 1 なら送らない。送れなくても投げない',async()=>{
  const none=reportSetup({mac:null});none.c.sendReport({src:'api',q:'q',a:'a'},'answer','');assert.equal(none.sent.length,0);
  const off=reportSetup({store:{'piyo-report-off':'1'}});off.c.sendReport({src:'mac',q:'q',a:'a'},'answer','');assert.equal(off.sent.length,0);
  const zero=reportSetup({store:{'piyo-report-off':'0'}});zero.c.sendReport({src:'mac',q:'q',a:'a'},'answer','');assert.equal(zero.sent.length,1);
  let rejected=0;
  const bad=reportSetup({macJson:async()=>{rejected++;throw new Error('down')}});
  assert.doesNotThrow(()=>bad.c.sendReport({src:'mac',q:'q',a:'a'},'answer',''));
  await new Promise(r=>setTimeout(r,0));assert.equal(rejected,1);
  const thrown=reportSetup({macJson:()=>{throw new Error('sync')}});
  assert.doesNotThrow(()=>thrown.c.sendReport({src:'mac',q:'q',a:'a'},'answer',''));
});

test('ちがうよ：submitFix は端末に記録したあとで送る。設定の画面に入り切り（Mac の注意書きの下・既定は入り）',()=>{
  const fix=part('  function submitFix(','  function hideSuggest(');
  const save=fix.indexOf('saveReports(['),send=fix.indexOf('sendReport(info,kind,comment);');
  assert.ok(save>0&&send>save);
  assert.ok(fix.indexOf("kind=kind||(")<send); // 既定の種類を入れたあと
  const box=html.slice(html.indexOf('<div class="set-toggles" id="set-toggles">'),html.indexOf('<div class="set-toggles">',html.indexOf('id="set-toggles"')+10));
  assert.match(box,/<label><input type="checkbox" id="set-report" checked><span>ちがうよを Mac のぴよに送る<small>/);
  assert.ok(box.indexOf('id="set-report"')>box.indexOf('ここから下は、Mac のつなぎ方を入れているときだけ働きます。'));
  // 入り切りで鍵を書く・消す
  const store={},handlers={},cb={checked:true,addEventListener:(t,f)=>{handlers[t]=f}};
  const c={$:id=>id==='set-report'?cb:null,localStorage:{getItem:k=>k in store?store[k]:null,setItem(k,v){store[k]=String(v)},removeItem(k){delete store[k]}}};
  vm.createContext(c);vm.runInContext(part('  { // 設定：ちがうよを Mac のぴよに送る','  { // 設定：天気を Mac の infobase'),c);
  assert.equal(cb.checked,true);
  cb.checked=false;handlers.change();assert.equal(store['piyo-report-off'],'1');
  cb.checked=true;handlers.change();assert.ok(!('piyo-report-off' in store));
});

test('版は 2026.12.05-1（meta・PN_VERSION）。ぴよりんニュースモデルの説明は残る',()=>{
  assert.match(html,/<meta name="piyo-ver" content="2026\.12\.05-1">/);
  assert.match(html,/const PN_VERSION='2026\.12\.05-1（[^']*ぴよりんニュースモデル・ちがうよを Mac のぴよに送る・/);
});

// ---- 写し（piyo-model.js）が読めないとき（2026-12-03 確かめ役の指摘） ----
// 本体の script（ぴよの会話の部分）を、偽の DOM で丸ごと動かす。PiyoModel を渡すかどうかを選べる
const MAIN=[...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const SYSTEM=PiyoModel.system'));
function runMain(withModel){
  const S=(()=>{const p=new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':k==='then'?undefined:k===Symbol.iterator?function*(){}:k==='length'?0:p,apply:()=>p,construct:()=>p,has:()=>false});return p})();
  const c={document:S,navigator:S,location:S,matchMedia:()=>S,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},
    setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},requestAnimationFrame:()=>0,fetch:()=>new Promise(()=>{}),addEventListener(){},
    console,URL,URLSearchParams,TextEncoder,TextDecoder,Image:function(){return S},Audio:function(){return S},AbortController,performance};
  c.window=c;if(withModel)c.PiyoModel=modelWith([]);
  vm.createContext(c);vm.runInContext(MAIN,c);
  return c;
}

test('写しが無い：本体の script は止まらない（写しがあるときも止まらない）',()=>{
  assert.ok(MAIN);
  assert.doesNotThrow(()=>runMain(true));
  assert.doesNotThrow(()=>runMain(false));
});

test('写しが無い：SYSTEM・SYSTEM_MAC は空、piyoTone は文をそのまま返す。写しがあれば写しのまま',()=>{
  const fallback=html.match(/\n  const PiyoModel=[^\n]+\n/);assert.ok(fallback,'写しの代わりの行');
  const src=fallback[0]+part('  function piyoTone(','  // 返事の文を表示用にする')+part('  const SYSTEM=','  let history=[];')+';this.S=SYSTEM;this.M=SYSTEM_MAC;this.tone=piyoTone;this.L=PiyoModel.lessons;';
  const none={};vm.createContext(none);vm.runInContext(src,none);
  assert.equal(none.S,'');assert.equal(none.M,'');assert.deepEqual(plain(none.L),[]);
  assert.equal(none.tone('運行します。お待ちください'),'運行します。お待ちください');
  const M=modelWith([]),has={PiyoModel:M};vm.createContext(has);vm.runInContext(src,has);
  assert.equal(has.S,M.system);assert.equal(has.M,M.systemMac);assert.equal(has.tone('運行します。'),M.piyoTone('運行します。'));
});

// 会話（ask）を、指示が空の状態で走らせる。Claude（API・Mac）へ送ったかと、ぴよが言った文を返す
const NOT_READY='ぴよの準備ができていないぴよ…。ページを開き直してぴよ。';
async function askEmpty(q,{apiKey='',mac=null,routeMode='mac-first',extras=X,infobase,system=''}={}){
  const fetched=[],said=[],claude=[];
  const c={PiyoExtras:extras,PiyoPersona:{text:'ぷるぷるのぴよ'},data:{events:[],basics:null,koyomi:null,weather:[],news:[],memo:{},greeting:null},apiKey,mac,routeMode,pendingQ:'',refMap:{},
    $:()=>({}),todayStr:()=>'2026-12-03',nextDay:s=>s,Math,OMIKUJI:'piyo-omikuji',AbortController,setTimeout,clearTimeout,Date,
    localStorage:{getItem:()=>null,setItem(){},removeItem(){}},
    esc:s=>String(s),fmt:s=>s,piyoTone:s=>s,userMsg(){},loop(){},idle(){},play(){},sync(){},consumeSuggest(){},freshWeather:()=>null,
    piyoMsg:()=>({say(t,done){said.push(t);done?.()},choices(){},links(){}}),openKey(){},saveMac(){},
    NEED_MORE:{},SYSTEM:system,SYSTEM_MAC:system,knowledge:()=>'<knowledge>知識</knowledge>',textOf:r=>(r.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('').trim(),
    errText:()=>'エラーだぴよ。',callClaude:async(b)=>{claude.push(b);return{content:[{type:'text',text:'答えだぴよ。'}]}},
    fetch:async(url,opts={})=>{fetched.push(url);return url.endsWith('/health')?{ok:true,status:200,json:async()=>({ok:true,v:1,name:'Mac-Studio',login:true,busy:false})}
      :stream([ev('done',{text:'答えだぴよ。',stop:'end'})])}};
  if(infobase)c.PiyoInfobase=infobase;
  vm.createContext(c);
  vm.runInContext('let history=[];'+part('  let busy=false,pendingChip=null;','  const sync=()=>')+part('  function omikujiSeed(','  // ---- API キー')+';this.ask=ask;this.deeper=deeper;this.busy=()=>busy;',c);
  await c.ask(q);
  return {fetched,said,claude,c};
}

test('写しが無い：会話で指示が空なら Claude（API・Mac）を呼ばず、準備ができていないと言って終わる',async()=>{
  const api=await askEmpty('ぴよりんって何？',{apiKey:'fake-test-key'});
  assert.equal(api.claude.length,0);assert.deepEqual(api.said,[NOT_READY]);assert.equal(api.c.busy(),false);
  const mac=await askEmpty('ぴよりんって何？',{mac:LINK});
  assert.deepEqual(mac.fetched,[]);assert.deepEqual(mac.said,[NOT_READY]);assert.equal(mac.c.busy(),false);
  // 「調べる」（記事・Web）も呼ばない
  await api.c.deeper('q','ぴよりん',true);
  assert.equal(api.claude.length,0);assert.deepEqual(api.said,[NOT_READY,NOT_READY]);assert.equal(api.c.busy(),false);
  // 指示があれば今までどおり送る
  const ok=await askEmpty('ぴよりんって何？',{apiKey:'fake-test-key',system:'指示'});
  assert.equal(ok.claude.length,1);assert.ok(!ok.said.includes(NOT_READY));
});

test('写しが無い：決まった文の答え・札の答えは今までどおり',async()=>{
  const local=await askEmpty('おみくじ',{apiKey:'fake-test-key',extras:{...X,localAnswer:()=>({text:'決まった答えだぴよ。'})}});
  assert.equal(local.claude.length,0);assert.ok(local.said.includes('決まった答えだぴよ。'));assert.ok(!local.said.includes(NOT_READY));
  const card=await askEmpty('今日の天気',{mac:LINK,infobase:{answer:async()=>({text:'札の答えだぴよ。'})}});
  assert.deepEqual(card.fetched,[]);assert.ok(card.said.includes('札の答えだぴよ。'));assert.ok(!card.said.includes(NOT_READY));
});
