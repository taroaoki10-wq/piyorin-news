"""リーダーの「記事の要点」（scripts/build_points.py）の試験（2026-12-02）。"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_points  # noqa: E402
import build_reader  # noqa: E402

BODY = "<html><head><title>x</title></head><body><article><p>" + "サンタぴよりんは12月1日から580円で販売。" * 12 + "</p></article></body></html>"


class PointsTest(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = Path(self.td.name)
        self.reader = d / "reader"
        self.reader.mkdir()
        self.news_file = d / "news.json"
        self.patches = [mock.patch.object(build_points, "READER_DIR", self.reader),
                        mock.patch.object(build_points, "NEWS_FILE", self.news_file)]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.td.cleanup()

    def put(self, url, **kw):
        art = {"title": "t", "url": url, "mode": "summary", "blocks": [{"t": "p", "x": "説明"}], **kw}
        (self.reader / (build_reader.reader_id(url) + ".json")).write_text(json.dumps(art, ensure_ascii=False), encoding="utf-8")

    def get(self, url):
        return json.loads((self.reader / (build_reader.reader_id(url) + ".json")).read_text(encoding="utf-8"))

    def test_candidates_skip_unrelated_and_done(self):
        news = [
            {"id": "a", "cat": "media", "title": "サンタぴよりん登場", "url": "https://e/a"},
            {"id": "b", "cat": "media", "title": "カブス、佐藤輝明外野手と6年契約発表", "url": "https://e/b"},  # 判定待ち
            {"id": "c", "cat": "media", "title": "野党の記事", "url": "https://e/c", "jg": {"ok": False}},
            {"id": "d", "cat": "media", "title": "4周年のショッパー", "url": "https://e/d", "jg": {"ok": True}},
            {"id": "e", "cat": "media", "title": "ぴよりん済み", "url": "https://e/e"},
            {"id": "f", "cat": "official", "title": "ぴよりん公式", "url": "https://piyorin.com/news/p1/"},
        ]
        for n in news:
            self.put(n["url"], **({"pv": 1} if n["id"] == "e" else {}))
        got = [u for u, _, _ in build_points.candidates(news)]
        self.assertEqual(got, ["https://e/a", "https://e/d"])

    def test_points_saved_and_grounded(self):
        news = [{"id": "a", "cat": "media", "title": "サンタぴよりん登場", "url": "https://e/a"}]
        self.news_file.write_text(json.dumps(news, ensure_ascii=False), encoding="utf-8")
        self.put("https://e/a")
        answer = {"content": [{"type": "tool_use", "name": "save_points", "input": {"points": [
            "サンタぴよりんは12月1日から販売。", "・値段は580円。", "ゴジラとのコラボもある。"]}}], "usage": {}}
        with mock.patch.object(build_points.claude_call, "api_key", return_value="cli"), \
                mock.patch.object(build_points.claude_call, "send", return_value=answer), \
                mock.patch.object(build_points, "fetch", return_value=BODY):
            build_points.main()
        art = self.get("https://e/a")
        self.assertEqual(art["points"], ["サンタぴよりんは12月1日から販売。", "値段は580円。"])  # 記事に無い「ゴジラ」の文は外す
        self.assertEqual(art["pv"], build_points.POINTS_VERSION)
        self.assertEqual(art["blocks"], [{"t": "p", "x": "説明"}])  # 本文は保存しない

    def test_short_body_counts_tries(self):
        news = [{"id": "a", "cat": "media", "title": "ぴよりん", "url": "https://e/a"}]
        self.news_file.write_text(json.dumps(news, ensure_ascii=False), encoding="utf-8")
        self.put("https://e/a")
        with mock.patch.object(build_points.claude_call, "api_key", return_value="cli"), \
                mock.patch.object(build_points.claude_call, "send", side_effect=AssertionError("呼ばない")), \
                mock.patch.object(build_points, "fetch", return_value="<p>有料会員限定</p>"):
            for _ in range(4):
                build_points.main()
        self.assertEqual(self.get("https://e/a")["pt_tries"], build_points.MAX_TRIES)

    def test_no_claude_does_nothing(self):
        with mock.patch.object(build_points.claude_call, "api_key", return_value=""), \
                mock.patch.object(build_points, "fetch", side_effect=AssertionError("読まない")):
            self.assertEqual(build_points.main(), 0)


class ReaderLimitsTest(unittest.TestCase):
    def test_long_paragraph_not_cut_at_600(self):
        art = build_reader.parse("https://prtimes.jp/x", "<article><p>" + "あ" * 1500 + "</p></article>")
        self.assertEqual(len(art["blocks"][0]["x"]), 1500)

    def test_numbers_must_be_in_source(self):
        src = "サンタぴよりんは１２月１日から1,580円で、1人2個まで。"
        got = build_points.clean_points(["12月1日から1580円で販売", "1人3個まで買える", "値段は1,580円"], src)
        self.assertEqual(got, ["12月1日から1580円で販売", "値段は1,580円"])

    def test_long_point_dropped_not_cut(self):
        ok = "あ" * 90 + "、" + "い" * 10
        too_long = "あ" * 60 + "、" + "う" * 60
        got = build_points.clean_points([ok, too_long], "ぴよりん")
        self.assertEqual(got, [ok])


if __name__ == "__main__":
    unittest.main()
