// 場所を先に選び、その場所で売っている物を先に出す・書きかけの確かめ・候補を消す（2026-12-30）
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const B=require('../docs/piyo-buy.js');
const SHOP='ぴよりんshop（名古屋駅）',ATELIER='ぴよりんshop アトリエ店（勝川）',VILLAGE='ぴよりんvillage（名古屋駅）';
const names=a=>a.map(x=>x.name);
const fixed=(cat,shop)=>{const r=B.byShop(B.fixedFor(cat),x=>B.fixedRank(x,shop));return {here:names(r.here),other:names(r.other)}};

test('場所の文から店を読む',()=>{
  assert.deepEqual(B.placeKeys('ぴよりんshop・アトリエ店・village'),['shop','atelier','village']);
  assert.deepEqual(B.placeKeys('ぴよりんshopアトリエ店'),['atelier']);
  assert.deepEqual(B.placeKeys('ぴよりん village（名古屋駅）'),['village']);
  assert.deepEqual(B.placeKeys('JR東海MARKET'),[]);
});
test('定番は、選んだ店の物が先・ほかの店の物は別に分ける',()=>{
  const s=fixed('piyorin',SHOP),a=fixed('piyorin',ATELIER);
  assert.ok(s.here.includes('紅茶ぴよりん')&&s.other.includes('ももぴよりん')&&s.other.includes('ぴよりんDX'));
  assert.ok(a.here.includes('ももぴよりん')&&a.other.includes('紅茶ぴよりん'));
  assert.equal(s.here.at(-1),'ぴよりんアイス'); // 案内が無い物は、売っている物の後ろ
  assert.equal(fixed('village',VILLAGE).other.length,0);
  assert.equal(fixed('village',SHOP).here.length,0);
});
test('場所を選んでいない・催事の場所のときは、定番の並びを変えない',()=>{
  for(const p of ['','アスティ静岡'])assert.deepEqual(fixed('piyorin',p),{here:names(B.fixedFor('piyorin')),other:[]});
});
test('限定は、場所の案内で分ける',()=>{
  const r=(place,shop,name='x')=>B.limitedRank({name,place},shop);
  assert.equal(r('ぴよりんshop・ぴよりんshopアトリエ店',SHOP),0);
  assert.equal(r('ぴよりんshopアトリエ店',SHOP),2);
  assert.equal(r('ぴよりんshopアトリエ店','ぴよりんshop'),2); // 自分で「ぴよりんshop」と書いたとき
  assert.equal(r('',SHOP),1);
  assert.equal(r('',SHOP,'ミルクティーぴよりん（アトリエ店限定）'),2);
  assert.equal(r('岡山髙島屋','岡山髙島屋'),0);
  assert.equal(r('岡山髙島屋',SHOP),2);
  assert.equal(r('JR東海MARKET','JR東海MARKET'),0);
  assert.equal(r('岡山髙島屋',''),1);
});
test('店ごとに分かれたクッキー缶の予定：名前は 1 つ・その日に売っている店だけ',()=>{
  const n='ひよりの手作りクッキー缶(お正月ver.)',ev=[
    {id:'a1',title:n+' アトリエ店販売',start:'2026-12-26',end:'2026-12-26',kind:'release',place:'ぴよりんshopアトリエ店（JR勝川駅）'},
    {id:'a2',title:n+' 店頭販売',start:'2027-01-01',end:'2027-01-01',kind:'release',place:'ぴよりんshop（JR名古屋駅）'}];
  const at=d=>B.limitedFor(ev,d,{},'cookie');
  assert.deepEqual(names(at('2026-12-30')),[n]);
  assert.equal(B.limitedRank(at('2026-12-30')[0],ATELIER),0);
  assert.equal(B.limitedRank(at('2026-12-30')[0],SHOP),2);
  assert.equal(at('2027-01-02').length,1);
  for(const s of [ATELIER,SHOP])assert.equal(B.limitedRank(at('2027-01-02')[0],s),0);
  assert.equal(B.itemName('ぴよりんvillage'),'ぴよりんvillage');
  for(const p of ['アトリエ店','名古屋駅'])assert.equal(B.itemName(`お正月ver.クッキー缶 販売（${p}）`),'お正月ver.クッキー缶');
  assert.equal(B.itemName('ミルクティーぴよりん 販売（アトリエ店限定）'),'ミルクティーぴよりん（アトリエ店限定）');
});
const rec=(id,date,shop,items)=>B.normalize({id,date,shop,items,createdAt:1,updatedAt:1},1);
test('前に入力した場所と名前：決まった物・限定・消した候補は出さない',()=>{
  const l=[rec('aaaa1','2026-12-01','アスティ静岡',[{cat:'goods',name:'トートバッグ'},{cat:'piyorin',name:'定番ぴよりん'}]),
    rec('bbbb2','2026-12-02',SHOP,[{cat:'goods',name:'ステッカー'},{cat:'goods',name:'限定の傘',limited:'限定の傘'}])];
  assert.deepEqual(B.pastShops(l),['アスティ静岡']);
  assert.deepEqual(B.pastShops(l,{shops:['アスティ静岡'],names:[]}),[]);
  assert.deepEqual(B.pastNames(l,'goods',''),['ステッカー','トートバッグ']);
  assert.deepEqual(B.pastNames(l,'goods','アスティ静岡'),['トートバッグ','ステッカー']);
  assert.deepEqual(B.pastNames(l,'goods','',{shops:[],names:['ステッカー']}),['トートバッグ']);
  assert.deepEqual(B.pastNames(l,'piyorin',''),[]);
});
test('書きかけの見分け：打っていなければ同じ・何か入れたら変わる',()=>{
  const f=()=>({date:'2026-12-30',time:'',shop:'',crowd:null,wait:'',memo:'',items:[{cat:'piyorin',name:'',qty:1,price:''}],tab:0});
  const s=B.formSnap(f()),ch=g=>{const x=f();g(x);return B.formSnap(x)};
  assert.equal(ch(x=>{x.items[0].qty='1';x.items[0].cat='goods';x.tab=0}),s);
  for(const g of [x=>x.shop='a',x=>x.items[0].name='a',x=>x.items[0].qty='2',x=>x.memo='a',x=>x.crowd=3,x=>x.newPhoto={},x=>x.items[0].rating=4])assert.notEqual(ch(g),s);
});
test('画面：場所が買った物より先・閉じる道はみな確かめを通る',()=>{
  const js=fs.readFileSync(path.join(__dirname,'..','docs/piyo-buy.js'),'utf8');
  assert.ok(js.indexOf('<h3>いつ</h3>')<js.indexOf('<h3>どこで</h3>')&&js.indexOf('<h3>どこで</h3>')<js.indexOf('<h3>買った物</h3>'));
  assert.equal(js.split('<h3>どこで</h3>').length,2);
  assert.match(js,/'buy-cancel'\)return askClose\(\)/);
  assert.match(js,/\$\('buy-scrim'\)\.addEventListener\('click',askClose\)/);
  assert.match(js,/'Escape'&&form\)askClose\(\)/);
});
