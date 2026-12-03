"""ぴよりんニュースモデル（2026-12-03）：まとめの口調の段落と piyo_tone の文末の表は scripts/piyo_model.json（Claude Pet の元の写し）から読む。"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_piyo as piyo  # noqa: E402

MODEL = json.loads((ROOT / 'scripts' / 'piyo_model.json').read_text(encoding='utf-8'))
CASES = json.loads((ROOT / 'tests' / 'piyo-model-cases.json').read_text(encoding='utf-8'))


class PiyoModelTests(unittest.TestCase):
    def test_all_cases_match_the_page(self):
        # JS（docs/piyo-model.js の piyoTone）で出した答えの表を、Python の piyo_tone にも全部通す
        self.assertGreaterEqual(len(CASES['cases']), 50)
        self.assertEqual(CASES['v'], MODEL['v'])
        for case in CASES['cases']:
            with self.subTest(text=case['in']):
                self.assertEqual(piyo.piyo_tone(case['in']), case['out'])

    def test_prompt_and_ends_come_from_the_model(self):
        lines = piyo.GREETING_PROMPT.split('\n')
        self.assertEqual(lines.count(MODEL['toneRule']), 1)
        self.assertEqual(sum(1 for line in lines if line.startswith('- です・ます')), 1)
        # 口調の段落は「いちばん大事な部分…」の次で、空行のあとに質問の候補
        i = lines.index(MODEL['toneRule'])
        self.assertTrue(lines[i - 1].startswith('- いちばん大事な部分'))
        self.assertEqual(lines[i + 1:i + 3], ['', '質問の候補（suggest）：'])
        self.assertEqual(piyo.PIYO_MODEL['ends'], [tuple(e) for e in MODEL['ends']])
        self.assertEqual(piyo.PIYO_MODEL['toneRule'], MODEL['toneRule'])

    def test_broken_model_fails_loudly(self):
        good = MODEL
        bad = {
            'missing': None,
            'not json': '{',
            'no toneRule': json.dumps({**good, 'toneRule': None}),
            'toneRule two lines': json.dumps({**good, 'toneRule': good['toneRule'] + '\n- もう1行'}),
            'no ends': json.dumps({**good, 'ends': []}),
            'bad ends': json.dumps({**good, 'ends': [['です']]}),
            'empty from': json.dumps({**good, 'ends': [['', 'だ']]}),
            'not object': '[]',
        }
        with tempfile.TemporaryDirectory() as d:
            for name, text in bad.items():
                path = Path(d) / (name.replace(' ', '_') + '.json')
                if text is not None:
                    path.write_text(text, encoding='utf-8')
                with self.subTest(name=name), self.assertRaises(RuntimeError):
                    piyo.load_piyo_model(path)
            ok = Path(d) / 'ok.json'
            ok.write_text(json.dumps(good, ensure_ascii=False), encoding='utf-8')
            self.assertEqual(piyo.load_piyo_model(ok)['toneRule'], good['toneRule'])


# 学び（lessons）を足す前の GREETING_PROMPT・MEMO_PROMPT の指紋（2026-12-03。写しに lessons が無いときは 1 字も変えない）
GREETING_SHA = 'ec62cb9c12cd067a326fcadfda2ce207b570f27dbf13303065642bf4fe00ed0e'
MEMO_SHA = '87029d8ad687880d82d1c3f85259f1e4ee6e79f08aca7ee2261a24794ecf608e'
LESSONS_NOTE = '（ぴよへの指摘から学んだこと。答え方の注意。上の決まりが先）'


def sha(text):
    import hashlib
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def load_with(model):
    """写し（piyo_model.json）を model にした build_piyo を、別の場所で読み込んで返す。"""
    import importlib.util
    import shutil
    d = tempfile.mkdtemp()
    shutil.copy(ROOT / 'scripts' / 'build_piyo.py', Path(d) / 'build_piyo.py')
    (Path(d) / 'piyo_model.json').write_text(json.dumps(model, ensure_ascii=False), encoding='utf-8')
    name = 'build_piyo_lessons_' + str(abs(hash(json.dumps(model, ensure_ascii=False))))
    spec = importlib.util.spec_from_file_location(name, Path(d) / 'build_piyo.py')
    mod = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(mod)
    finally:
        shutil.rmtree(d, ignore_errors=True)
    return mod


class PiyoLessonsTests(unittest.TestCase):
    def test_without_lessons_prompt_is_unchanged(self):
        # lessons が無い・空・空白だけ・文字でない物だけ：まとめの指示は前と 1 字も違わない
        # 本物の写しは、あとで lessons が入っても「基準 + 塊」になっていることだけを見る
        base = {k: v for k, v in MODEL.items() if k not in ('lessons', 'lessonsNote')}
        self.assertEqual(piyo.GREETING_PROMPT, load_with(base).GREETING_PROMPT + piyo.lessons_block(piyo.PIYO_MODEL))
        self.assertEqual(sha(piyo.MEMO_PROMPT), MEMO_SHA)
        for name, extra in {'無い': {}, '空': {'lessons': []}, '空白だけ': {'lessons': [' ', '', 3, None]},
                            '配列でない': {'lessons': '日付を見る'}, 'note だけ': {'lessonsNote': '（注意）'}}.items():
            with self.subTest(name=name):
                mod = load_with({**base, **extra})
                self.assertEqual(sha(mod.GREETING_PROMPT), GREETING_SHA)
                self.assertEqual(sha(mod.MEMO_PROMPT), MEMO_SHA)

    def test_lessons_block_goes_last(self):
        base = {k: v for k, v in MODEL.items() if k not in ('lessons', 'lessonsNote')}
        lessons = ['  日付を <today> と比べる ', '', ' ', 3, None, '終わった販売は終わったと言う']
        items = '・日付を <today> と比べる\n・終わった販売は終わったと言う'
        before = load_with(base).GREETING_PROMPT  # lessons なしの基準（指紋は上の試験で確かめる）
        self.assertEqual(sha(before), GREETING_SHA)
        # lessonsNote があれば Pet の lessonsBlock と同じ形
        mod = load_with({**base, 'lessons': lessons, 'lessonsNote': LESSONS_NOTE})
        self.assertEqual(mod.GREETING_PROMPT, before + '\n\n<lessons>' + LESSONS_NOTE + '\n' + items + '\n</lessons>')
        self.assertEqual(sha(mod.MEMO_PROMPT), MEMO_SHA)
        # lessonsNote が無ければ、前置きを足さない
        mod = load_with({**base, 'lessons': lessons})
        self.assertEqual(mod.GREETING_PROMPT, before + '\n\n<lessons>\n' + items + '\n</lessons>')
        self.assertEqual(sha(mod.MEMO_PROMPT), MEMO_SHA)


if __name__ == '__main__':
    unittest.main()
