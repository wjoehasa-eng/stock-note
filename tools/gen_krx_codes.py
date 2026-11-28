#!/usr/bin/env python3
"""krx-codes.json 생성기 — 국내(KOSPI·KOSDAQ) 종목명 → 6자리 종목코드 + 시장 접미어.

주식노트 앱의 Code.gs(v1.4.0)는 구글 앱스 스크립트에서 종목 이름만 보고 시세를
찾아야 하는데, 야후 파이낸스는 `{코드}.KS`(코스피) / `{코드}.KQ`(코스닥) 형태의
티커를 씁니다. 코드와 시장을 미리 정적 파일로 만들어 GitHub Pages에 올려 두면
(https://wjoehasa-eng.github.io/stock-note/krx-codes.json) 앱스 스크립트가
네이버 검색에 기대지 않고 바로 티커를 만들 수 있습니다.

자료: 네이버 증권 시세 목록(m.stock.naver.com, 시가총액 정렬 · ETF/ETN 포함)
      개인정보 없음 — 종목명·코드·시장만 담습니다.

    python3 tools/gen_krx_codes.py            # krx-codes.json 갱신
    python3 tools/gen_krx_codes.py --check    # 갱신 없이 크기·건수만 확인
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "krx-codes.json")
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15"
MARKETS = [("KOSPI", "KS"), ("KOSDAQ", "KQ")]
PAGE_SIZE = 100
MAX_PAGES = 40


def fetch_market(market):
    rows = []
    for page in range(1, MAX_PAGES + 1):
        url = (
            "https://m.stock.naver.com/api/stocks/marketValue/%s?page=%d&pageSize=%d"
            % (market, page, PAGE_SIZE)
        )
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=25) as res:
            body = json.loads(res.read().decode("utf-8"))
        stocks = body.get("stocks") or []
        if not stocks:
            break
        for s in stocks:
            code = str(s.get("itemCode") or "").strip()
            name = str(s.get("stockName") or "").strip()
            if not name or len(code) != 6 or not code.isdigit():
                continue
            rows.append([code, name])
        if len(stocks) < PAGE_SIZE:
            break
        time.sleep(0.12)
    return rows


def main():
    check = "--check" in sys.argv
    data = {"at": date.today().isoformat(), "src": "naver-marketValue"}
    total = 0
    for market, suffix in MARKETS:
        rows = fetch_market(market)
        # 같은 이름이 두 번 나오면(보통주/우선주 등) 먼저 나온(시총 큰) 쪽을 남깁니다.
        seen, uniq = set(), []
        for code, name in rows:
            key = name.replace(" ", "")
            if key in seen:
                continue
            seen.add(key)
            uniq.append([code, name])
        data[suffix] = uniq
        total += len(uniq)
        print("[%s] %d건" % (market, len(uniq)))
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    print("합계 %d건 · %.1f KB" % (total, len(blob.encode("utf-8")) / 1024.0))
    if check:
        return 0
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(blob + "\n")
    print("저장:", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
