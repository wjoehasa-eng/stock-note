"""Code.gs(v1.5.0) 백엔드 시뮬레이션 테스트.

실제 Apps Script 없이, 브라우저에서 Code.gs 원문을 읽어 가짜 스프레드시트/UrlFetchApp/CacheService로
그대로 실행합니다. 확인하는 것:
  · 문법 오류 0 · 버전 1.5.0
  · 종목코드 6자리 맞추기(3570→003570) · 종목코드 표(krx-codes.json) 조회 · 네이버 검색 폴백
  · 야후 파이낸스 현재가·배당 이벤트 파싱 · 60초/6시간 캐시
  · 시세 탭 줄 추가 · 앞자리 0 되살려 기록 · GOOGLEFINANCE 수식 보존 · 실패 시 네이버·시트 숫자 폴백
  · 네이버 공시(현금ㆍ현물배당 결정) 파싱 · 배당기준일→실제 수령월(지급예정일/주총+21일/이사회+15일/폴백)
  · 배당공시: 수령월마다 자동 행(분기 4행) · 사용자 확정·지급일·메모 보존 · 매도 정리 · 옛 배당락월 행 옮기기
  · saveAll_ 저장 + 시세·배당 갱신 + 이유태그(직접 입력) 저장 · action=diag(payMonths·schema)
  · v1.1 시트(옛 태그·초기보유 ID)와의 하위 호환
  · v1.6.0 새 열(확신도·자가점검·규율점수·트리거·발췌·링크·입출금원장·기실현) 왕복과
    옛 13열 시트의 머리글 자동 확장(기존 데이터 보존)

배당 시험은 '몇 달 전'으로 날짜를 만들기 때문에 실제 오늘 날짜에 따라 달라집니다.
그래서 브라우저 시계를 2026-11-15 로 고정해 언제 돌려도 같은 결과가 나오게 했습니다.

    python3 test/backend_sim.py
"""
import asyncio
import datetime
import functools
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("STOCKNOTE_PORT", "8794"))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def handle_error(self, request, client_address):
        pass


def serve():
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


async def main():
    serve()
    js = open(os.path.join(ROOT, "test", "backend_sim.js"), encoding="utf-8").read()
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        # 배당 시험은 '몇 달 전'으로 날짜를 만듭니다 — 실제 오늘에 따라 결과가 달라지지 않도록 시계를 고정합니다.
        await page.clock.install(time=datetime.datetime(2026, 11, 15, 10, 0, 0))
        await page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        result = await page.evaluate(js)
        await browser.close()

    if result.get("syntaxError"):
        print("SYNTAX ERROR:", result["syntaxError"])
        return 1
    passed = sum(1 for s in result["steps"] if s["pass"])
    total = len(result["steps"])
    for s in result["steps"]:
        if not s["pass"]:
            print(f"  FAIL  {s['name']}  {s['extra']}")
    print(f"backend_sim: {passed}/{total} 통과 (Code.gs v{result.get('version')})")
    if errs:
        print("pageerror:", errs)
    return 0 if passed == total and not errs else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
