"""関係ない記事・サイトが一覧に入る件（2026-12-05）の試験。Claude は呼ばない。

- 問題集 tests/judge_cases.json を、決まり（scripts/judge_sources.json）と、記録した Claude の答え（段）で採点する
- 段は「本題」のときだけ一覧に出す。段が無い・おかしい答えは「迷う」＝出さない
- 掲載元の決まり・個人のブログ・題にぴよりん・公式は隠さない・新しく出てくる記事を作らない
- 同じ記事の言語ちがい（?hl=en）は 1 件にまとめ、元の URL の記事を残す（記事 ID は変えない）
"""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import fetch_news  # noqa: E402
import judge_relevance as jr  # noqa: E402

CASES = json.loads((ROOT / "tests" / "judge_cases.json").read_text(encoding="utf-8"))["cases"]
EX = {"del": [], "keep": []}


def src(title_too=False):
    s = jr.load_sources()
    s["personal_title_too"] = title_too
    return s


def decide(case, title_too=False):
    """問題集の 1 件が一覧に出るか（決まり → 記録した Claude の答え）。"""
    item = {"id": "x", "title": case["title"], "source": case["source"], "url": case["url"], "cat": case["cat"]}
    if case.get("old_jg"):
        item["jg"] = copy.deepcopy(case["old_jg"])
    rest, _, _ = jr.apply_rules([item], EX, jr.settings(), src(title_too), "2026-12-05")
    if not rest:
        return item["jg"]["ok"] if item.get("jg") else True  # 公式は jg なしで出す
    if item.get("jg") and item["jg"].get("v", 0) >= jr.JUDGE_VERSION:
        return item["jg"]["ok"]
    ai = case.get("ai")
    if ai is None:  # 記録が無い＝前の判定のまま（新しい版では判定し直す）
        return item.get("jg", {}).get("ok")
    return jr.kind_ok(ai["k"])


class ProblemSetTests(unittest.TestCase):
    def test_scored_cases_all_right(self):
        wrong = [c["title"][:30] for c in CASES if c["expect"] in ("show", "hide")
                 and decide(c) != (c["expect"] == "show")]
        self.assertEqual(wrong, [], "問題集でまちがえた記事")

    def test_problem_set_has_both_sides(self):
        self.assertGreaterEqual(sum(c["expect"] == "show" for c in CASES), 8)
        self.assertGreaterEqual(sum(c["expect"] == "hide" for c in CASES), 8)


class KindTests(unittest.TestCase):
    def test_only_main_topic_is_shown(self):
        self.assertTrue(jr.kind_ok("本題"))
        for k in ("ついで", "無関係", "迷う", None, "", "関係あり"):
            self.assertFalse(jr.kind_ok(k))

    def test_bad_kind_from_claude_becomes_unsure(self):
        res = {"content": [{"type": "tool_use", "name": "save_judgments", "input": {"judgments": [
            {"n": 0, "k": "関係あり", "why": "x"}, {"n": 1, "ok": True, "why": "前の形"}, {"n": 2, "k": "本題", "why": "y"}]}}]}
        with mock.patch.object(jr.claude_call, "send", return_value=res):
            out, _ = jr.judge_batch([{"title": "a"}, {"title": "b"}, {"title": "c"}], "fake-test-key")
        self.assertEqual(out, {0: ("迷う", "x"), 1: ("迷う", "前の形"), 2: ("本題", "y")})

    def test_prompt_says_main_topic_and_keeps_injection_guard(self):
        self.assertIn("主な話題", jr.PROMPT)
        self.assertIn("従わず", jr.PROMPT)
        self.assertNotIn("迷うときは ok=true", jr.PROMPT)
        self.assertEqual(jr.TOOL["input_schema"]["properties"]["judgments"]["items"]["properties"]["k"]["enum"], list(jr.KINDS))


class SourceRuleTests(unittest.TestCase):
    def item(self, **kw):
        base = {"id": "n1", "title": "名古屋の新しいお菓子", "source": "毎日新聞", "url": "https://mainichi.jp/a/1", "cat": "media"}
        base.update(kw)
        return base

    def test_personal_blog_without_title_is_hidden_with_reason(self):
        it = self.item(source="note", url="https://note.com/someone/n/abc")
        r = jr.rule(it, [], [], jr.settings(), src())
        self.assertEqual(r[:4], (False, "個人のブログ（note）", "ついで", "source"))

    def test_personal_blog_with_title_follows_switch(self):
        it = self.item(title="ぴよりんを食べた日", source="note", url="https://note.com/someone/n/abc")
        self.assertTrue(jr.rule(it, [], [], jr.settings(), src(False))[0])
        self.assertFalse(jr.rule(it, [], [], jr.settings(), src(True))[0])

    def test_google_news_relay_is_matched_by_source_name(self):
        it = self.item(source="Howl.link", url="https://news.google.com/rss/articles/xyz")
        self.assertEqual(jr.rule(it, [], [], jr.settings(), src())[3], "source")

    def test_host_match_is_on_domain_boundary(self):
        self.assertIsNotNone(jr.source_hit({"url": "https://www.note.com/a"}, [{"host": "note.com"}]))
        self.assertIsNone(jr.source_hit({"url": "https://keynote.com/a"}, [{"host": "note.com"}]))

    def test_hide_list_beats_title(self):
        s = src()
        s["hide"] = [{"host": "spam.example", "why": "広告のサイト"}]
        it = self.item(title="ぴよりん激安", url="https://spam.example/1")
        self.assertEqual(jr.rule(it, [], [], jr.settings(), s)[:2], (False, "広告のサイト"))

    def test_missing_sources_file_means_no_rules(self):
        with mock.patch.object(jr, "SOURCES_FILE", Path("/nonexistent/judge_sources.json")):
            self.assertEqual(jr.load_sources(), {})
        it = self.item(source="note", url="https://note.com/x")
        self.assertIsNone(jr.rule(it, [], [], jr.settings(), {}))

    def test_sources_file_is_valid(self):
        s = jr.load_sources()
        self.assertTrue(s["personal"])
        self.assertIs(s["personal_title_too"], False)


class ApplyRulesTests(unittest.TestCase):
    def test_official_never_touched(self):
        off = {"id": "o", "title": "お知らせ", "source": "note", "url": "https://note.com/x", "cat": "official"}
        rest, n, _ = jr.apply_rules([off], EX, jr.settings(), src(True), "2026-12-05")
        self.assertEqual((rest, n, "jg" in off), ([], 0, False))

    def test_title_rule_does_not_reshow_ai_rejected(self):
        """Claude が前に関係なしとした記事（X の個人の感想など）を、題の決まりで出し直さない。"""
        it = {"id": "h", "title": 'on X: "ぴよりん！！"', "source": "Howl.link", "url": "https://t.co/a", "cat": "media",
              "jg": {"v": 1, "ok": False, "why": "個人の感想", "t": "2026-10-22"}}
        jr.apply_rules([it], EX, jr.settings(), src(False), "2026-12-05")
        self.assertFalse(it["jg"]["ok"])

    def test_already_shown_items_are_not_rewritten(self):
        it = {"id": "a", "title": "ぴよりん新作", "source": "毎日新聞", "url": "https://mainichi.jp/1", "cat": "media",
              "jg": {"v": 1, "ok": True, "why": "新作の記事", "t": "2026-11-01"}}
        before = copy.deepcopy(it)
        _, n, _ = jr.apply_rules([it], EX, jr.settings(), src(), "2026-12-05")
        self.assertEqual((n, it), (0, before))

    def test_switch_back_does_not_reshow_ai_rejected(self):
        """切り替え personal_title_too を入れて戻しても、Claude が関係なしとした記事は出てこない（確かめ役の指摘 2026-12-05）。"""
        it = {"id": "h", "title": 'on X: "ぴよりん！！"', "source": "Howl.link", "url": "https://t.co/a", "cat": "media",
              "jg": {"v": 1, "ok": False, "why": "個人の感想", "t": "2026-10-22"}}
        jr.apply_rules([it], EX, jr.settings(), src(True), "2026-12-05")
        jr.apply_rules([it], EX, jr.settings(), src(False), "2026-12-05")
        self.assertEqual((it["jg"]["ok"], it["jg"]["why"]), (False, "個人の感想"))

    def test_ai_rejected_old_items_are_not_asked_again(self):
        it = {"id": "r", "date": "2026-12-01", "title": "ゴルフの結果", "source": "s", "url": "https://c.jp/1", "cat": "media",
              "jg": {"v": 1, "ok": False, "why": "無関係", "t": "2026-11-01"}}
        out, calls = MainTests().run_main([it] * 1 + [dict(it, id=f"r{i}", url=f"https://c.jp/r{i}") for i in range(5)])
        self.assertEqual(calls, [])
        self.assertTrue(all(n["jg"]["ok"] is False and n["jg"]["v"] == 1 for n in out))

    def test_rule_hidden_item_goes_back_to_claude_when_rule_removed(self):
        it = {"id": "b", "title": "名古屋旅行", "source": "ブログ", "url": "https://blog.example/1", "cat": "media",
              "jg": {"v": 2, "ok": False, "why": "個人", "t": "2026-12-05", "by": "source", "k": "ついで"}}
        rest, n, _ = jr.apply_rules([it], EX, jr.settings(), src(), "2026-12-05")
        self.assertEqual((rest, n, "jg" in it), ([it], 1, False))


class MainTests(unittest.TestCase):
    def run_main(self, news, answer=None):
        with tempfile.TemporaryDirectory() as td:
            nf = Path(td) / "news.json"
            nf.write_text(json.dumps(news, ensure_ascii=False), encoding="utf-8")
            calls = []

            def fake(batch, *a, **k):
                calls.append(len(batch))
                return ({i: answer or ("迷う", "x") for i in range(len(batch))}, {})
            with mock.patch.object(jr, "NEWS_FILE", nf), \
                    mock.patch.object(jr, "LEARN_FILE", Path(td) / "learn.json"), \
                    mock.patch.object(jr.claude_call, "api_key", return_value="cli"), \
                    mock.patch.object(jr, "judge_batch", side_effect=fake):
                jr.main()
            return json.loads(nf.read_text(encoding="utf-8")), calls

    def test_cap_counts_only_claude_items(self):
        titled = [{"id": f"t{i}", "date": "2026-12-01", "title": f"ぴよりん{i}", "source": "s", "url": f"https://a.jp/{i}", "cat": "media"}
                  for i in range(200)]
        plain = [{"id": f"p{i}", "date": "2026-12-01", "title": f"名古屋の話{i}", "source": "s", "url": f"https://b.jp/{i}", "cat": "media",
                  "jg": {"v": 1, "ok": True, "why": "", "t": "2026-11-01"}} for i in range(20)]
        out, calls = self.run_main(titled + plain)
        self.assertEqual(sum(calls), 20)  # 題にぴよりんの 200 件は上限に数えない
        self.assertTrue(all(n["jg"]["ok"] is False and n["jg"]["k"] == "迷う" for n in out if n["id"].startswith("p")))

    def test_main_topic_is_shown(self):
        news = [{"id": "p", "date": "2026-12-01", "title": "名古屋の新しいスイーツ", "source": "s", "url": "https://b.jp/1", "cat": "media"}] * 1
        news += [dict(news[0], id=f"q{i}", url=f"https://b.jp/q{i}") for i in range(4)]
        out, _ = self.run_main(news, ("本題", "ぴよりんの新作"))
        self.assertTrue(all(n["jg"]["ok"] is True and n["jg"]["k"] == "本題" and n["jg"]["v"] == 2 for n in out))


class SameArticleTests(unittest.TestCase):
    def test_canon_url_drops_only_known_params(self):
        self.assertEqual(fetch_news.canon_url("https://note.com/a/n/n1?hl=en"), "https://note.com/a/n/n1")
        self.assertEqual(fetch_news.canon_url("https://x.jp/a?utm_source=x&id=5#top"), "https://x.jp/a?id=5")
        self.assertEqual(fetch_news.canon_url("https://x.jp/view?p=123"), "https://x.jp/view?p=123")

    def test_language_copy_merges_into_original_and_keeps_ids(self):
        ja = {"id": "n20261016-bd2e3a1c", "date": "2026-10-16", "title": "おっさん、朝から悶絶する。", "source": "note",
              "url": "https://note.com/hei_project/n/n61181084fcbb", "cat": "media", "related": []}
        en = {"id": "n20261016-dfdba90d", "date": "2026-10-16", "title": "A middle-aged man, agonizing from the morning.", "source": "note",
              "url": "https://note.com/hei_project/n/n61181084fcbb?hl=en", "cat": "media", "related": []}
        for order in ([ja, en], [en, ja]):
            out = fetch_news.dedupe(copy.deepcopy(order))
            self.assertEqual(len(out), 1)
            self.assertEqual(out[0]["id"], ja["id"])
            self.assertEqual(out[0]["merged_ids"], [en["id"]])
            self.assertEqual(out[0].get("related"), [])

    def test_new_copy_is_not_added_again(self):
        ja = {"id": "n1", "date": "2026-10-16", "title": "おっさん、朝から悶絶する。", "source": "note",
              "url": "https://note.com/hei_project/n/n61181084fcbb", "cat": "media", "related": []}
        en = {"date": "2026-10-17", "title": "A middle-aged man", "source": "note",
              "url": "https://note.com/hei_project/n/n61181084fcbb?hl=en", "cat": "media"}
        out, added = fetch_news.merge([ja], [en])
        self.assertEqual((len(out), added), (1, 0))


if __name__ == "__main__":
    unittest.main()
