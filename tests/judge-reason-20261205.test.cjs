// 関係ない記事の件（2026-12-05）：削除済みに隠した理由を段ごとに出す。一覧に出すかは jg.ok だけで決める（古い画面・ウィジェットと同じ）
const test=require('node:test'),assert=require('node:assert');
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','docs','index.html'),'utf8');
test('hideInfo は jg.ok===false の記事を、段と掲載元の印つきで隠す',()=>{
  assert.match(html,/if\(j&&j\.ok===false&&n\.cat!=='official'\)return \{by:'ai',why:String\(j\.why\|\|''\),k:String\(j\.k\|\|''\),src:j\.by==='source',sim:j\.by==='rule'\}/);
});
test('削除済みの札：掲載元の決まり・主な話題でない・決めきれない・関係なし',()=>{
  for(const s of ['掲載元の決まりで隠した','ぴよりんが主な話題でない','AIが決めきれず隠した','AIが関係なしと判定'])assert.ok(html.includes(s),s);
});
test('ウィジェットの出し分けは jg.ok を見る（段を足しても変えなくてよい）',()=>{
  const id=fs.readFileSync(path.join(__dirname,'..','docs','news-identity.js'),'utf8');
  assert.match(id,/typeof j\.ok === 'boolean'/);
});
