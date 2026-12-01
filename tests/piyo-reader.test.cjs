// リーダーの強化（2026-12-02）：記事の要点・同じ話題の公式の発表
const {test} = require('node:test');
const assert = require('node:assert/strict');
const R = require('../docs/piyo-reader.js');

const news = [
  {id:'m1', cat:'media', date:'2026-11-30', title:'クリスマス限定！「サンタぴよりん／トナカイぴよりん」が12月1日から登場', url:'https://example.com/m1'},
  {id:'o1', cat:'official', date:'2026-11-26', title:'サンタぴよりんとトナカイぴよりんがやってくる！12月14日からは雪だるまぴよりんも登場！', url:'https://piyorin.com/news/p5728/'},
  {id:'o2', cat:'official', date:'2026-11-27', title:'「ぴよりん village」にクリスマスメニューが登場！限定プレートや華やかなパフェを販売', url:'https://piyorin.com/news/p5731/'},
  {id:'o3', cat:'official', date:'2026-07-01', title:'サンタぴよりんとトナカイぴよりんがやってくる', url:'https://piyorin.com/news/p1/'}, // 日付が遠い
  {id:'x1', cat:'official', date:'2026-11-26', title:'サンタぴよりんとトナカイぴよりんが登場', url:'https://x.com/piyorin_nagoya/status/1'}, // 本文の無い X は出さない
];

test('同じ話題の公式の発表を、題の近さと日付で選ぶ', () => {
  assert.deepEqual(R.related(news[0], news).map(n => n.id), ['o1']);
});
test('同じまとまりの記事・日付の遠い記事・本文の無い公式は出さない', () => {
  const m = {...news[0], related:[{url:'https://piyorin.com/news/p5728/'}]};
  assert.deepEqual(R.related(m, news), []);
});
test('1 件目よりかなり低い 2 件目は出さない', () => {
  const m = {id:'m2', cat:'media', date:'2026-11-26', title:'ツリーを割ると「ぴよりん」がひょっこり！ クリスマス限定クッキーアソート', url:'https://e/2'};
  const list = [m, {id:'p1', cat:'press', date:'2026-11-25', title:'クリスマスツリーを割ると、ぴよりんがひょっこり。シェ・シバタが手掛けるクッキー缶', url:'https://prtimes.jp/main/html/rd/p/1.html'}, news[2]];
  assert.deepEqual(R.related(m, list).map(n => n.id), ['p1']);
});
test('要点は文字だけを最大 6 個', () => {
  assert.deepEqual(R.points({points:['a', ' b ', '', 3, null, 'c', 'd', 'e', 'f', 'g']}), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(R.points({}), []);
  assert.deepEqual(R.points(null), []);
});
test('画面がリーダーの部品を読み込み、要点と公式の発表を出す', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../docs/index.html'), 'utf8');
  assert.match(html, /<script src="piyo-reader\.js\?v=\d+"><\/script>/);
  assert.match(html, /function readerPoints\(art\)/);
  assert.match(html, /h\+=readerOfficial\(src\)/);
});
