// リーダーを強くする部品（2026-12-02）。画面を持たない計算だけ（ブラウザと Node の試験の両方で使う）。
// - points：新聞社などの記事の「記事の要点」（scripts/build_points.py が定額の Claude で作る。本文そのものは載せない）
// - related：同じ話題の公式・プレスリリースの記事（題の言葉が近く、日付が近い物）。リーダーで本文まで読める
(function (root) {
  const KW = /ぴよりん|ピヨリン|piyorin/gi;
  const OFFICIAL = /piyorin\.com|prtimes\.jp/;
  function grams(t) {
    const s = String(t || '').normalize('NFKC').toLowerCase().replace(KW, '')
      .replace(/[\s、。・！？!?「」『』【】（）()［］\[\]〈〉《》“”"'：:／/｜|〜~ー\-–—＆&,.，．…]/g, '');
    const g = new Set();
    for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2));
    return g;
  }
  function dice(a, b) {
    if (a.size < 3 || b.size < 3) return 0;
    let n = 0; for (const x of a) if (b.has(x)) n++;
    return 2 * n / (a.size + b.size);
  }
  const dayNum = d => { const t = Date.parse(String(d || '') + 'T00:00:00Z'); return Number.isFinite(t) ? t / 864e5 : NaN; };
  const isOfficial = n => !!n && (n.cat === 'official' || n.cat === 'press');
  // item に近い公式・プレスリリースの記事（最大 max 件。似ている順）
  function related(item, news, opt) {
    const o = Object.assign({ min: 0.3, days: 30, max: 3, gap: 0.1 }, opt || {}); // gap: 1 件目よりこれ以上低い物は出さない
    if (!item || !Array.isArray(news)) return [];
    const own = new Set([item.id, ...(item.merged_ids || [])]);
    const urls = new Set([item.url, ...((item.related || []).map(r => r && r.url))]);
    const g = grams(item.title), d0 = dayNum(item.date);
    const out = [];
    for (const n of news) {
      if (!isOfficial(n) || own.has(n.id) || urls.has(n.url) || !n.url || !OFFICIAL.test(n.url)) continue;
      const d = dayNum(n.date);
      if (Number.isFinite(d0) && Number.isFinite(d) && Math.abs(d - d0) > o.days) continue;
      const s = dice(g, grams(n.title));
      if (s >= o.min) out.push({ n, s });
    }
    out.sort((a, b) => b.s - a.s || String(b.n.date).localeCompare(String(a.n.date)));
    const seen = new Set(), res = [];
    for (const x of out) { if (x.s < out[0].s - o.gap) break; const k = x.n.url; if (seen.has(k)) continue; seen.add(k); res.push(x.n); if (res.length >= o.max) break; }
    return res;
  }
  // 記事の要点（文字の配列）。形の崩れた物は外す
  function points(art) {
    const p = art && Array.isArray(art.points) ? art.points : [];
    return p.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()).slice(0, 6);
  }
  const api = { grams, dice, related, points, isOfficial };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PiyoReader = api;
})(typeof window !== 'undefined' ? window : globalThis);
