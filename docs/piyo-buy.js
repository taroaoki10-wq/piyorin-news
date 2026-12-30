// ぴよりんの購入記録（この端末のブラウザに保存。写真は IndexedDB、ほかは localStorage）
// 前半 PiyoBuy は画面を持たない決まり（テストで読む）、後半 PiyoBuyUI が「購入記録」のタブと記録の画面を作る。
(function(root){
  'use strict';
  const KEY='piyo-purchases', VER=1;
  const CATS={piyorin:'ぴよりん',cookie:'クッキー缶',village:'villageメニュー',goods:'その他'};
  // 定番（data/piyo-basics.json と公式サイト 2026-10-25 の値段。変わったら直す）
  const REGULAR={
    piyorin:[
      // at は、公式の案内に載っている取り扱いの店（data/piyo-basics.json の店 1・店 2。無い物は案内がない）
      {name:'定番ぴよりん',price:450,at:['shop','atelier']},{name:'いちごぴよりん',price:480,at:['shop','atelier']},{name:'紅茶ぴよりん',price:480,at:['shop']},
      {name:'チョコぴよりん',price:480,at:['shop','atelier']},{name:'ももぴよりん',price:480,at:['atelier']},
      {name:'ぴよりんDX',price:6500,at:['atelier']},{name:'ぴよりんアイス',price:null}
    ],
    cookie:[{name:'ひよりの手作りクッキー缶',price:2800,at:['atelier']}],
    goods:[{name:'ぴよりんサブレ',price:750,at:['shop']},{name:'ぴよりんマシュマロ',price:890,at:['shop']}]
  };
  // ぴよりんvillage 限定のメニュー（公式サイトの village のページ 2026-11-04 の値段。変わったら直す）
  const VILLAGE=[
    {name:'villageぴよりん',price:750},{name:'villageプレート',price:1580},{name:'villageナイトプレート',price:1580},
    {name:'ぴよりんパフェ',price:1680},{name:'ぴよりんクリームソーダ（いちご）',price:980},{name:'ぴよりんクリームソーダ（メロン）',price:980},
    {name:'ぴよりんかき氷',price:1480},{name:'ホイップバターぴよりんの小倉トースト',price:1180},{name:'やわかわラテ',price:960},
    {name:'ひよりのガーデンパーティー（アフタヌーンティー）',price:3800}
  ];
  REGULAR.village=VILLAGE;
  // 分類ごとに押せる決まった品（village は「villageメニュー」の分類。2026-11-04 ユーザーの決定）
  const fixedFor=cat=>REGULAR[cat]||[];
  const isVillage=n=>VILLAGE.some(v=>v.name===n);
  const SHOPS=[
    {key:'shop',name:'ぴよりんshop（名古屋駅）',short:'ぴよりんshop',slots:['9:00','12:00','15:00','18:00']},
    {key:'atelier',name:'ぴよりんshop アトリエ店（勝川）',short:'アトリエ店',slots:['13:00']},
    {key:'village',name:'ぴよりんvillage（名古屋駅）',short:'village',slots:[]},
    {key:'smart',name:'スマートぴよ約',short:'スマートぴよ約',slots:[]},
    {key:'market',name:'ぴよりんMARKET（通販）',short:'MARKET',slots:[]}
  ];
  // 「9:00」→「09:00」（時刻の欄の形）
  const slotTime=s=>String(s||'').padStart(5,'0');
  // 場所の名前から店を探す（選んだ名前のほか、自由に書いた「アトリエ店」「ぴよりんshop」なども）
  function shopOf(name){
    const n=String(name||'').trim();if(!n)return null;
    return SHOPS.find(s=>s.name===n)||[...SHOPS].sort((a,b)=>b.short.length-a.short.length).find(s=>n.toLowerCase().includes(s.short.toLowerCase()))||null;
  }
  // ---------- 買った場所で、買った物の候補を並べる（2026-12-30） ----------
  const squash=s=>String(s||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
  // 場所の文に出てくる店の印（「ぴよりんshop・アトリエ店・village」→ shop, atelier, village）
  function placeKeys(text){
    const t=squash(text),out=[];
    if(/ぴよりんshop(?!アトリエ)/.test(t))out.push('shop');
    if(/アトリエ/.test(t))out.push('atelier');
    if(/village/.test(t))out.push('village');
    if(/スマートぴよ約/.test(t))out.push('smart');
    if(/ぴよりんmarket/.test(t))out.push('market');
    return out;
  }
  // 0＝その場所で売っている・1＝場所の案内がない・2＝ほかの場所の物。場所を選んでいなければ全部 1（並びは変わらない）
  function fixedRank(x,shop){
    const s=String(shop||'').trim();if(!s)return 1;
    const d=shopOf(s),k=d&&d.key;
    if(isVillage(x.name))return k==='village'?0:2;
    if(!x.at||!['shop','atelier','village'].includes(k))return 1; // スマートぴよ約・通販・催事の場所は、定番の案内がない
    return x.at.includes(k)?0:2;
  }
  function limitedRank(x,shop){
    const s=squash(shop);if(!s)return 1;
    const place=squash(x.place),d=shopOf(shop);
    const keys=placeKeys(x.place).concat(place?[]:placeKeys(x.name));
    if(d&&keys.includes(d.key))return 0;
    if(d&&d.key==='smart')return 1; // 店の物を受け取る所なので、ほかの場所の物とは決めない
    // 催事の場所など（店の印が無いとき）は、場所の文どうしで比べる
    if(!(d&&keys.length)&&place&&(place.includes(s)||place.split(/[、,・]/).some(p=>p.length>=3&&s.includes(p)&&p!=='ぴよりん')))return 0;
    return place||keys.length?2:1;
  }
  // 候補を並べ替えて {here: 先に出す物, other: ほかの場所の物} に分ける（同じ順位の中の並びは変えない）
  function byShop(list,rank){
    const a=(list||[]).map(x=>({x,r:rank(x)}));
    return {here:[...a.filter(v=>v.r===0),...a.filter(v=>v.r===1)].map(v=>v.x),other:a.filter(v=>v.r===2).map(v=>v.x)};
  }
  // 前に自分で打った場所・名前（決まった店・決まった品は除く。消した候補 hide も除く。新しい順）
  function pastShops(list,hide){
    const h=(hide&&hide.shops)||[];
    return [...new Set(sortRecs(list||[]).map(r=>r.shop).filter(Boolean))].filter(n=>!SHOPS.some(s=>s.name===n)&&!h.includes(n));
  }
  function pastNames(list,cat,shop,hide){
    const h=(hide&&hide.names)||[],here=new Set(),all=[];
    for(const r of sortRecs(list||[]))for(const it of r.items||[]){
      if(it.cat!==cat||it.limited||fixedFor(cat).some(x=>x.name===it.name)||h.includes(it.name))continue;
      all.push(it.name);if(shop&&r.shop===shop)here.add(it.name);
    }
    const u=[...new Set(all)];return [...u.filter(n=>here.has(n)),...u.filter(n=>!here.has(n))];
  }
  // 入力の中身を比べる文字（閉じるときに、書きかけがあるかを見る。開いているタブ・分類だけの違いは数えない）
  function formSnap(f){
    const t=v=>String(v??'').replace(/\r\n/g,'\n').trim();
    return JSON.stringify([f.date,t(f.time),t(f.shop),f.crowd??null,t(f.wait),!!f.soldout,t(f.memo),!!f.newPhoto,!!f.dropPhoto,(f.mergeIds||[]).length,
      (f.items||[]).filter(x=>t(x.name)||t(x.price)||t(x.amount)||x.rating||t(x.note)||t(x.qty)!=='1').map(x=>[t(x.name),t(x.qty),t(x.price),t(x.amount),x.rating??null,t(x.note)])]);
  }
  const CROWD=[null,'すいていた','少し並んだ','ふつうに並んだ','長い列','大行列・整理券'];
  const RATE=[null,'いまひとつ','まあまあ','ふつう','おいしい','最高！'];

  const isDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'');
  const todayJst=(now=Date.now())=>new Date(now+9*3600e3).toISOString().slice(0,10);
  const addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
  const yen=n=>Number.isFinite(n)?n.toLocaleString('ja-JP')+'円':'';
  const int=(v,min,max)=>{const n=Math.round(Number(String(v??'').replace(/[,，円\s]/g,'')));return Number.isFinite(n)&&String(v??'').trim()!==''&&n>=min&&n<=max?n:null};
  const str=(v,max)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,max);

  // 予定（data/events.json）の題名から商品名にする：「ハロウィンぴよりん販売」→「ハロウィンぴよりん」
  const SALE_END=/\s*(の)?(先行販売|販売開始|期間限定販売|限定販売|販売|発売)$/;
  function itemName(title){
    let t=str(title,80).replace(SALE_END,'').trim();
    // 「ミルクティーぴよりん 販売（アトリエ店限定）」のように、かっこが後ろに付いても「販売」を外す（2026-11-24）
    const m=t.match(/\s*([（(][^（()）]*[）)])$/);
    if(m){const base=t.slice(0,m.index),cut=base.replace(SALE_END,'').trim();if(cut&&cut!==base.trim())t=cut+m[1]}
    // 「クッキー缶(お正月ver.) アトリエ店販売」「〜 店頭販売」のように、売る所が後ろに付いても同じ商品名にする（2026-12-30）
    // 「クッキー缶 販売（アトリエ店）」のように、かっこの中が店の名前だけのときも外す（「アトリエ店限定」は商品の説明なので残す）
    t=t.replace(/\s*[（(]\s*(?:JR)?(?:(?:ぴよりん\s*)?(?:shop\s*)?(?:アトリエ店|shop|village)|名古屋駅|勝川駅?|店頭|オンライン)\s*[）)]$/i,'').trim()||t;
    const u=t.replace(/\s+(?:(?:ぴよりん\s*)?(?:shop\s*)?アトリエ店|(?:ぴよりん\s*)?(?:shop|village)|店頭|オンライン)$/i,'').trim();
    if(u.length>=4)t=u;
    return t||str(title,80);
  }
  // 予定が どの分類の買える物か（買える物でなければ null）
  const GOODS_WORD=/グッズ|ブランケット|傘|キーホルダー|ぬいぐるみ|カレンダー|ドール缶|乗車券|弁当|ケーキ|ステッカー|タオル|ポーチ/;
  function eventCat(e){
    if(!e||!e.title||(e.kind!=='sale'&&e.kind!=='release'))return null;
    const t=e.title;
    if(/ツアー|募集|アフタヌーンティー|予約受付|受付開始|クラウドファンディング/.test(t))return null;
    if(/クッキー缶/.test(t))return 'cookie';
    if(GOODS_WORD.test(t))return 'goods';
    if(/ぴよりん|ぴよ/.test(t)&&e.kind==='sale')return 'piyorin';
    // 終わりの日が無い新作（「11/20〜 アトリエ店限定 ミルクティーぴよりん」）は release で入る。名前が「〜ぴよりん」ならぴよりん
    // Claude が「ミルクティーぴよりん（アトリエ店限定）」「ミルクティーぴよりん アトリエ店限定」と付けても同じに見る
    if(e.kind==='release'&&/ぴよりん$/.test(itemName(t).replace(/[（(][^）)]*[）)]/g,'').replace(/\s+\S{0,14}限定$/,'').trim()))return 'piyorin';
    return e.kind==='release'?'goods':null;
  }
  // 終わりの日が無い物（release で開始日＝終了日）は、始まってから OPEN_DAYS 日は売っているものとして選択肢に出す
  const OPEN_DAYS=60;
  const isOpen=e=>!!e&&e.kind==='release'&&isDate(e.start)&&(!isDate(e.end)||e.end===e.start);
  const lastDay=e=>isOpen(e)?addDays(e.start,OPEN_DAYS):(isDate(e.end)?e.end:e.start);
  // 期間の書き方：「11/20〜」（終わりの日が無い）・「11/1〜11/13」・「11/20」
  const spanText=(x,md)=>md(x.start)+(x.open?'〜':x.end!==x.start?'〜'+md(x.end):'');
  // ぴよメモ（記事の要約）から値段を拾う：「テイクアウト580円」「1,300円(税込)」
  function memoPrices(memo){
    const out=[],seen=new Set();
    const re=/(テイクアウト|店内飲食|イートイン|アソート|デコレーション|セット)?[\s:：]*([0-9][0-9,]{1,6})円/g;let m;
    while((m=re.exec(String(memo||'')))&&out.length<4){
      const p=int(m[2],1,999999);if(p==null||seen.has((m[1]||'')+p))continue;
      seen.add((m[1]||'')+p);out.push({label:m[1]||'',price:p});
    }
    return out;
  }
  // 買った日に売っている限定の物（と、その前後 7 日に終わった・始まる物）
  function limitedFor(events,date,memo,cat,range=7){
    if(!Array.isArray(events)||!isDate(date))return [];
    const lo=range==null?'0000-01-01':addDays(date,-range),hi=range==null?'9999-12-31':addDays(date,range),out=[],seen=new Map();
    for(const e of events){
      const c=eventCat(e);if(!c||(cat&&c!==cat)||!isDate(e.start))continue;
      const end=isDate(e.end)?e.end:e.start,open=isOpen(e),last=lastDay(e);
      if(last<lo||e.start>hi)continue;
      const name=itemName(e.title),on=e.start<=date&&date<=last,had=seen.get(c+name);
      // 同じ物を店ごとに分けて知らせた予定（アトリエ店 12/26〜・名古屋駅 1/1〜）は 1 つにし、その日に売っている店だけをつなぐ
      if(had&&!(on&&!had.onSale)){if(on&&had.onSale&&e.place&&!had.place.includes(e.place))had.place=had.place?had.place+'、'+str(e.place,60):'';continue}
      const m=memo&&(memo[e.src]||memo[e.id]);
      const prices=memoPrices(m&&m.memo);
      if(had)out.splice(out.indexOf(had),1);
      const row={id:e.id,cat:c,name,start:e.start,end,open,place:str(e.place,60),url:e.url||'',
        onSale:on,prices,price:prices.length?prices[0].price:null};
      out.push(row);seen.set(c+name,row);
    }
    return out.sort((a,b)=>(b.onSale-a.onSale)||(a.start<b.start?1:-1));
  }
  // 過去の記録のため：これまでの限定ぜんぶ（新しい順）。ことばで絞る
  function allLimited(events,date,memo,cat,q){
    const words=String(q||'').toLowerCase().split(/[\s　]+/).filter(Boolean);
    return limitedFor(events,isDate(date)?date:todayJst(),memo,cat,null)
      .filter(x=>x.start<=todayJst()&&words.every(w=>(x.name+' '+x.place).toLowerCase().includes(w))) // まだ始まっていない物は出さない
      .sort((a,b)=>a.start<b.start?1:a.start>b.start?-1:0);
  }

  // ---------- 画像（data/piyo-images.json：ぴよりん図鑑と公式リリースの画像の住所） ----------
  // 記録には画像を入れず、表示するたびに最新の一覧から探す。公式リリースの絵が先で、リリースが無い物だけ図鑑の絵。
  const ALIAS={'定番ぴよりん':'ぴよりん','いちごぴよりん':'イチゴぴよりん'};
  const nkey=s=>String(s||'').normalize('NFKC').replace(/[\s・･「」『』]/g,'').toLowerCase();
  const noParen=k=>k.replace(/[（(][^）)]*[）)]/g,'');
  const noYear=k=>k.replace(/20\d\d$/,'');
  const IMG_OK=/^https:\/\/(piyorin\.com\/wp\/wp-content\/uploads\/|prcdn\.freetls\.fastly\.net\/release_image\/|pbs\.twimg\.com\/media\/)[^\s"'<>]+$/; // 公式 X の写真も（2026-11-24）
  const ixCache=new WeakMap();
  function imageIndex(images){
    if(!images||typeof images!=='object')return null;
    if(ixCache.has(images))return ixCache.get(images);
    const zk=new Map(),rel=new Map(),add=(m,k,v)=>{if(k&&!m.has(k))m.set(k,v)};
    // 同じ名前の物（毎年のハロウィンぴよりん など）は全部持っておき、買った日に合う物を選ぶ
    const put=(m,k,v)=>{if(!k)return;const a=m.get(k);if(a){if(!a.includes(v))a.push(v)}else m.set(k,[v])};
    for(const z of Array.isArray(images.zukan)?images.zukan:[]){ // 図鑑は新しい順
      if(!z||!IMG_OK.test(z.img||''))continue;const k=nkey(z.name);put(zk,k,z);put(zk,noParen(k),z);
    }
    const rs=Object.entries(images.releases&&typeof images.releases==='object'?images.releases:{})
      .filter(([,v])=>v&&IMG_OK.test(v.img||'')).sort((a,b)=>(a[1].date<b[1].date?1:-1));
    for(const [id,v] of rs){put(rel,nkey(v.name||itemName(v.title)),v)}
    const ix={zk,rel,byId:images.releases||{}};ixCache.set(images,ix);return ix;
  }
  // 「2026-10-31」「2025年10月」→ 月の通し番号。読めなければ null
  function monthNo(d){const m=String(d||'').normalize('NFKC').match(/(20\d\d)\D{1,2}(\d{1,2})/);return m?(+m[1])*12+(+m[2]-1):null}
  const relThumb=u=>/prcdn\.freetls\.fastly\.net/.test(u)?u+'?width=360&height=360&fit=bounds&format=jpeg':/^https:\/\/pbs\.twimg\.com\/media\/[^?]+$/.test(u)?u+'?name=small':u;
  // {src（小さい画像）, full, from: 'zukan' | 'release', page}
  function imageFor(it,date,images){
    const ix=imageIndex(images);if(!ix||!it||!it.name)return null;
    const k=nkey(ALIAS[it.name]||it.name),y=String(date||'').slice(0,4),bm=monthNo(date);
    // 限定は、買った日の前 6 か月〜あと 1 か月に出た物だけ（去年の同じ名前の絵を出さない）。通年商品と日付の無い物はいつでも。
    const fits=(m,always)=>always||m==null||bm==null||(m<=bm+1&&m>=bm-6);
    const pick=(arr,mOf,always)=>(arr||[]).find(v=>fits(mOf(v),always(v)));
    // 公式リリースの絵が先（2026-11-04 ユーザーの決定）。リリースが無い物（定番など）だけ図鑑の絵。
    const relPick=kk=>pick(ix.rel.get(kk),v=>monthNo(v.date),()=>false);
    const r=(it.lid&&ix.byId[it.lid]&&IMG_OK.test(ix.byId[it.lid].img||'')?ix.byId[it.lid]:null)||relPick(k)||relPick(noParen(k));
    if(r)return {src:relThumb(r.img),full:r.img,from:'release',page:r.url||''};
    if(it.cat!=='goods'&&it.cat!=='cookie'){
      for(const kk of [k+y,k,noParen(k)+y,noParen(k),noYear(k)+y,noYear(k)]){
        const z=pick(ix.zk.get(kk),v=>monthNo(v.date),v=>(v.tags||[]).includes('通年商品'));
        if(z)return {src:z.thumb&&IMG_OK.test(z.thumb)?z.thumb:z.img,full:z.img,from:'zukan',page:images.zukanSource||'https://piyorin.com/detail/'}}
    }
    return null;
  }
  // 過去の記録の候補：図鑑の限定（通年商品は除く）と、ニュースから見つけたクッキー缶のリリース
  function archiveItems(images,cat,q){
    const words=String(q||'').toLowerCase().split(/[\s　]+/).filter(Boolean);
    const ok=n=>words.every(w=>nkey(n).includes(nkey(w)));
    if(!images)return [];
    if(cat==='piyorin')return (images.zukan||[]).filter(z=>z&&z.name&&!(z.tags||[]).includes('通年商品')&&ok(z.name))
      .map(z=>({id:z.id,name:z.name,sub:z.date||'図鑑',src:'zukan'}));
    if(cat==='cookie')return Object.entries(images.releases||{}).filter(([,v])=>v&&v.cat==='cookie'&&v.from==='news'&&v.name&&ok(v.name))
      .sort((a,b)=>a[1].date<b[1].date?1:-1).map(([id,v])=>({id,name:v.name,sub:(v.date||'').replaceAll('-','.'),src:'release',date:v.date}));
    return [];
  }

  // ---------- 記録 ----------
  function newId(now=Date.now()){return 'b'+now.toString(36)+Math.random().toString(36).slice(2,7)}
  function normItem(it){
    if(!it||typeof it!=='object')return null;
    const name=str(it.name,60);if(!name)return null;
    const o={cat:it.cat==='piyorin'&&isVillage(name)?'village':CATS[it.cat]?it.cat:'goods',name,qty:int(it.qty,1,999)??1,price:int(it.price,0,999999),
      limited:it.limited?str(it.limited,80):'',period:it.period?str(it.period,30):'',
      lid:/^[\w.-]{1,60}$/.test(it.lid||'')?it.lid:'',
      rating:int(it.rating,1,5),note:String(it.note??'').trim().slice(0,500)};
    // 金額（合計）は、1 つの値段から出せないときだけ持つ（合計だけわかる・割り切れない。2026-11-25）
    const a=o.price==null?int(it.amount,0,99999999):null;if(a!=null)o.amount=a;
    return o;
  }
  // 1 つの物の金額：1 つの値段 × 数。値段が無く金額だけ入れた物はその金額。わからなければ null
  function lineYen(it){
    if(!it)return null;const q=Math.max(1,Math.min(999,Math.floor(+it.qty)||1));
    const p=it.price===''||it.price==null?NaN:+it.price;if(Number.isFinite(p)&&p>=0)return p*q;
    const a=it.amount===''||it.amount==null?NaN:+it.amount;return Number.isFinite(a)&&a>=0?a:null;
  }
  // 金額の欄に打った値 → {price, amount}。数で割り切れれば 1 つの値段にする（数を変えると自動で計算し直す）
  function fromAmount(v,qty){
    const a=String(v??'').trim()===''?NaN:+v,q=Math.max(1,Math.min(999,Math.floor(+qty)||1));
    if(!Number.isFinite(a)||a<0)return {price:'',amount:null};
    const n=Math.round(a);return n%q===0?{price:n/q,amount:null}:{price:'',amount:n};
  }
  // 前の記録で同じ物に入れた値段（新しい順。金額だけの物は ÷ 数）。公式に値段が出ていない限定に使う
  function lastPrice(list,name,o={}){
    const k=String(name||'').trim();if(!k)return null;
    const rs=(list||[]).filter(r=>r&&!(o.exceptId&&r.id===o.exceptId)).slice().sort((a,b)=>(a.date<b.date?1:a.date>b.date?-1:(b.updatedAt||0)-(a.updatedAt||0)));
    for(const r of rs)for(const it of r.items||[]){
      if(String(it.name||'').trim()!==k)continue;
      if(it.price!=null&&it.price!==''&&Number.isFinite(+it.price))return {price:+it.price,date:r.date};
      const y=lineYen(it),q=Math.max(1,Math.floor(+it.qty)||1);if(y!=null&&y%q===0)return {price:y/q,date:r.date};
    }
    return null;
  }
  function normalize(r,now=Date.now()){
    if(!r||typeof r!=='object')return null;
    const items=(Array.isArray(r.items)?r.items:[]).map(normItem).filter(Boolean).slice(0,30);
    if(!items.length||!isDate(r.date))return null;
    const time=/^\d{1,2}:\d{2}$/.test(r.time||'')?r.time:'';
    const o={id:/^[a-z0-9]{4,40}$/i.test(r.id||'')?r.id:newId(now),date:r.date,time,shop:str(r.shop,60),
      crowd:int(r.crowd,1,5),wait:int(r.wait,0,1440),soldout:!!r.soldout,memo:String(r.memo??'').trim().slice(0,1000),
      photo:!!r.photo,fav:!!r.fav,items,createdAt:int(r.createdAt,0,9e15)??now,updatedAt:int(r.updatedAt,0,9e15)??now};
    const pv=int(r.pv,1,9e15);if(o.photo&&pv)o.pv=pv; // 写真の版（端末どうしの同期で、どの写真かを見分ける）
    return o;
  }
  function total(r){
    let sum=0,known=false;
    for(const it of r.items||[]){const y=lineYen(it);if(y!=null){sum+=y;known=true}}
    return known?sum:null;
  }
  const count=r=>(r.items||[]).reduce((s,it)=>s+(it.qty||1),0);
  // 入力中の買った物のまとめ（名前のある物だけ数える）：種類・個数・わかっている値段の合計・値段のない物の数
  function cartSum(items){
    let kinds=0,pieces=0,yen=0,known=false,unknown=0;
    for(const it of items||[]){
      if(!String(it.name||'').trim())continue;
      const q=Math.max(1,Math.min(999,Math.floor(+it.qty)||1));kinds++;pieces+=q;
      const y=lineYen(it);
      if(y!=null){yen+=y;known=true}else unknown++;
    }
    return {kinds,pieces,yen:known?yen:null,unknown};
  }
  // 同じ日・同じ場所の記録（同じ買い物を 2 つに分けて記録してしまったもの）を探す
  const sameVisit=(list,rec)=>(list||[]).filter(r=>r.id!==rec.id&&r.date===rec.date&&(r.shop||'').trim()===(rec.shop||'').trim());
  // add の買った物を base に足した記録を返す（空の欄は add で埋める・メモはつなぐ）
  function mergeInto(base,add,now){
    const o=JSON.parse(JSON.stringify(base));
    o.items=[...base.items,...add.items].slice(0,30);
    for(const k of ['time','shop'])if(!o[k]&&add[k])o[k]=add[k];
    for(const k of ['crowd','wait'])if(o[k]==null&&add[k]!=null)o[k]=add[k];
    o.soldout=!!(base.soldout||add.soldout);o.fav=!!(base.fav||add.fav);
    o.memo=[base.memo,add.memo].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join('\n').slice(0,1000);
    if(!o.photo&&add.photo){o.photo=true;if(add.pv)o.pv=add.pv}
    o.updatedAt=now;return o;
  }
  function sortRecs(list){return list.slice().sort((a,b)=>a.date!==b.date?(a.date<b.date?1:-1):((b.time||'')>(a.time||'')?1:(b.time||'')<(a.time||'')?-1:b.createdAt-a.createdAt))}
  function parseStore(raw){
    try{const d=JSON.parse(raw||'null');const list=Array.isArray(d)?d:(d&&Array.isArray(d.records)?d.records:[]);
      const out=[],ids=new Set();for(const r of list){const n=normalize(r);if(n&&!ids.has(n.id)){ids.add(n.id);out.push(n)}}return out}
    catch(e){return []}
  }
  const dumpStore=list=>JSON.stringify({v:VER,records:list});
  // 読み込み：同じ id は新しく直した方を残す
  function merge(cur,incoming){
    const map=new Map(cur.map(r=>[r.id,r]));let added=0,updated=0;
    for(const raw of incoming){const r=normalize(raw);if(!r)continue;const o=map.get(r.id);
      if(!o){map.set(r.id,r);added++}else if(r.updatedAt>o.updatedAt){map.set(r.id,r);updated++}}
    return {list:sortRecs([...map.values()]),added,updated};
  }
  // ---------- Mac の selfbase へ送る差分（約束 3 章） ----------
  // state: { sent:{id:updatedAt}, removed:[id], asked } 。送る記録（新しい・直した物。最大 50）と、消えた id（最大 200）を返す
  function syncDiff(records, state) {
    const st = state && typeof state === 'object' ? state : {};
    const sent = st.sent && typeof st.sent === 'object' ? st.sent : {};
    const list = Array.isArray(records) ? records.filter(r => r && r.id) : [];
    const have = new Set(list.map(r => r.id));
    const out = list.filter(r => !(r.id in sent) || (r.updatedAt || 0) > (sent[r.id] || 0)).slice(0, 50);
    const gone = new Set([...(Array.isArray(st.removed) ? st.removed : []), ...Object.keys(sent)].filter(id => typeof id === 'string' && !have.has(id)));
    return { records: out, removed: [...gone].slice(0, 200) };
  }
  // 送れた結果を state に反映する（failed の id は送れていない扱い）。新しい state を返す
  function syncApply(state, sentRecords, removedIds, failed) {
    const st = state && typeof state === 'object' ? state : {};
    const bad = new Set(Array.isArray(failed) ? failed : []);
    const sent = Object.assign({}, st.sent);
    for (const r of sentRecords || []) if (!bad.has(r.id)) sent[r.id] = r.updatedAt || 0;
    const gone = new Set((removedIds || []).filter(id => !bad.has(id))); // 消すのに失敗した id は、消した印を残して次に送り直す
    for (const id of gone) delete sent[id];
    return { sent, removed: (Array.isArray(st.removed) ? st.removed : []).filter(id => !gone.has(id)), asked: st.asked === true };
  }

  // ---------- 端末どうしの同期（合言葉の gist。iPhone と Mac のブラウザで同じ記録を見る。2026-11-24） ----------
  // gone は消した記録の印 {id: 消した時刻}。消したあとに直した記録は残す。印は 180 日で捨てる
  const GONE_DAYS=180;
  const objOf=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
  function syncMerge(local,localGone,remote,remoteGone,now=Date.now()){
    const gone={};
    for(const g of [localGone,remoteGone])for(const [id,t] of Object.entries(objOf(g)))if(typeof t==='number'&&t>(gone[id]||0))gone[id]=t;
    const map=new Map();
    for(const raw of [...(Array.isArray(local)?local:[]),...(Array.isArray(remote)?remote:[])]){
      if(!raw||!/^[a-z0-9]{4,40}$/i.test(raw.id||''))continue;const r=normalize(raw,now);if(!r)continue;
      const o=map.get(r.id);if(!o||r.updatedAt>o.updatedAt)map.set(r.id,r);
    }
    const list=[];
    for(const r of map.values()){if(gone[r.id]>=r.updatedAt)continue;delete gone[r.id];list.push(r)}
    const cut=now-GONE_DAYS*864e5;for(const id in gone)if(gone[id]<cut)delete gone[id];
    return {list:sortRecs(list),gone};
  }
  // 中身が変わったかを比べる文字（id・直した時刻・写真の版と、消した印）
  const canonBuy=(list,gone)=>JSON.stringify([(list||[]).map(r=>`${r.id}@${r.updatedAt}@${r.pv||0}`).sort(),Object.keys(objOf(gone)).sort().map(k=>k+'@'+gone[k])]);
  // 写真をどうするか。have = この端末にある写真の版 {id:pv}、remote = gist にある写真の版 {id:pv}
  //   up：この端末の写真を gist へ送る／down：gist から受け取る／drop：要らなくなった gist の写真
  function photoPlan(list,have,remote){
    const want={},up=[],down=[],drop=[];have=objOf(have);remote=objOf(remote);
    for(const r of list||[])if(r&&r.photo&&r.pv)want[r.id]=r.pv;
    for(const [id,pv] of Object.entries(want)){
      if(have[id]===pv&&remote[id]!==pv)up.push(id);
      else if(have[id]!==pv&&remote[id]===pv)down.push(id);
    }
    for(const id of Object.keys(remote))if(!(id in want))drop.push(id);
    return {up,down,drop};
  }

  // 絞り込み：期間（'all' | 'YYYY' | 'YYYY-MM'）・分類・ことば
  function filter(list,{period='all',cat='all',q=''}={}){
    const words=String(q||'').toLowerCase().split(/[\s　]+/).filter(Boolean);
    return list.filter(r=>{
      if(period!=='all'&&!r.date.startsWith(period))return false;
      if(cat==='fav'){if(!r.fav)return false}else if(cat!=='all'&&!r.items.some(it=>it.cat===cat))return false;
      if(!words.length)return true;
      const hay=[r.shop,r.memo,r.date,...r.items.map(it=>it.name+' '+(it.limited||'')+' '+(it.note||''))].join(' ').toLowerCase();
      return words.every(w=>hay.includes(w));
    });
  }
  function stats(list){
    const s={visits:list.length,pieces:0,piyorin:0,yen:0,kinds:new Set(),byName:new Map(),crowd:{sum:0,n:0},byShop:new Map(),rate:{sum:0,n:0},byRate:new Map()};
    for(const r of list){
      const t=total(r);if(t!=null)s.yen+=t;
      for(const it of r.items){s.pieces+=it.qty;if(it.cat==='piyorin'||it.name==='villageぴよりん'){s.piyorin+=it.qty;s.kinds.add(it.name)}
        s.byName.set(it.name,(s.byName.get(it.name)||0)+it.qty);
        if(it.rating){s.rate.sum+=it.rating;s.rate.n++;const b=s.byRate.get(it.name)||{sum:0,n:0};b.sum+=it.rating;b.n++;s.byRate.set(it.name,b)}}
      if(r.crowd){s.crowd.sum+=r.crowd;s.crowd.n++;
        if(r.shop){const b=s.byShop.get(r.shop)||{sum:0,n:0};b.sum+=r.crowd;b.n++;s.byShop.set(r.shop,b)}}
    }
    s.top=[...s.byName].sort((a,b)=>b[1]-a[1]).slice(0,3);
    s.crowdAvg=s.crowd.n?Math.round(s.crowd.sum/s.crowd.n*10)/10:null;
    s.rateAvg=s.rate.n?Math.round(s.rate.sum/s.rate.n*10)/10:null;
    // 評価の高い物（同じ点なら、たくさん評価した物）
    s.best=[...s.byRate].map(([n,b])=>[n,Math.round(b.sum/b.n*10)/10,b.n]).sort((a,b)=>b[1]-a[1]||b[2]-a[2]).slice(0,3);
    return s;
  }
  // はじめて買った限定か（その名前の記録がほかに無い）
  function firstTime(list,rec,it){
    return !list.some(r=>r.id!==rec.id&&(r.date<rec.date||(r.date===rec.date&&r.createdAt<rec.createdAt))&&r.items.some(x=>x.name===it.name));
  }

  const PiyoBuy={KEY,CATS,REGULAR,VILLAGE,fixedFor,SHOPS,shopOf,slotTime,placeKeys,fixedRank,limitedRank,byShop,pastShops,pastNames,formSnap,CROWD,RATE,itemName,eventCat,OPEN_DAYS,isOpen,lastDay,spanText,memoPrices,limitedFor,allLimited,imageFor,archiveItems,nkey,normalize,total,count,cartSum,lineYen,fromAmount,lastPrice,sameVisit,mergeInto,sortRecs,
    parseStore,dumpStore,merge,filter,stats,firstTime,todayJst,addDays,yen,newId,syncDiff,syncApply,syncMerge,canonBuy,photoPlan,GONE_DAYS};
  root.PiyoBuy=PiyoBuy;
  if(typeof module!=='undefined'&&module.exports)module.exports=PiyoBuy;
})(typeof window!=='undefined'?window:globalThis);

// ===================== 画面 =====================
(function(){
  'use strict';
  if(typeof document==='undefined'||!window.PiyoBuy)return;
  const B=window.PiyoBuy;
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const WD=['日','月','火','水','木','金','土'];
  const wd=d=>WD[new Date(d+'T12:00:00+09:00').getUTCDay()];
  const md=d=>{const [y,m,dd]=d.split('-');return `${+m}/${+dd}`};
  let recs=[], opts={events:()=>[],toast:()=>{},onCount:()=>{}}, memo=null, memoLoading=null;
  let view={period:'all',cat:'all',q:''};
  let form=null; // 書いている途中の記録
  let form0=''; // 開いたときの中身（閉じるときに、書きかけがあるかを見る）
  // 候補から消した、前に入力した場所と名前（記録そのものは消えない。もう一度入力して保存すると、また出る）
  const HIDE_KEY='piyo-buy-hide';
  function readHide(){const v=readObj(HIDE_KEY),a=x=>Array.isArray(x)?x.filter(s=>typeof s==='string'):[];return {shops:a(v.shops),names:a(v.names)}}
  function unhide(rec,old){
    const h=readHide(),was=new Set(old?old.items.map(x=>x.name):[]);
    writeObj(HIDE_KEY,{shops:h.shops.filter(s=>s!==rec.shop||(old&&old.shop===s)),names:h.names.filter(n=>was.has(n)||!rec.items.some(x=>x.name===n))});
  }
  const urls=new Map(); // 写真の表示用 URL

  function load(){try{recs=B.sortRecs(B.parseStore(localStorage.getItem(B.KEY)))}catch(e){recs=[]}}
  // push=false は同期で受け取ったとき（送り返さない）
  function save(push=true){try{localStorage.setItem(B.KEY,B.dumpStore(recs));setTimeout(buySync,0);if(push&&typeof window.piyoQueueSync==='function')window.piyoQueueSync();return true}catch(e){opts.toast('保存できませんでした（ブラウザの空きが足りないかもしれません）');return false}}

  // ---------- 写真（IndexedDB） ----------
  let dbp=null;
  function db(){
    if(dbp)return dbp;
    dbp=new Promise((res,rej)=>{try{const q=indexedDB.open('piyo-buy',1);q.onupgradeneeded=()=>q.result.createObjectStore('photos');
      q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)}catch(e){rej(e)}});
    return dbp;
  }
  async function idb(mode,fn){const d=await db();return new Promise((res,rej)=>{const tx=d.transaction('photos',mode);const st=tx.objectStore('photos');const q=fn(st);tx.oncomplete=()=>res(q&&q.result);tx.onerror=()=>rej(tx.error)})}
  const putPhoto=(id,blob)=>idb('readwrite',st=>st.put(blob,id));
  const getPhoto=id=>idb('readonly',st=>st.get(id)).catch(()=>null);
  const delPhoto=id=>idb('readwrite',st=>st.delete(id)).catch(()=>{});
  async function photoUrl(id){
    if(urls.has(id))return urls.get(id);
    const b=await getPhoto(id);if(!b)return null;const u=URL.createObjectURL(b);urls.set(id,u);return u;
  }
  function dropUrl(id){const u=urls.get(id);if(u){URL.revokeObjectURL(u);urls.delete(id)}}
  // 長い辺 900px の JPEG に縮める（1 枚 100KB ほど）
  function shrink(file){
    return new Promise((res,rej)=>{
      const img=new Image(),u=URL.createObjectURL(file);
      img.onload=()=>{const s=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement('canvas');
        c.width=Math.round(img.naturalWidth*s);c.height=Math.round(img.naturalHeight*s);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        URL.revokeObjectURL(u);c.toBlob(b=>b?res(b):rej(new Error('photo')),'image/jpeg',.8)};
      img.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('photo'))};img.src=u;
    });
  }
  const blobToData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=()=>r(null);f.readAsDataURL(b)});
  const dataToBlob=async d=>{try{return await (await fetch(d)).blob()}catch(e){return null}};

  let images=null,imagesLoading=null;
  function needImages(){
    if(images||imagesLoading)return imagesLoading;
    imagesLoading=fetch('data/piyo-images.json?t='+Date.now()).then(r=>r.ok?r.json():null).then(d=>{images=d&&typeof d==='object'?d:{};renderList();if(form)renderForm()}).catch(()=>{images={}});
    return imagesLoading;
  }
  const thumb=(it,date,cls='by-thumb')=>{const im=B.imageFor(it,date,images);return im?`<img class="${cls}" src="${esc(im.src)}" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`:''};
  function needMemo(){
    if(memo||memoLoading)return memoLoading;
    memoLoading=fetch('data/piyo-memo.json?t='+Date.now()).then(r=>r.ok?r.json():null).then(m=>{memo=m&&typeof m==='object'?m:{};if(form)renderForm()}).catch(()=>{memo={}});
    return memoLoading;
  }

  // ---------- 一覧 ----------
  const crowdDots=n=>n?`<span class="by-crowd" title="混雑度 ${n}／5：${B.CROWD[n]}"><span class="dots" aria-hidden="true">${'●'.repeat(n)}<i>${'●'.repeat(5-n)}</i></span>${esc(B.CROWD[n])}</span>`:'';
  function periods(){
    const ys=[...new Set(recs.map(r=>r.date.slice(0,4)))].sort().reverse();
    const t=B.todayJst(),ym=t.slice(0,7);
    return [['all','すべて'],[ym,'今月'],...ys.map(y=>[y,y+'年'])];
  }
  function renderList(){
    const box=$('view-buy');if(!box)return;
    const list=B.filter(recs,view),s=B.stats(list);
    const per=periods();if(!per.some(p=>p[0]===view.period))view.period='all';
    $('buy-period').innerHTML=per.map(([k,l])=>`<option value="${k}"${k===view.period?' selected':''}>${l}</option>`).join('');
    $('buy-seg').innerHTML=[['all','すべて'],['piyorin','ぴよりん'],['cookie','クッキー缶'],['village','villageメニュー'],['goods','その他'],['fav','★ お気に入り']].map(([k,l])=>
      `<button type="button" data-k="${k}" aria-pressed="${view.cat===k}">${l}</button>`).join('');
    $('buy-sum').innerHTML=recs.length?`
      <div><b>${s.visits}</b><span>回</span></div>
      <div><b>${s.piyorin}</b><span>ぴよ</span></div>
      <div><b>${s.kinds.size}</b><span>種類のぴよりん</span></div>
      <div><b>${s.yen.toLocaleString('ja-JP')}</b><span>円</span></div>
      ${s.crowdAvg!=null?`<div><b>${s.crowdAvg}</b><span>混雑の平均</span></div>`:''}
      ${s.rateAvg!=null?`<div><b>${s.rateAvg}</b><span>評価の平均</span></div>`:''}
      ${s.best.length&&s.best[0][1]>=4?`<p class="by-top">評価が高い：${s.best.filter(b=>b[1]>=4).map(([n,a])=>`${esc(n)} ★${a}`).join('・')}</p>`:''}
      ${s.top.length?`<p class="by-top">よく買う：${s.top.map(([n,c])=>`${esc(n)} ${c}`).join('・')}</p>`:''}`:'';
    $('buy-sum').hidden=!recs.length;
    $('buy-tools').hidden=!recs.length;
    $('buy-list').innerHTML=list.length?list.map(card).join(''):(recs.length
      ?'<p class="empty">この条件の記録はありません。</p>'
      :'<p class="empty by-empty">まだ記録はありません。<br>上の「＋ 記録する」から、買ったぴよりんを残せます。</p>');
    list.forEach(r=>{if(r.photo)photoUrl(r.id).then(u=>{const im=box.querySelector(`[data-ph="${r.id}"]`);if(im&&u){im.src=u;im.closest('.by-ph').hidden=false}})});
    opts.onCount(recs.length);
  }
  // 写真が無いときは、1 つめの物の画像（図鑑・公式リリース）を上に出す。出どころを小さく添える
  function headImg(r){
    for(const it of r.items){const im=B.imageFor(it,r.date,images);if(im)return `<div class="by-ph by-official"><img src="${esc(im.src)}" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"><a class="by-credit" href="${esc(/^https:\/\//.test(im.page)?im.page:'#')}" target="_blank" rel="noopener">${im.from==='zukan'?'画像：ぴよりん図鑑':'画像：公式リリース'}</a></div>`}
    return '';
  }
  function card(r){
    const t=B.total(r);
    return `<article class="by-card" data-id="${esc(r.id)}">
      ${r.photo?`<div class="by-ph" hidden><img data-ph="${esc(r.id)}" alt="" loading="lazy"></div>`:headImg(r)}
      <div class="by-in">
        <div class="by-h"><span class="by-d">${r.date.replaceAll('-','.')}<small>${wd(r.date)}${r.time?' '+esc(r.time):''}</small></span>
          <button type="button" class="by-fav" data-fav="${esc(r.id)}" aria-pressed="${r.fav}" aria-label="お気に入り" title="お気に入り">★</button></div>
        ${r.shop?`<p class="by-shop">${esc(r.shop)}</p>`:''}
        <ul class="by-items">${r.items.map(it=>`<li>${thumb(it,r.date,'by-ithumb')||'<span class="by-ithumb by-noimg" aria-hidden="true"></span>'}<span class="by-n"><span class="by-cat c-${it.cat}">${B.CATS[it.cat]}</span>${esc(it.name)}${it.limited?'<em>限定</em>':''}${it.limited&&B.firstTime(recs,r,it)?'<em class="by-new">はじめて</em>':''}</span><span class="by-q">${it.qty>1?'×'+it.qty:''}${B.lineYen(it)!=null?`<small>${B.yen(B.lineYen(it))}</small>`:''}</span>${it.rating||it.note?`<span class="by-ix">${it.rating?`<span class="by-stars" title="評価 ${it.rating}／5：${B.RATE[it.rating]}" aria-label="評価 ${it.rating}／5">${'★'.repeat(it.rating)}<i>${'★'.repeat(5-it.rating)}</i></span>`:''}${it.note?`<span class="by-note">${esc(it.note)}</span>`:''}</span>`:''}</li>`).join('')}</ul>
        <div class="by-f">${crowdDots(r.crowd)}${r.wait!=null?`<span class="by-w">待ち ${r.wait}分</span>`:''}${r.soldout?'<span class="by-w">このあと売り切れ</span>':''}${t!=null?`<b class="by-t">${B.yen(t)}</b>`:''}</div>
        ${r.memo?`<p class="by-memo">${esc(r.memo)}</p>`:''}
        <div class="by-act"><button type="button" data-edit="${esc(r.id)}">直す</button><button type="button" data-again="${esc(r.id)}">同じ物を記録</button></div>
      </div></article>`;
  }

  // ---------- 記録の画面 ----------
  function blank(){return {id:null,date:B.todayJst(),time:'',shop:'',crowd:null,wait:'',soldout:false,memo:'',fav:false,photo:false,
    newPhoto:null,dropPhoto:false,items:[{cat:'piyorin',name:'',qty:1,price:'',limited:'',period:'',rating:null,note:''}],tab:0}}
  function openForm(rec,again){
    needMemo();needImages();
    if(rec){
      form=Object.assign(blank(),JSON.parse(JSON.stringify(rec)),{newPhoto:null,dropPhoto:false,tab:0});
      form.wait=rec.wait??'';form.items=rec.items.map(it=>Object.assign({},it,{price:it.price??''}));
      if(again){form.id=null;form.date=B.todayJst();form.time='';form.crowd=null;form.wait='';form.soldout=false;form.memo='';form.photo=false;form.fav=false;form.items.forEach(x=>{x.rating=null;x.note=''})}
    }else form=blank();
    $('buy-scrim').hidden=false;$('buy-modal').hidden=false;
    lockPage();document.documentElement.classList.add('buy-open');
    renderForm();form0=B.formSnap(form);
    $('buy-modal').querySelector('.set-body').scrollTop=0;
  }
  // 開いている間は裏のページを止める（ぴよとの会話と同じ形）。overflow:hidden だけだと、iPhone は入力欄を選んだときに裏のページを動かし、
  // 閉じたあとページが飛んだり、待機のぴよがスクロールで上下にずれたりした（2026-11-04）。
  let lockY=null;
  function lockPage(){
    if(lockY!==null)return;
    lockY=window.scrollY;const w=document.body.getBoundingClientRect().width;
    Object.assign(document.body.style,{position:'fixed',top:-lockY+'px',left:'0',right:'',width:w+'px'});
  }
  function unlockPage(){
    if(lockY===null)return;
    const y=lockY;lockY=null;
    Object.assign(document.body.style,{position:'',top:'',left:'',right:'',width:''});
    window.scrollTo(0,y);
  }
  // ×・やめる・裏の幕・Esc で閉じるとき。書きかけがあれば、消してよいかを聞く（2026-12-30）
  function askClose(){
    if(!form)return;
    pull();
    if(B.formSnap(form)!==form0&&!confirm(form.id?'直している途中です。保存せずに閉じますか？\n（直した内容は消えます。元の記録は残ります）':'入力の途中です。消して閉じますか？\n（入力した内容は保存されません）'))return;
    closeForm();
  }
  function closeForm(){
    // 入力中のまま隠すと、iPhone はキーボードの候補の帯と入力の状態を残し、待機のぴよがスクロールでずれる。先に入力を終わらせる。
    const a=document.activeElement;if(a&&$('buy-modal').contains(a)&&a.blur)a.blur();
    form=null;$('buy-scrim').hidden=true;$('buy-modal').hidden=true;document.documentElement.classList.remove('buy-open');
    unlockPage();
    const p=$('by-prev');if(p&&p.dataset.u){URL.revokeObjectURL(p.dataset.u)}
  }
  const chip=(attr,label,on,sub,img)=>`<button type="button" class="by-chip${on?' on':''}${img?' has-img':''}" ${attr} aria-pressed="${!!on}">${img||''}<span>${esc(label)}${sub?`<small>${esc(sub)}</small>`:''}</span></button>`;
  // 入力中の買った物の一覧（かご）。どれを入れている途中か・いくつ・いくらかを、いつも見えるようにする（2026-11-24）
  function cartHtml(f){
    const one=f.items.length>1;
    return `<ol class="by-cl">${f.items.map((x,i)=>{const q=Math.max(1,Math.floor(+x.qty)||1),y=B.lineYen(x);
      return `<li class="${i===f.tab?'on':''}"><button type="button" class="by-cr" data-tab="${i}" aria-current="${i===f.tab}"><b>${i+1}</b><span class="by-cn">${x.name.trim()?esc(x.name):'<i>名前をまだ入れていません</i>'}</span><span class="by-cq">×${q}</span><span class="by-cy">${y!=null?B.yen(y):'値段なし'}</span>${i===f.tab&&one?'<em>入力中</em>':''}</button>${one?`<button type="button" class="by-cx" data-rmi="${i}" aria-label="${i+1}つ目を外す">×</button>`:''}</li>`}).join('')}</ol>
      <div class="by-csum"><span>${sumText(f)}</span><button type="button" class="set-act" data-add>＋ ほかの物も足す</button></div>`;
  }
  function sumText(f){const c=B.cartSum(f.items);if(!c.kinds)return 'まだ何も入っていません';
    return `${c.kinds}種類・${c.pieces}個${c.yen!=null?' · 合計 '+B.yen(c.yen):''}${c.unknown&&c.yen!=null?`（値段なし ${c.unknown}）`:''}`}
  function totText(f){const c=B.cartSum(f.items);if(!c.kinds)return '';return c.yen!=null?`合計 ${B.yen(c.yen)}・${c.pieces}個`:`${c.kinds}種類${c.pieces}個`}
  function nowText(f){return f.items.length>1?`▼ ${f.tab+1}つ目（全 ${f.items.length} つ）を入力中`:'▼ 買った物を入力中（ほかにも買ったら上の「＋ ほかの物も足す」）'}
  // 名前・数・値段を打つたびに、かごと合計を描き直す（入力欄は描き直さない）
  function refreshCart(){if(!form||!$('by-cart'))return;$('by-cart').innerHTML=cartHtml(form);$('buy-total').textContent=totText(form)}
  // 金額の欄の下の説明：いま金額がどう決まっているか
  function amtHint(it){
    const q=Math.max(1,Math.floor(+it.qty)||1),p=it.price===''||it.price==null?NaN:+it.price;
    if(Number.isFinite(p))return q>1?`${B.yen(p)} × ${q}個 = ${B.yen(p*q)}（数を変えると自動で計算）`:'1つの値段を入れると、数に合わせて金額を自動で計算します';
    if(it.amount!=null&&it.amount!=='')return `金額だけ入っています（${q}個で ${B.yen(+it.amount)}）`;
    return '1つの値段を入れると金額は自動。合計しかわからないときは金額に直接入れてください';
  }
  // 公式に値段が出ていない限定は、前の記録で入れた値段を使う（2026-11-25 ミルクティーぴよりん）
  function pastPrice(name){return B.lastPrice(recs,name,{exceptId:form&&form.id})}
  function pastText(name){const x=pastPrice(name);return x?` · ${B.yen(x.price)}（前回）`:''}
  function fillPast(it){
    if(!it||(it.price!==''&&it.price!=null)||(it.amount!=null&&it.amount!==''))return false;
    const x=pastPrice(it.name);if(!x)return false;it.price=x.price;it.amount=null;it._pf=x.date;return true;
  }
  // 入力欄を描き直さずに、金額の欄・1つの値段の欄・説明をそろえる
  function syncAmt(it,skip){
    if(skip!=='by-amt'&&$('by-amt'))$('by-amt').value=B.lineYen(it)??'';
    if(skip!=='by-price'&&$('by-price'))$('by-price').value=it.price??'';
    if($('by-amth'))$('by-amth').textContent=amtHint(it);
  }
  // × で候補から消せるチップ（前に自分で入力した物だけ）
  const delChip=(html,kind,v)=>`<span class="by-chipx">${html}<button type="button" class="by-chipdel" data-hide="${kind}" data-v="${esc(v)}" aria-label="「${esc(v)}」を候補から消す">×</button></span>`;
  // 買った物の候補：選んだ場所で売っている物を先に、ほかの場所の物は下に畳む（2026-12-30）
  function candsHtml(f,it){
    const ev=opts.events()||[],shop=f.shop,sd=B.shopOf(shop),sn=sd?sd.short:shop;
    const lim=B.limitedFor(ev,f.date,memo,it.cat),lr=x=>B.limitedRank(x,shop);
    const on=B.byShop(lim.filter(x=>x.onSale),lr),nr=B.byShop(lim.filter(x=>!x.onSale),lr),near=[...nr.here,...nr.other];
    const reg=B.byShop(B.REGULAR[it.cat]||[],x=>B.fixedRank(x,shop));
    const limChip=(x,o)=>chip(`data-lim="${esc(x.id)}"`,x.name,it.name===x.name,`${B.spanText(x,md)}${x.price!=null?' · '+B.yen(x.price):pastText(x.name)}${o&&x.place?' · '+x.place:''}`,thumb({cat:x.cat,name:x.name,lid:x.id},f.date));
    const regChip=x=>chip(`data-reg="${esc(x.name)}"`,x.name,it.name===x.name,x.price!=null?B.yen(x.price):'',thumb({cat:it.cat,name:x.name},f.date));
    const others=[...on.other.map(x=>limChip(x,true)),...reg.other.map(regChip)],none=!on.here.length&&!reg.here.length;
    const otherOn=on.other.some(x=>x.name===it.name)||reg.other.some(x=>x.name===it.name);
    const past=B.pastNames(recs,it.cat,shop,readHide()).slice(0,12);
    return `${shop?`<p class="by-hint">「${esc(sn)}」で売っている物を先に並べています。</p>`:'<p class="by-hint">上で場所を選ぶと、その場所で売っている物が先に並びます。</p>'}
        ${on.here.length?`<p class="by-lab">${md(f.date)} に${f.date<B.todayJst()?'売っていた':'売っている'}限定</p><div class="by-chips">${on.here.map(x=>limChip(x)).join('')}</div>`:''}
        ${reg.here.length?`<p class="by-lab">${it.cat==='goods'?'定番のおかし':it.cat==='village'?'ぴよりんvillage 限定のメニュー':'定番'}</p><div class="by-chips">${reg.here.map(regChip).join('')}</div>`:''}
        ${past.length?`<p class="by-lab">前に入力した名前（× で候補から消せます）</p><div class="by-chips">${past.map(n=>delChip(chip(`data-past="${esc(n)}"`,n,it.name===n,pastText(n).replace(/^ · /,'')),'name',n)).join('')}</div>`:''}
        ${others.length?`<details class="by-near"${none||otherOn?' open':''}><summary>ほかの場所の物（${others.length}）</summary><div class="by-chips">${others.join('')}</div></details>`:''}
        ${near.length?`<details class="by-near"${near.some(x=>x.name===it.name)?' open':''}><summary>前後 1 週間の限定（${near.length}）</summary><div class="by-chips">${near.map(x=>chip(`data-lim="${esc(x.id)}"`,x.name,it.name===x.name,B.spanText(x,md),thumb({cat:x.cat,name:x.name,lid:x.id},x.start))).join('')}</div></details>`:''}
        ${it.cat==='village'?'':it.cat!=='goods'||B.limitedFor(ev,f.date,memo,null).some(x=>x.cat==='goods')?`<details class="by-near" id="by-all"${f.allOpen?' open':''}><summary>これまでの限定から探す</summary>
          <input type="search" id="by-allq" value="${esc(f.allQ||'')}" placeholder="例：ハロウィン、2025、ゴジラ" aria-label="これまでの限定を探す">
          <div class="by-chips" id="by-allres">${allChips(f,it)}</div></details>`:''}`;
  }
  function renderForm(){
    if(!form)return;
    const f=form, it=f.items[f.tab]||f.items[0];
    const ev=opts.events()||[];
    const lim=B.limitedFor(ev,f.date,memo,it.cat);
    const allLim=B.limitedFor(ev,f.date,memo,null);
    // 場所の候補：店・この日の限定の場所・前に書いた場所
    const hide=readHide(),used=B.pastShops(recs,hide);
    const limPlaces=[...new Set(allLim.filter(x=>x.onSale&&x.place&&x.cat!=='goods').flatMap(x=>x.place.split(/[、,，・]/)).map(p=>p.trim()).filter(p=>p&&!B.SHOPS.some(sh=>sh.name.includes(p)||p.includes(sh.short)||/^ぴよりん(shop|village)?$/.test(p))))];
    const shops=[...B.SHOPS.map(s=>s.name),...limPlaces,...used].filter((v,i,a)=>a.indexOf(v)===i&&!hide.shops.includes(v)).slice(0,12);
    const shopDef=B.shopOf(f.shop);
    const sibs=f.id?B.sameVisit(recs.filter(r=>!(f.mergeIds||[]).includes(r.id)),{id:f.id,date:f.date,shop:f.shop}):[];
    const hit=lim.find(x=>x.name===it.name);
    $('buy-h').textContent=f.id?'記録を直す':'ぴよりんを記録する';
    $('buy-form').innerHTML=`
      <section class="set-sec"><h3>いつ</h3>
        <div class="by-row"><input type="date" id="by-date" value="${esc(f.date)}" max="${B.addDays(B.todayJst(),1)}" aria-label="買った日">
          <input type="time" id="by-time" value="${esc(f.time)}" aria-label="買った時刻（わからなければ空で）"></div>
        <div class="by-chips">${chip('data-day="0"','今日',f.date===B.todayJst())}${chip('data-day="-1"','昨日',f.date===B.addDays(B.todayJst(),-1))}${chip('data-day="-2"','おととい',f.date===B.addDays(B.todayJst(),-2))}${f.date<B.addDays(B.todayJst(),-2)?`<span class="by-past">過去の記録（${esc(f.date.replaceAll('-','.'))}）</span>`:''}</div>
      </section>
      <section class="set-sec"><h3>どこで</h3>
        <div class="by-chips">${shops.map(s=>{const c=chip(`data-shop="${esc(s)}"`,s,f.shop===s);return used.includes(s)?delChip(c,'shop',s):c}).join('')}</div>
        <label class="by-fld"><span>場所（自由に入力もできます）</span><input type="text" id="by-shop" value="${esc(f.shop)}" maxlength="60" placeholder="例：アスティ静岡"></label>
        ${shopDef&&shopDef.slots.length?`<p class="by-lab">${esc(shopDef.short)}の販売の回（選ぶと買った時刻に入ります。選ばなくても記録できます）</p><div class="by-chips">${chip('data-noslot','選ばない',!shopDef.slots.some(s=>f.time===B.slotTime(s)))}${shopDef.slots.map(s=>chip(`data-slot="${s}"`,s+' の回',f.time===B.slotTime(s))).join('')}</div>`:''}
      </section>
      <section class="set-sec"><h3>買った物</h3>
        ${sibs.length?`<div class="by-dup"><p>同じ日・同じ場所の記録がほかに ${sibs.length} 件あります（${esc(sibs.flatMap(r=>r.items.map(x=>x.name)).slice(0,4).join('、'))}${sibs.flatMap(r=>r.items).length>4?' など':''}）。</p><button type="button" class="set-act" data-mergeall>この記録に 1 つにまとめる</button></div>`:''}
        <div class="by-cart" id="by-cart">${cartHtml(f)}</div>
        <p class="by-now" id="by-now">${nowText(f)}</p>
        <div class="by-seg" role="group" aria-label="分類">${Object.entries(B.CATS).map(([k,l])=>`<button type="button" data-cat="${k}" aria-pressed="${it.cat===k}">${l}</button>`).join('')}</div>
        <div class="by-cands" id="by-cands">${candsHtml(f,it)}</div>
        <label class="by-fld"><span>${it.cat==='goods'?'品名（自由に入力）':'名前（自由に入力もできます）'}</span>
          <input type="text" id="by-name" value="${esc(it.name)}" maxlength="60" placeholder="${it.cat==='goods'?'例：ぴよりんトートバッグ':it.cat==='cookie'?'例：ひよりの手作りクッキー缶（冬ver.）':it.cat==='village'?'例：ぴよりんパフェ':'例：ハロウィンぴよりん'}" list="by-names" autocomplete="off"></label>
        <datalist id="by-names">${[...new Set(recs.flatMap(r=>r.items.filter(x=>x.cat===it.cat).map(x=>x.name)))].filter(n=>!hide.names.includes(n)).map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
        <div class="by-row">
          <label class="by-fld by-qty"><span>数</span><span class="by-step"><button type="button" data-qty="-1" aria-label="1つ減らす">−</button><input type="number" id="by-qty" inputmode="numeric" min="1" max="999" value="${esc(it.qty)}"><button type="button" data-qty="1" aria-label="1つ増やす">＋</button></span></label>
          <label class="by-fld"><span>1つの値段（円）</span><input type="number" id="by-price" inputmode="numeric" min="0" value="${esc(it.price)}" placeholder="わからなければ空で"></label>
          <label class="by-fld"><span>金額（円）</span><input type="number" id="by-amt" inputmode="numeric" min="0" value="${esc(B.lineYen(it)??'')}" placeholder="1つの値段×数で自動"></label>
        </div>
        <p class="by-hint" id="by-amth">${amtHint(it)}</p>
        ${hit&&hit.prices.length>1?`<div class="by-chips">${hit.prices.map(p=>chip(`data-pp="${p.price}"`,(p.label||'値段')+' '+B.yen(p.price),+it.price===p.price)).join('')}</div>`:''}
        ${hit&&hit.prices.length?'<p class="by-hint">値段は記事のまとめから入れました。ちがうときは直してください。</p>':it._pf?`<p class="by-hint">値段は前の記録（${esc(it._pf.replaceAll('-','/').slice(5))}）から入れました。ちがうときは直してください。</p>`:''}
        <div class="by-fld"><span>この物の評価</span>
          <div class="by-rate" role="radiogroup" aria-label="評価（5 段階）">${[1,2,3,4,5].map(n=>`<button type="button" role="radio" data-rate="${n}" aria-checked="${it.rating===n}" aria-label="${n}／5" title="${B.RATE[n]}">${(it.rating||0)>=n?'★':'☆'}</button>`).join('')}<small>${it.rating?esc(B.RATE[it.rating]):'押して選ぶ（もう一度押すと消す）'}</small></div></div>
        <label class="by-fld"><span>この物のメモ</span><textarea id="by-note" rows="2" maxlength="500" placeholder="味・食感・表情・また買いたいか など">${esc(it.note||'')}</textarea></label>
        <div class="by-row by-lact"><button type="button" class="set-act" data-add>＋ ほかの物も足す</button>${f.items.length>1?'<button type="button" class="set-act by-danger" data-rm>この物を外す</button>':''}</div>
      </section>
      <section class="set-sec"><h3>混み具合</h3>
        <div class="by-crowd5" role="radiogroup" aria-label="混雑度">${[1,2,3,4,5].map(n=>`<button type="button" role="radio" data-crowd="${n}" aria-checked="${f.crowd===n}"><b>${n}</b><small>${B.CROWD[n]}</small></button>`).join('')}</div>
        <div class="by-row"><label class="by-fld"><span>待った時間（分）</span><input type="number" id="by-wait" inputmode="numeric" min="0" max="1440" value="${esc(f.wait)}" placeholder="例：20"></label>
          <label class="by-chk"><input type="checkbox" id="by-sold"${f.soldout?' checked':''}><span>このあと売り切れた</span></label></div>
      </section>
      <section class="set-sec"><h3>この日のメモ・写真</h3>
        <textarea id="by-memo" rows="3" maxlength="1000" placeholder="だれと行ったか・お店のようす・天気 など">${esc(f.memo)}</textarea>
        <div class="by-row"><label class="set-act by-file">写真を選ぶ<input type="file" id="by-photo" accept="image/*" hidden></label>
          ${(f.photo&&!f.dropPhoto)||f.newPhoto?'<button type="button" class="set-act by-danger" data-nophoto>写真を外す</button>':''}</div>
        <img id="by-prev" class="by-prev" alt="" hidden>
      </section>
      ${f.id?'<section class="set-sec"><button type="button" class="set-act by-danger" data-buydel>この記録を消す</button></section>':''}`;
    $('buy-total').textContent=totText(f);
    // 写真の見本
    const pv=$('by-prev');
    if(f.newPhoto){const u=URL.createObjectURL(f.newPhoto);pv.src=u;pv.dataset.u=u;pv.hidden=false}
    else if(f.photo&&!f.dropPhoto&&f.id){photoUrl(f.id).then(u=>{if(u&&$('by-prev')){$('by-prev').src=u;$('by-prev').hidden=false}})}
  }
  function allChips(f,it){
    const g=B.byShop(B.allLimited(opts.events()||[],f.date,memo,it.cat,f.allQ),x=>B.limitedRank(x,f.shop)),all=[...g.here,...g.other];
    const seen=new Set(all.map(x=>B.nkey(x.name)));
    const arc=B.archiveItems(images,it.cat,f.allQ).filter(x=>!seen.has(B.nkey(x.name))&&(seen.add(B.nkey(x.name)),true));
    if(!all.length&&!arc.length)return '<p class="by-hint">見つかりません。下の欄に自由に入力できます。</p>';
    const MAX=f.allQ?60:30;
    return [...all.map(x=>chip(`data-lim="${esc(x.id)}" data-setdate="1"`,x.name,it.name===x.name,`${x.start.slice(0,4)}.${B.spanText(x,md)}`,thumb({cat:x.cat,name:x.name,lid:x.id},x.start))),
      ...arc.map(x=>chip(`data-arc="${esc(x.id)}"`,x.name,it.name===x.name,x.sub,thumb({cat:it.cat,name:x.name,lid:x.src==='release'?x.id:''},x.date||f.date)))]
      .slice(0,MAX).join('')+(all.length+arc.length>MAX?`<p class="by-hint">ほかに ${all.length+arc.length-MAX} 件。ことばで絞ってください（例：2024、ハロウィン）。</p>`:'');
  }
  function pickArchive(id){
    const it=form.items[form.tab];
    const z=(images&&images.zukan||[]).find(x=>x.id===id),r=images&&images.releases&&images.releases[id];
    if(z){it.name=z.name;it.limited=z.name;it.period=z.date||'';it.lid=''}
    else if(r){it.name=r.name;it.limited=r.name;it.period=r.date||'';it.lid=id}
  }
  // 入力欄の今の値を form に写す（描き直す前に呼ぶ）
  function pull(){
    if(!form||!$('by-date'))return;const f=form,it=f.items[f.tab];
    f.date=$('by-date').value||f.date;f.time=$('by-time').value;f.shop=$('by-shop').value.trim();f.wait=$('by-wait').value;
    f.soldout=$('by-sold').checked;f.memo=$('by-memo').value;
    if(it){const n=$('by-name').value.trim();if(n!==it.name){it.name=n;it.limited='';it.period='';it.lid=''}it.qty=$('by-qty').value;it.price=$('by-price').value;it.note=$('by-note').value}
  }
  function pickLimited(id,setDate){
    const ev=(opts.events()||[]).find(e=>e.id===id);if(!ev)return;
    if(setDate&&(form.date<ev.start||form.date>B.lastDay(ev)))form.date=ev.start>B.todayJst()?B.todayJst():ev.start; // 買った日が期間の外なら、期間の初日にする（あとで直せる）
    const it=form.items[form.tab];const x=B.limitedFor([ev],form.date,memo,null)[0]||{name:B.itemName(ev.title),price:null};
    it.cat=B.eventCat(ev)||it.cat;it.name=x.name;it.limited=x.name;it.period=B.isOpen(ev)?`${ev.start}〜`:`${ev.start}〜${ev.end||ev.start}`;it.lid=ev.id;
    it._pf='';
    if(x.price!=null){it.price=x.price;it.amount=null}
    else if(!(it.price!==''&&it.price!=null))fillPast(it);
    // 場所がまだなら、売っている所が 1 つのときだけ入れる（決まった店は、選択肢と同じ名前で）
    const ks=B.placeKeys(x.place);
    if(!form.shop&&x.place&&ks.length<2&&!/、/.test(x.place))form.shop=ks.length?B.SHOPS.find(s=>s.key===ks[0]).name:x.place;
  }
  async function submit(more){
    pull();const f=form;
    const items=f.items.filter(x=>x.name.trim());
    if(!items.length){opts.toast('買った物の名前を入れてください');form.tab=0;renderForm();setTimeout(()=>$('by-name')&&$('by-name').focus(),50);return}
    const now=Date.now(),old=f.id?recs.find(r=>r.id===f.id):null;
    const rec=B.normalize({id:f.id||B.newId(now),date:f.date,time:f.time,shop:f.shop,crowd:f.crowd,wait:f.wait,soldout:f.soldout,memo:f.memo,fav:f.fav,
      photo:f.newPhoto?true:(f.photo&&!f.dropPhoto),pv:f.newPhoto?now:(old&&old.pv),items,createdAt:old?old.createdAt:now,updatedAt:now},now);
    if(!rec){opts.toast('日付を確かめてください');return}
    // 新しい記録で、同じ日・同じ場所の記録がもうあれば、そこに足すかを聞く（同じ買い物を何件にも分けてしまわないように）
    let into=null;
    if(!old){const sib=B.sameVisit(recs,rec)[0];
      if(sib&&!(f.newPhoto&&sib.photo)&&confirm(`${sib.date.replaceAll('-','.')}${sib.shop?'・'+sib.shop:''} の記録がもうあります（${sib.items.map(x=>x.name+(x.qty>1?' ×'+x.qty:'')).join('、')}）。\nいま入れた物を、その記録に足しますか？\n（キャンセルを押すと、別の記録として保存します）`))into=sib}
    const tgt=into?B.mergeInto(into,rec,now):rec;
    if(f.newPhoto){try{await putPhoto(tgt.id,f.newPhoto);dropUrl(tgt.id);setHave(tgt.id,tgt.pv)}catch(e){tgt.photo=false;delete tgt.pv;opts.toast('写真は保存できませんでした')}}
    else if(f.dropPhoto&&old&&old.photo){await delPhoto(rec.id);dropUrl(rec.id);setHave(rec.id,null)}
    // 編集の画面で「1 つにまとめる」を押した記録は消す（ほかの端末でも消えるように印を残す）
    const gone=(f.mergeIds||[]).filter(id=>id!==tgt.id&&recs.some(r=>r.id===id));
    if(gone.length){const g=readObj(GONE_KEY);for(const id of gone){g[id]=now;const r=recs.find(x=>x.id===id);if(r&&r.photo){await delPhoto(id);dropUrl(id);setHave(id,null)}}writeObj(GONE_KEY,g)}
    recs=B.sortRecs((old||into?recs.map(r=>r.id===tgt.id?tgt:r):[...recs,tgt]).filter(r=>!gone.includes(r.id)));
    if(!save())return;
    unhide(rec,old);
    const keep=more?{date:tgt.date,shop:tgt.shop}:null;
    closeForm();renderList();
    if(keep){openForm(null);Object.assign(form,keep);renderForm();form0=B.formSnap(form)}
    const lim=rec.items.find(it=>it.limited&&B.firstTime(recs,tgt,it));
    const c=B.cartSum(tgt.items);
    opts.toast(lim?`はじめての ${lim.name} を記録したぴよ！`:into?`前の記録に足したぴよ（${c.kinds}種類${c.pieces}個）`:gone.length?`${gone.length+1} 件を 1 つにまとめたぴよ`:old?'記録を直したぴよ':'記録したぴよ！');
  }
  async function remove(id){
    const r=recs.find(x=>x.id===id);if(!r)return;
    if(!confirm(`${r.date.replaceAll('-','.')} の記録（${r.items.map(x=>x.name).join('、')}）を消しますか？`))return;
    const g=readObj(GONE_KEY);g[id]=Date.now();writeObj(GONE_KEY,g); // ほかの端末でも消えるように印を残す
    recs=recs.filter(x=>x.id!==id);save();if(r.photo){await delPhoto(id);dropUrl(id);setHave(id,null)}
    closeForm();renderList();opts.toast('記録を消しました');
  }

  // ---------- Mac の selfbase へ送る（Mac のつなぎ方があり、設定が入りのとき。iPhone の中の保存は今のまま） ----------
  const SENT_KEY='piyo-buy-sent';
  function readSent(){try{const v=JSON.parse(localStorage.getItem(SENT_KEY)||'null');return {sent:v&&v.sent&&typeof v.sent==='object'?v.sent:{},removed:v&&Array.isArray(v.removed)?v.removed:[],asked:v&&typeof v.asked==='boolean'?v.asked:undefined}}catch(_){return {sent:{},removed:[],asked:undefined}}}
  function writeSent(st){try{localStorage.setItem(SENT_KEY,JSON.stringify(st))}catch(_){}}
  let syncing=false,syncAgain=false;
  async function buySync(){
    const X=window.PiyoExtras;if(!X||!X.flagOn||!X.macJson)return;
    if(syncing){syncAgain=true;return}
    syncing=true;
    try{
      if(!X.flagOn(localStorage,'buysync'))return;
      const link=X.readMacLink(localStorage);if(!link)return;
      let st=readSent();
      if(st.asked!==true){ // 最初の 1 回だけ聞く。いいえなら、今ある記録は送った扱いにして、あとの記録だけ送る
        if(recs.length&&!confirm(`今までの記録 ${recs.length}件を Mac の selfbase にも送りますか`))st.sent=Object.fromEntries(recs.map(r=>[r.id,r.updatedAt]));
        st.asked=true;writeSent(st);
      }
      for(let i=0;i<10;i++){ // 50 件ずつ。つながらない・503 のときはそのまま（次に開いたとき送り直す）
        const d=B.syncDiff(recs,st);
        if(!d.records.length&&!d.removed.length)break;
        const r=await X.macJson(link,'/piyo-news/buy',d);
        if(!r.ok||!r.body||r.body.ok!==true)break;
        const failed=Array.isArray(r.body.failed)?r.body.failed:[];
        st=B.syncApply(st,d.records,d.removed,failed);writeSent(st);
        if(failed.length)break;
      }
    }catch(_){/* 送れなかった分は次に開いたとき */}
    finally{syncing=false;if(syncAgain){syncAgain=false;buySync()}}
  }

  // ---------- 端末どうしの同期（合言葉の gist。index.html の doSync から呼ぶ。設定「購入記録をほかの端末と同期する」が入りのとき） ----------
  //   記録は同期の gist の piyorin-purchases.json、写真は別の gist（piyorin-photos.json の目印つき）に 1 枚 1 ファイル
  const GONE_KEY='piyo-buy-gone',HAVE_KEY='piyo-buy-pv',BUY_FILE='piyorin-purchases.json',PH_MARK='piyorin-photos.json';
  const phName=id=>`p-${id}.txt`;
  function readObj(k){try{const v=JSON.parse(localStorage.getItem(k)||'null');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch(_){return {}}}
  function writeObj(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}}
  function setHave(id,pv){const h=readObj(HAVE_KEY);if(pv)h[id]=pv;else delete h[id];writeObj(HAVE_KEY,h)}
  const gistOn=()=>{const X=window.PiyoExtras;return !X||!X.flagOn||X.flagOn(localStorage,'buygist')};
  const syncOn=()=>{try{const v=JSON.parse(localStorage.getItem('piyo-sync')||'null');return !!(v&&v.token)}catch(_){return false}};
  async function fileText(f){return f.truncated&&f.raw_url?await fetch(f.raw_url,{cache:'no-store'}).then(r=>r.text()):f.content}
  async function photoGistId(gh){
    for(let pg=1;pg<=10;pg++){const l=await gh('/gists?per_page=100&page='+pg);const g=l.find(x=>x.files&&x.files[PH_MARK]);if(g)return g.id;if(l.length<100)break}
    const g=await gh('/gists',{method:'POST',body:JSON.stringify({description:'ぴよりんニュースの購入記録の写真（自動同期）',public:false,files:{[PH_MARK]:{content:JSON.stringify({v:1})}}})});
    return g.id;
  }
  // gh(path,opt) は index.html の GitHub の口、gist は同期の gist の id、files はその gist の files（読んだばかりの物）
  async function gistSync({gh,gist,files}){
    if(!gistOn())return;
    const f=files&&files[BUY_FILE];
    let remote={records:[],gone:{},photos:{},photoGist:''};
    if(f){try{const j=JSON.parse(await fileText(f)||'{}');remote={records:Array.isArray(j.records)?j.records:[],gone:readJ(j.gone),photos:readJ(j.photos),photoGist:typeof j.photoGist==='string'?j.photoGist:''}}catch(_){}}
    const have=readObj(HAVE_KEY),got={};let pvAdded=false;
    for(const r of recs)if(r.photo&&!r.pv&&await getPhoto(r.id)){r.pv=r.updatedAt;have[r.id]=got[r.id]=r.pv;pvAdded=true} // 同期の前に撮った写真にも版を付ける
    const localGone=readObj(GONE_KEY);
    const m=B.syncMerge(recs,localGone,remote.records,remote.gone);
    const plan=B.photoPlan(m.list,have,remote.photos);
    const photos=Object.assign({},remote.photos);let photoGist=remote.photoGist;
    if(plan.up.length||plan.drop.length){
      if(!photoGist)photoGist=await photoGistId(gh);
      for(const id of plan.up){ // 1 枚ずつ送る（1 枚 100〜300KB）
        const b=await getPhoto(id);const d=b&&await blobToData(b);if(!d)continue;
        await gh('/gists/'+photoGist,{method:'PATCH',body:JSON.stringify({files:{[phName(id)]:{content:d}}})});photos[id]=have[id];
      }
      if(plan.drop.length){
        try{await gh('/gists/'+photoGist,{method:'PATCH',body:JSON.stringify({files:Object.fromEntries(plan.drop.map(id=>[phName(id),null]))})})}catch(_){/* もう無い写真は消せなくてよい */}
        for(const id of plan.drop)delete photos[id];
      }
    }
    if(plan.down.length&&photoGist){
      const pg=await gh('/gists/'+photoGist);
      for(const id of plan.down){const pf=pg.files&&pg.files[phName(id)];if(!pf)continue;
        const b=await dataToBlob(await fileText(pf));if(b&&/^image\//.test(b.type)){try{await putPhoto(id,b);dropUrl(id);got[id]=photos[id]}catch(_){}}}
    }
    // 写真を送り受けする間（数秒）にこの端末で保存・削除した分も入れて、合わせ直してから書く（上書きで消さない）
    const nowGone=readObj(GONE_KEY);
    const fin=B.syncMerge(recs,nowGone,m.list,m.gone);
    const want=new Set(fin.list.filter(r=>r.photo).map(r=>r.id));
    for(const r of recs)if(r.photo&&!want.has(r.id)){await delPhoto(r.id);dropUrl(r.id)} // ほかの端末で消した・写真を外した記録
    const h=Object.assign(readObj(HAVE_KEY),got);
    for(const id of Object.keys(h))if(!want.has(id))delete h[id];
    writeObj(HAVE_KEY,h);
    if(pvAdded||B.canonBuy(fin.list,fin.gone)!==B.canonBuy(recs,nowGone)){recs=fin.list;writeObj(GONE_KEY,fin.gone);save(false);renderList()}
    else writeObj(GONE_KEY,fin.gone);
    renderSet();
    const r0=B.syncMerge([],{},remote.records,remote.gone);
    if(!f||B.canonBuy(fin.list,fin.gone)!==B.canonBuy(r0.list,r0.gone)||JSON.stringify(photos)!==JSON.stringify(remote.photos)||photoGist!==remote.photoGist)
      await gh('/gists/'+gist,{method:'PATCH',body:JSON.stringify({files:{[BUY_FILE]:{content:JSON.stringify({v:1,updated:new Date().toISOString(),records:fin.list,gone:fin.gone,photos,photoGist})}}})});
  }
  const readJ=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};

  // ---------- 書き出し・読み込み（設定の画面） ----------
  async function exportAll(){
    const out=[];for(const r of recs){const o=Object.assign({},r);if(r.photo){const b=await getPhoto(r.id);if(b)o.photoData=await blobToData(b)}out.push(o)}
    const blob=new Blob([JSON.stringify({app:'piyorin-news',kind:'purchases',v:1,exportedAt:new Date().toISOString(),records:out},null,1)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`ぴよりん購入記録_${B.todayJst()}.json`;
    document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
  }
  async function importFile(file){
    let d;try{d=JSON.parse(await file.text())}catch(e){opts.toast('読めないファイルでした');return}
    const list=Array.isArray(d)?d:(d&&Array.isArray(d.records)?d.records:null);
    if(!list){opts.toast('購入記録のファイルではないようです');return}
    const m=B.merge(recs,list);
    const photos=new Map(list.filter(r=>r&&r.id&&typeof r.photoData==='string'&&r.photoData.startsWith('data:image/')).map(r=>[r.id,r.photoData]));
    for(const r of m.list){if(photos.has(r.id)){const b=await dataToBlob(photos.get(r.id));if(b){try{await putPhoto(r.id,b);dropUrl(r.id);r.photo=true}catch(e){r.photo=false}}else r.photo=false}}
    recs=m.list;save();renderList();renderSet();
    opts.toast(`読み込みました（新しく ${m.added}件・更新 ${m.updated}件）`);
  }
  function renderSet(){
    const el=$('set-buy');if(!el)return;
    const shared=syncOn()&&gistOn();
    el.innerHTML=`<p class="set-note">記録は ${recs.length}件。${shared?'「同期」の合言葉で、ほかの端末（iPhone・Mac）と同じ記録を見られます（写真も同期します）。':'この端末のブラウザにだけ保存されます。ほかの端末と同じ記録を見るには、ブックマークの「同期を設定」で合言葉を入れてください。'}機種を変える前やブラウザのデータを消す前に、書き出しておくと安心です（写真も入ります）。</p>
      <div class="by-row"><button type="button" class="set-act" id="buy-export"${recs.length?'':' disabled'}>書き出す</button>
      <label class="set-act by-file">ファイルから読み込む<input type="file" id="buy-import" accept="application/json,.json" hidden></label></div>`;
  }

  // ---------- つなぐ ----------
  function mount(o){
    opts=Object.assign(opts,o||{});load();
    const box=$('view-buy');if(!box)return;
    box.addEventListener('click',e=>{
      const t=e.target.closest('button');if(!t)return;
      if(t.id==='buy-new')return openForm(null);
      if(t.dataset.k){view.cat=t.dataset.k;return renderList()}
      if(t.dataset.edit)return openForm(recs.find(r=>r.id===t.dataset.edit));
      if(t.dataset.again)return openForm(recs.find(r=>r.id===t.dataset.again),true);
      if(t.dataset.fav){const r=recs.find(x=>x.id===t.dataset.fav);if(r){r.fav=!r.fav;r.updatedAt=Date.now();save();renderList()}}
    });
    $('buy-period').addEventListener('change',e=>{view.period=e.target.value;renderList()});
    let tm;$('buy-q').addEventListener('input',e=>{clearTimeout(tm);tm=setTimeout(()=>{view.q=e.target.value;renderList()},120)});
    const m=$('buy-modal');
    m.addEventListener('click',e=>{
      const t=e.target.closest('button');if(!t||!form)return;
      if(t.id==='buy-close'||t.id==='buy-cancel')return askClose();
      if(t.id==='buy-save')return submit(false);
      if(t.id==='buy-more')return submit(true);
      pull();const it=form.items[form.tab];
      const picked=t.dataset.reg||t.dataset.past||((t.dataset.lim||t.dataset.arc)&&t.classList.contains('on')?it.name:'');
      if(t.dataset.hide){ // 前に入力した場所・名前を候補から消す（記録は消さない）
        const v=t.dataset.v,k=t.dataset.hide==='shop'?'shops':'names';
        if(!confirm(`「${v}」を候補から消しますか？\n（これまでの記録は消えません。もう一度入力して保存すると、また候補に出ます）`))return;
        const h=readHide();h[k]=[...new Set([...h[k],v])];writeObj(HIDE_KEY,h);
        opts.toast('候補から消しました')}
      else if(picked&&picked===it.name&&t.classList.contains('on'))Object.assign(it,{name:'',price:'',amount:null,_pf:'',limited:'',period:'',lid:''}); // 選んだ物をもう一度押すと、選ぶのをやめる
      else if(t.dataset.past){Object.assign(it,{name:t.dataset.past,price:'',amount:null,_pf:'',limited:'',period:'',lid:''});fillPast(it)}
      else if(t.dataset.cat){if(it.cat!==t.dataset.cat){it.cat=t.dataset.cat;if(it.limited||B.REGULAR[it.cat]&&!B.fixedFor(it.cat).some(x=>x.name===it.name)){it.name='';it.price='';it.limited='';it.period='';it.lid=''}}}
      else if(t.dataset.lim){pickLimited(t.dataset.lim,!!t.dataset.setdate);form.allOpen=!!t.dataset.setdate}
      else if(t.dataset.day)form.date=B.addDays(B.todayJst(),+t.dataset.day);
      else if(t.dataset.reg){const x=B.fixedFor(it.cat).find(r=>r.name===t.dataset.reg);if(x){it.name=x.name;it.price=x.price??'';it.amount=null;it._pf='';it.limited='';it.period='';it.lid='';if(x.price==null)fillPast(it)}}
      else if(t.dataset.arc){pickArchive(t.dataset.arc);form.allOpen=true}
      else if(t.dataset.pp){it.price=+t.dataset.pp;it.amount=null;it._pf=''}
      else if(t.dataset.qty)it.qty=Math.max(1,Math.min(999,(+it.qty||1)+(+t.dataset.qty)));
      else if('add' in t.dataset){
        const blankAt=form.items.findIndex(x=>!x.name.trim());
        if(blankAt>=0){form.tab=blankAt;renderForm();opts.toast(`${blankAt+1}つ目の名前をまだ入れていません。先に入れてください`);const n=$('by-name');if(n){n.scrollIntoView({block:'center'});n.focus()}return}
        form.items.push({cat:it.cat,name:'',qty:1,price:'',limited:'',period:'',rating:null,note:''});form.tab=form.items.length-1;
        renderForm();const c=$('by-cart');if(c)c.scrollIntoView({block:'start'});opts.toast(`${form.items.length}つ目を入れてください`);return}
      else if('rm' in t.dataset){form.items.splice(form.tab,1);form.tab=Math.max(0,form.tab-1)}
      else if(t.dataset.rmi){const i=+t.dataset.rmi;if(form.items.length<2)return;const x=form.items[i];
        if(x.name.trim()&&!confirm(`「${x.name}」を外しますか？`))return;
        form.items.splice(i,1);if(form.tab>=i&&form.tab>0)form.tab--}
      else if('mergeall' in t.dataset){
        const sibs=B.sameVisit(recs.filter(r=>!(form.mergeIds||[]).includes(r.id)),{id:form.id,date:form.date,shop:form.shop});if(!sibs.length)return;
        if(!confirm(`同じ日・同じ場所の記録 ${sibs.length} 件を、この記録にまとめます。\n保存を押すと 1 つの記録になり、ほかの ${sibs.length} 件は消えます。`))return;
        form.items=form.items.filter(x=>x.name.trim());
        for(const r of sibs){form.items.push(...r.items.map(x=>Object.assign({},x,{price:x.price??''})));
          if(!form.time&&r.time)form.time=r.time;if(form.crowd==null&&r.crowd!=null)form.crowd=r.crowd;if(form.wait===''&&r.wait!=null)form.wait=r.wait;
          form.soldout=form.soldout||r.soldout;form.fav=form.fav||r.fav;if(r.memo&&!form.memo.includes(r.memo))form.memo=[form.memo,r.memo].filter(Boolean).join('\n');
          if(r.photo&&!(form.photo&&!form.dropPhoto)&&!form.newPhoto)getPhoto(r.id).then(b=>{if(b&&form&&!form.newPhoto){form.newPhoto=b;form.dropPhoto=false;renderForm()}});}
        form.items=form.items.slice(0,30);form.mergeIds=[...(form.mergeIds||[]),...sibs.map(r=>r.id)];
        opts.toast('まとめました。保存を押すと 1 つの記録になります')}
      else if(t.dataset.tab)form.tab=+t.dataset.tab;
      else if(t.dataset.shop){ // 店を替えたら、前の店の販売の回で入れた時刻は消す
        const old=B.shopOf(form.shop),pick=form.shop===t.dataset.shop?'':t.dataset.shop,nw=B.shopOf(pick);form.shop=pick; // もう一度押すと、選ぶのをやめる
        if(old&&old!==nw&&old.slots.some(x=>B.slotTime(x)===form.time)&&!(nw&&nw.slots.some(x=>B.slotTime(x)===form.time)))form.time='';
      }
      else if('noslot' in t.dataset){const d=B.shopOf(form.shop);if(d&&d.slots.some(x=>B.slotTime(x)===form.time))form.time=''} // 回で入れた時刻だけ消す（自分で打った時刻は残す）
      else if(t.dataset.slot){const v=B.slotTime(t.dataset.slot);form.time=form.time===v?'':v} // もう一度押すと消す
      else if(t.dataset.rate){const n=+t.dataset.rate;it.rating=it.rating===n?null:n}
      else if(t.dataset.crowd){const n=+t.dataset.crowd;form.crowd=form.crowd===n?null:n}
      else if('nophoto' in t.dataset){form.newPhoto=null;form.dropPhoto=true}
      else if('buydel' in t.dataset)return remove(form.id);
      else return;
      const sc=m.querySelector('.set-body').scrollTop;renderForm();m.querySelector('.set-body').scrollTop=sc;
    });
    m.addEventListener('toggle',e=>{if(form&&e.target.id==='by-all')form.allOpen=e.target.open},true);
    m.addEventListener('change',async e=>{
      if(!form)return;
      if(e.target.id==='by-date'){pull();renderForm();return}
      if(e.target.id==='by-photo'&&e.target.files[0]){pull();try{form.newPhoto=await shrink(e.target.files[0]);form.dropPhoto=false}catch(_){opts.toast('この写真は読めませんでした')}renderForm()}
    });
    m.addEventListener('input',e=>{if(form&&e.target.id==='by-shop'){form.shop=e.target.value.trim();$('by-cands').innerHTML=candsHtml(form,form.items[form.tab]);return}if(form&&e.target.id==='by-allq'){form.allQ=e.target.value;const it=form.items[form.tab];$('by-allres').innerHTML=allChips(form,it);return}if(form&&e.target.id==='by-amt'){const it=form.items[form.tab];pull();Object.assign(it,B.fromAmount(e.target.value,it.qty));it._pf='';syncAmt(it,'by-amt');refreshCart();return}
      if(form&&(e.target.id==='by-price'||e.target.id==='by-qty'||e.target.id==='by-name')){const it=form.items[form.tab];pull();
        if(e.target.id==='by-price'){it.amount=null;it._pf=''}
        if(e.target.id==='by-name'&&fillPast(it))syncAmt(it);else syncAmt(it,e.target.id==='by-price'?'by-price':'');
        refreshCart()}});
    $('buy-scrim').addEventListener('click',askClose);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&form)askClose()});
    const sb=$('set-buy');
    if(sb){sb.addEventListener('click',e=>{if(e.target.id==='buy-export')exportAll()});
      sb.addEventListener('change',e=>{if(e.target.id==='buy-import'&&e.target.files[0]){importFile(e.target.files[0]);e.target.value=''}})}
    window.addEventListener('storage',e=>{if(e.key===B.KEY){load();renderList();renderSet()}});
    renderList();renderSet();
    setTimeout(buySync,2500);
  }
  window.PiyoBuyUI={mount,gistSync,render:()=>{needImages();renderList();renderSet()},open:()=>openForm(null),get count(){return recs.length}};
})();
