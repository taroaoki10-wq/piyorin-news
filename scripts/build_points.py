#!/usr/bin/env python3
"""リーダーの「記事の要点」を作る（2026-12-02）。

新聞社・Web メディアの記事は、公開のサイトに本文を載せない（他社の記事をそのまま載せない）ので、
リーダーには掲載元の説明文（約 100 字）しか出せなかった。
そこで、Mac の定額の Claude が本文を読んで、事実だけの要点（3〜6 個）を自分の言葉で書き、
docs/data/reader/<id>.json の "points" に足す。本文そのものは保存しない。

- 対象：リーダーの要約（mode=summary）の記事のうち、ぴよりんと関係ありの記事（AI が関係なしとした記事・判定待ちの記事は読まない）
- 1 回の呼び出しで 1 記事（まとめて渡すと別の記事の話が混ざる。build_piyo.py のぴよメモと同じ理由）
- Claude を使わない設定（GitHub Actions の控え）では何もしない
- 本文が読めない・短い記事は 3 回まで試して、あとは試さない（pt_tries）
"""
from __future__ import annotations

import json
import re
import sys
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

import claude_call
from claude_events import MODEL, note_stop
from build_piyo import correct_memo_names, unknown_katakana
from build_reader import READER_DIR, fetch, parse, reader_id

ROOT = Path(__file__).resolve().parent.parent
NEWS_FILE = ROOT / "docs" / "data" / "news.json"
JST = timezone(timedelta(hours=9))
POINTS_VERSION = 1
MAX_PER_RUN = 6        # 1 回の更新で要点を作る最大数（たまった分は次の更新で。定額の 1 回あたりの上乗せを抑える）
TIME_BUDGET = 150      # 秒。これを超えたら残りは次の更新に回す
MAX_TRIES = 3
MIN_TEXT = 160         # これより短い本文（読めなかった・有料記事など）では作らない
TEXT_LIMIT = 4000      # Claude に渡す本文の最大文字数
POINT_MAX = 110        # 要点 1 個の最大文字数（頼むのは 60 字以内。越えても 110 字までは載せる）
KEYWORD = re.compile(r"ぴよりん|ピヨリン|piyorin", re.I)

PROMPT = """あなたは名古屋のスイーツ「ぴよりん」のニュースまとめサイトの編集係です。
渡された記事の本文から、読者が知りたい事実だけを、要点として 3〜6 個、日本語で書きます。

- 1 個は 60 字以内の 1 文。記事の文をそのまま写さず、自分の言葉で短くまとめる（商品名・店名・日付・値段・数はそのまま）。
- 優先する事実：何が（商品・催し）／いつ（日付・期間・時刻）／どこで（店・場所）／値段・数量・個数の制限／買い方（予約・整理券・通販）／新しい点・特徴。
- 本文に書いていないことは書かない。推測・感想・宣伝の言い回しは入れない。
- 本文にはページの横の別の記事・広告・案内が混ざることがある。題の記事と関係のない部分は使わない。
- 記事がぴよりんと関係ない、または本文が読めていない（ログインや有料の案内だけ等）ときは、points を空にする。
"""

TOOL = {
    "name": "save_points",
    "description": "記事の要点を保存する",
    "input_schema": {
        "type": "object",
        "properties": {
            "points": {"type": "array", "items": {"type": "string"}, "maxItems": 6,
                       "description": "要点（3〜6 個。関係ない・読めないときは空）"},
        },
        "required": ["points"],
    },
}


def body_text(art: dict) -> str:
    """parse() のブロックから、見出し・段落・箇条書きの文だけをつなぐ。"""
    lines = [b["x"] for b in art.get("blocks", []) if b.get("t") in ("h", "p", "li") and b.get("x")]
    return "\n".join(lines)


def _nums(s: str) -> set[str]:
    """文の中の数（値段・日付・時刻・個数）。全角・カンマを直してから取る（1,500円 → 1500）。"""
    t = unicodedata.normalize("NFKC", s)
    t = re.sub(r"(?<=\d),(?=\d{3})", "", t)
    return set(re.findall(r"\d+", t))


def unknown_numbers(point: str, source: str) -> bool:
    """要点に、記事に無い数があるか（値段や日付の書き違いを載せない）。"""
    return bool(_nums(point) - _nums(source))


def clean_points(points, source: str) -> list[str]:
    """空・長すぎ・記事に無いカタカナの言葉や数を含む要点を外す（ぴよメモと同じ確かめに、数の確かめを足した）。"""
    out = []
    for p in points or []:
        if not isinstance(p, str):
            continue
        p = correct_memo_names(re.sub(r"\s+", " ", p).strip().lstrip("・-• "))
        if not p or unknown_katakana(p, source) or unknown_numbers(p, source):
            continue
        if len(p) > POINT_MAX:  # 途中で切ると値段や文が崩れるので、長すぎる物は切らずに外す
            continue
        if p not in out:
            out.append(p)
    return out[:6]


def ask(title: str, text: str, api_key: str) -> tuple[list[str], dict]:
    content = f"タイトル: {title}\n本文:\n{text[:TEXT_LIMIT]}"
    payload = {
        "model": MODEL,
        "max_tokens": 700,
        "system": PROMPT,
        "tools": [TOOL],
        "tool_choice": {"type": "tool", "name": TOOL["name"]},
        "messages": [{"role": "user", "content": content}],
    }
    res = claude_call.send(payload, api_key, 90)
    note_stop(res, "記事の要点")
    for block in res.get("content", []):
        if block.get("type") == "tool_use" and block.get("name") == TOOL["name"]:
            return list((block.get("input") or {}).get("points") or []), res.get("usage", {})
    return [], res.get("usage", {})


def shown(n: dict) -> bool:
    """画面に出る記事か（AI が関係なしとした記事・判定待ちの記事は読まない。docs/news-identity.js と同じ決まり）。"""
    j = n.get("jg") if isinstance(n.get("jg"), dict) else {}
    if j.get("ok") is False:
        return False
    return j.get("ok") is True or bool(KEYWORD.search(str(n.get("title", ""))))


def candidates(news: list[dict]) -> list[tuple[str, str, Path]]:
    """要点を作る記事 (url, 題, 保存ファイル)。新しい記事から。"""
    out, seen = [], set()
    for n in news:
        if n.get("cat") in ("official", "press") or not shown(n):
            continue
        for u in [n.get("url", "")] + [r.get("url", "") for r in n.get("related", [])]:
            if not u or u in seen:
                continue
            seen.add(u)
            f = READER_DIR / (reader_id(u) + ".json")
            if not f.exists():
                continue
            try:
                art = json.loads(f.read_text(encoding="utf-8"))
            except ValueError:
                continue
            if art.get("mode") != "summary" or art.get("pv", 0) >= POINTS_VERSION or art.get("pt_tries", 0) >= MAX_TRIES:
                continue
            out.append((u, n.get("title", ""), f))
    return out


def save(f: Path, art: dict) -> None:
    f.write_text(json.dumps(art, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def main() -> int:
    api_key = claude_call.api_key()
    if not api_key:
        print("記事の要点: Claude を使わない設定のため作りません")
        return 0
    if not NEWS_FILE.exists():
        return 0
    news = json.loads(NEWS_FILE.read_text(encoding="utf-8"))
    todo = candidates(news)
    if not todo:
        print("記事の要点: 作る記事はありません")
        return 0
    t0 = time.time()
    done = empty = failed = tin = tout = 0
    today = datetime.now(JST).strftime("%Y-%m-%d")
    for u, title, f in todo[:MAX_PER_RUN]:
        if time.time() - t0 > TIME_BUDGET:
            print("記事の要点: 時間切れのため残りは次回に回します")
            break
        art = json.loads(f.read_text(encoding="utf-8"))
        try:
            text = body_text(parse(u, fetch(u)))
        except Exception as e:
            print(f"記事の要点: 読み取り失敗 {u}: {str(e)[:120]}", file=sys.stderr)
            text = ""
        if len(text) < MIN_TEXT:
            art["pt_tries"] = art.get("pt_tries", 0) + 1
            save(f, art)
            failed += 1
            continue
        try:
            got, usage = ask(title or art.get("title", ""), text, api_key)
        except Exception as e:  # 失敗したらその記事は何も書かず、次の更新でやり直す
            print(f"記事の要点: Claude の呼び出しに失敗 {str(e)[:160]}", file=sys.stderr)
            break
        tin += usage.get("input_tokens", 0)
        tout += usage.get("output_tokens", 0)
        points = clean_points(got, f"{title}\n{art.get('title', '')}\n{text}")
        art.pop("pt_tries", None)
        art["points"], art["pv"], art["pt"] = points, POINTS_VERSION, today
        save(f, art)
        if points:
            done += 1
        else:
            empty += 1
    print(f"記事の要点: {done} 件を作成（要点なし {empty} 件・本文が読めない {failed} 件・残り {max(0, len(todo) - MAX_PER_RUN)} 件、"
          f"入力{tin}・出力{tout}トークン・{time.time() - t0:.1f}秒）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
