"""リーダーで公式 X の投稿の写真も見られるようにした（2026-12-03）。"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_reader  # noqa: E402
from news_store import page_html  # noqa: E402

URL = "https://x.com/piyorin_nagoya/status/2128413958407098786"


def post(media):
    return json.dumps({"text": "【ぴよりんvillage限定発売！】\n12/8（火）から ぬいぐるみを発売✨ https://t.co/abc",
                       "created_at": "2026-12-03T03:00:00.000Z", "mediaDetails": media})


class XImagesTests(unittest.TestCase):
    def test_photos_become_image_blocks_after_the_text(self):
        art = build_reader.parse(URL, page_html(URL, post([
            {"type": "photo", "media_url_https": "https://pbs.twimg.com/media/A.jpg"},
            {"type": "photo", "media_url_https": "https://pbs.twimg.com/media/B.jpg"}])))
        imgs = [b["x"] for b in art["blocks"] if b["t"] == "img"]
        self.assertEqual(imgs, ["https://pbs.twimg.com/media/A.jpg", "https://pbs.twimg.com/media/B.jpg"])
        self.assertEqual(art["blocks"][0]["t"], "p")  # 文が先、写真は後ろ

    def test_video_uses_its_cover_picture(self):
        art = build_reader.parse(URL, page_html(URL, post([
            {"type": "video", "media_url_https": "https://pbs.twimg.com/amplify_video_thumb/1/img/C.jpg"}])))
        self.assertIn({"t": "img", "x": "https://pbs.twimg.com/amplify_video_thumb/1/img/C.jpg"}, art["blocks"])

    def test_summary_mode_also_gets_the_photo(self):
        art = build_reader.summary(URL, page_html(URL, post([
            {"type": "photo", "media_url_https": "https://pbs.twimg.com/media/A.jpg"}])))
        self.assertEqual(art["blocks"][0], {"t": "img", "x": "https://pbs.twimg.com/media/A.jpg"})

    def test_no_media_no_image(self):
        art = build_reader.parse(URL, page_html(URL, post([])))
        self.assertFalse([b for b in art["blocks"] if b["t"] == "img"])

    def test_old_x_files_are_read_again(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            old = build_reader.READER_DIR
            build_reader.READER_DIR = Path(d)
            try:
                f = Path(d) / (build_reader.reader_id(URL) + ".json")
                f.write_text(json.dumps({"mode": "summary", "blocks": [{"t": "p", "x": "a"}]}), encoding="utf-8")
                self.assertFalse(build_reader.has_article(URL))
                f.write_text(json.dumps({"mode": "full", "rv": build_reader.READER_VERSION,
                                         "blocks": [{"t": "p", "x": "a"}]}), encoding="utf-8")
                self.assertTrue(build_reader.has_article(URL))
            finally:
                build_reader.READER_DIR = old


if __name__ == "__main__":
    unittest.main()
