"""배당 화면 v2.3 검증 — 해 넘기기 · 실수령액(15.4%) 토글 · 확정/예상 스택 막대 · 리로드 후 탭 유지.

로컬 서버 + Playwright/Chromium. 구글 시트 대신 가짜 스크립트 응답을 돌려줍니다.
  · 배당 탭 상단 `◀ 2026년 ▶` 로 해를 넘기면 그 해 배당만 계산되는지
    (payDate/exDate 가 그 해인 행 + 그 해 매매기록의 배당 입금, 연도 없는 자동 행은 올해·내년만)
  · `실수령액` 토글이 배당소득세 15.4% 를 뺀 금액(× 0.846, 원 단위 반올림)으로 총액·수익률·막대·종목별을 바꾸는지
  · 막대가 확정(진한 파랑)과 예상(연한 빗금)으로 쌓여 그려지고 범례가 있는지
  · 매매기록의 배당 입금과 같은 종목·같은 달 공시 행이 겹쳐 두 번 세지 않는지
  · 새로고침(리로드)해도 보던 탭·해·토글이 그대로인지 (주소 #s= 연결 정보는 건드리지 않음)
  · 모바일 390×844 · 데스크톱 1280 에서 넘침·JS 오류가 없는지

    python3 test/dividend_v23_check.py
    STOCKNOTE_SHOTS=downloads/stock-note-v23 python3 test/dividend_v23_check.py
"""
import asyncio
import functools
import json
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("STOCKNOTE_PORT", "8803"))
OUT = os.environ.get("STOCKNOTE_SHOTS") or os.path.join(ROOT, "_shots", "v23")
FAKE = "https://script.google.com/" + "macros/s/" + "FAKE_DEPLOYMENT_FOR_TEST" + "/exec"
RESULTS = []


def check(name, cond, extra=""):
    RESULTS.append((name, bool(cond)))
    print(("  ok   " if cond else "  FAIL ") + name + (("  " + str(extra)) if extra and not cond else ""))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def handle_error(self, request, client_address):
        pass


def serve():
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


BASE = f"http://127.0.0.1:{PORT}/index.html"

TRADES = [
    {"id": "t1", "date": "2026-05-12", "name": "삼성전자", "side": "buy", "qty": 20, "price": 68000,
     "funding": "cash", "reasons": ["저평가(PER·PBR)"], "mood": "보통", "horizon": "장기", "rule": "", "memo": ""},
    # 실제 통장에 들어온 배당 — 2026년 4월
    {"id": "t2", "date": "2026-04-20", "name": "삼성전자", "side": "div", "qty": 20, "price": 361,
     "funding": "cash", "reasons": ["정기 배당"], "mood": "보통", "horizon": "장기", "rule": "", "memo": ""},
    # 지난해 12월에 받은 배당
    {"id": "t3", "date": "2025-12-30", "name": "삼성전자", "side": "div", "qty": 20, "price": 300,
     "funding": "cash", "reasons": ["정기 배당"], "mood": "보통", "horizon": "장기", "rule": "", "memo": ""},
]

DIVS = [
    # 연도 없는 자동 행 — 올해·내년 예상에만 (4월은 위 매매기록 배당과 같은 달 → 두 번 세지 않아야 함)
    {"id": "auto-005930-4", "name": "삼성전자", "month": 4, "expectedPer": 361, "confirmedPer": None,
     "qty": 20, "exDate": "", "payDate": "", "note": ""},
    {"id": "auto-005930-8", "name": "삼성전자", "month": 8, "expectedPer": 400, "confirmedPer": None,
     "qty": 20, "exDate": "", "payDate": "", "note": ""},
    {"id": "auto-005930-11", "name": "삼성전자", "month": 11, "expectedPer": 200, "confirmedPer": 200,
     "qty": 20, "exDate": "", "payDate": "", "note": ""},
    # 공시로 확정된 행(같은 8월) — 8월 막대가 확정+예상으로 쌓입니다
    {"id": "u-kb-8", "name": "KB금융", "month": 8, "expectedPer": 900, "confirmedPer": 880,
     "qty": 10, "exDate": "", "payDate": "", "note": ""},
    # 지난해에 지급된 행 — 2025년에만
    {"id": "u-mq-2025", "name": "맥쿼리인프라", "month": 3, "expectedPer": 220, "confirmedPer": 218,
     "qty": 100, "exDate": "2025-03-27", "payDate": "2025-04-15", "note": "공시로 배당기준일 변경"},
    # 올해 지급일이 박힌 행 — 2026년에만
    {"id": "u-kb-2026", "name": "KB금융", "month": 5, "expectedPer": 850, "confirmedPer": None,
     "qty": 10, "exDate": "2026-05-02", "payDate": "2026-05-27", "note": ""},
]

PRICES = {"삼성전자": 71200, "KB금융": 88500, "맥쿼리인프라": 12450}


def rnd(x):
    """JS Math.round 와 같은 반올림(0.5 올림)."""
    return int(x + 0.5) if x >= 0 else -int(-x + 0.5)


def net(v):
    return rnd(v * 0.846)


# 해별 기대값 (앱 규칙 그대로 손으로 계산)
EXPECT = {
    2026: {"total": 36520, "confirmed": 20020, "months": ["4", "5", "8", "11"]},
    2025: {"total": 27800, "confirmed": 27800, "months": ["3", "12"]},
    2027: {"total": 28020, "confirmed": 12800, "months": ["4", "8", "11"]},
}
NET_2026 = net(7220) + net(8000) + net(4000) + net(8800) + net(8500)
NET_2027 = net(7220) + net(8000) + net(4000) + net(8800)


def make_handler():
    async def handler(route):
        q = parse_qs(urlparse(route.request.url).query)
        action = (q.get("action") or [""])[0]
        cb = (q.get("callback") or [""])[0]
        if not cb:
            await route.fulfill(status=200, body="{}", content_type="application/json")
            return
        if action == "load":
            body = {"ok": True, "app": "stocknote", "version": "1.5.0", "savedAt": "2026-11-29T00:00:00.000Z",
                    "data": {"settings": {"principal": 30000000}, "prices": {}, "sectors": {}, "customReasons": {},
                             "trades": TRADES, "dividends": DIVS, "gurus": [], "curve": []}}
        elif action in ("prices", "refresh"):
            body = {"ok": True, "prices": PRICES, "codes": {}, "updated": "2026-11-29T01:00:00.000Z",
                    "refreshed": 3, "dividends": DIVS, "divAdded": 0, "divUpdated": 0, "divRemoved": 0, "divFailed": 0}
        else:
            body = {"ok": True, "app": "stocknote", "version": "1.5.0"}
        await route.fulfill(status=200, body=f"{cb}({json.dumps(body, ensure_ascii=False)});",
                            content_type="application/javascript")

    return handler


async def open_app(browser, viewport):
    ctx = await browser.new_context(viewport=viewport, device_scale_factor=1)
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errs.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
    await pg.route("https://script.google.com/**", make_handler())
    await pg.goto(BASE, wait_until="domcontentloaded")
    await pg.evaluate("localStorage.clear(); sessionStorage.clear();")
    await pg.evaluate(f"localStorage.setItem('stocknote.url','{FAKE}')")
    await pg.goto(BASE, wait_until="networkidle")
    await pg.wait_for_timeout(1500)
    return ctx, pg, errs


async def go_div(pg):
    await pg.evaluate("document.querySelector('#tabbar button[data-view=\"dividends\"]').click()")
    await pg.wait_for_timeout(350)


def num_text(t):
    return int(str(t).replace(",", "").replace("원", "").replace("−", "-").strip() or 0)


async def total(pg):
    return num_text(await pg.inner_text("#divTotal"))


async def year_label(pg):
    return (await pg.inner_text("#divYear")).strip()


async def bars(pg):
    return await pg.evaluate("""() => Array.from(document.querySelectorAll('#divBars .b')).map(b => ({
        m: b.dataset.month,
        has: b.classList.contains('has'),
        c: b.querySelectorAll('.seg.c').length,
        e: b.querySelectorAll('.seg.e').length
    }))""")


async def main():
    serve()
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        # ---------------- 모바일 390×844
        ctx, pg, errs = await open_app(browser, {"width": 390, "height": 844})
        await go_div(pg)

        check("연도 기본값 = 올해(2026년)", await year_label(pg) == "2026년", await year_label(pg))
        check("2026년 합계", await total(pg) == EXPECT[2026]["total"], f"{await total(pg)} != {EXPECT[2026]['total']}")
        check("확정 공시 금액", num_text(await pg.inner_text("#divConfirmed")) == EXPECT[2026]["confirmed"],
              await pg.inner_text("#divConfirmed"))

        bs = await bars(pg)
        has = sorted([b["m"] for b in bs if b["has"]], key=int)
        check("2026년 막대 = 4·5·8·11월", has == EXPECT[2026]["months"], has)
        aug = [b for b in bs if b["m"] == "8"][0]
        nov = [b for b in bs if b["m"] == "11"][0]
        check("8월 막대 = 확정+예상 쌓기", aug["c"] == 1 and aug["e"] == 1, aug)
        check("11월 막대 = 확정만", nov["c"] == 1 and nov["e"] == 0, nov)
        legend = await pg.inner_text(".barlegend")
        check("범례 확정·예상", "확정" in legend and "예상" in legend, legend)

        # 같은 종목·같은 달(4월)은 실제 입금 기록으로 한 번만
        await pg.click('#divBars .b[data-month="4"]')
        await pg.wait_for_timeout(250)
        detail = await pg.inner_text("#divDetail")
        check("4월은 실제 입금으로 한 번만", detail.count("삼성전자") == 1 and "7,220원" in detail, detail)

        # 지난해 행은 2025년에서만
        await pg.click("#btnDivPrev")
        await pg.wait_for_timeout(300)
        check("◀ 이전 해 = 2025년", await year_label(pg) == "2025년", await year_label(pg))
        check("2025년 합계", await total(pg) == EXPECT[2025]["total"], f"{await total(pg)} != {EXPECT[2025]['total']}")
        bs25 = await bars(pg)
        has25 = sorted([b["m"] for b in bs25 if b["has"]], key=int)
        check("2025년 막대 = 3·12월(연도 없는 자동 행 제외)", has25 == EXPECT[2025]["months"], has25)
        all_conf = all((b["c"] >= 1 and b["e"] == 0) for b in bs25 if b["has"])
        check("2025년은 모두 확정 색", all_conf, bs25)
        await pg.click("#btnDivNext")
        await pg.wait_for_timeout(250)
        await pg.click("#btnDivNext")
        await pg.wait_for_timeout(300)
        check("▶▶ 다음 해 = 2027년", await year_label(pg) == "2027년", await year_label(pg))
        check("2027년 합계(내년 예상 포함)", await total(pg) == EXPECT[2027]["total"],
              f"{await total(pg)} != {EXPECT[2027]['total']}")

        # 실수령액 토글
        await pg.click("#btnDivNet")
        await pg.wait_for_timeout(300)
        check("실수령액 토글 켜짐", await pg.get_attribute("#btnDivNet", "aria-pressed") == "true")
        check("2027년 실수령액 = ×0.846", await total(pg) == NET_2027, f"{await total(pg)} != {NET_2027}")
        check("실수령액 문구", "실수령" in await pg.inner_text("#divHeroLabel"), await pg.inner_text("#divHeroLabel"))
        await pg.click("#btnDivPrev")
        await pg.wait_for_timeout(300)
        check("2026년 실수령액 = ×0.846", await total(pg) == NET_2026, f"{await total(pg)} != {NET_2026}")
        await pg.click("#btnDivNet")
        await pg.wait_for_timeout(250)
        check("토글 끄면 세전 금액", await total(pg) == EXPECT[2026]["total"], await total(pg))

        ov = await pg.evaluate("()=>{const d=document.documentElement;return d.scrollWidth-d.clientWidth;}")
        check("모바일 가로 넘침 0", ov <= 0, ov)
        await pg.screenshot(path=os.path.join(OUT, "dividends-390.png"), full_page=True)

        # 리로드해도 보던 탭·해·토글 유지
        await pg.click("#btnDivNext")
        await pg.wait_for_timeout(200)
        await pg.click("#btnDivNet")
        await pg.wait_for_timeout(250)
        y_before = await year_label(pg)
        t_before = await total(pg)
        await pg.reload(wait_until="networkidle")
        await pg.wait_for_timeout(1600)
        on_div = await pg.evaluate("document.querySelector('#view-dividends').classList.contains('on')")
        check("리로드 후에도 배당 탭 유지", on_div is True)
        check("리로드 후 해 유지", await year_label(pg) == y_before, f"{await year_label(pg)} != {y_before}")
        check("리로드 후 실수령액 유지", await pg.get_attribute("#btnDivNet", "aria-pressed") == "true")
        check("리로드 후 금액 그대로", await total(pg) == t_before, f"{await total(pg)} != {t_before}")
        hash_now = await pg.evaluate("location.hash")
        check("#s= 연결 정보 훼손 없음", hash_now == "", hash_now)

        # 탭을 옮겼다가 새로고침해도 그 탭 유지
        await pg.evaluate("document.querySelector('#tabbar button[data-view=\"trades\"]').click()")
        await pg.wait_for_timeout(250)
        await pg.reload(wait_until="networkidle")
        await pg.wait_for_timeout(1400)
        on_trades = await pg.evaluate("document.querySelector('#view-trades').classList.contains('on')")
        check("리로드 후 매매 기록 탭 유지", on_trades is True)
        await go_div(pg)
        await pg.screenshot(path=os.path.join(OUT, "dividends-390-net.png"), full_page=True)
        await ctx.close()

        # ---------------- 데스크톱 1280
        ctx2, pg2, errs2 = await open_app(browser, {"width": 1280, "height": 1000})
        await go_div(pg2)
        check("데스크톱 2026년 합계", await total(pg2) == EXPECT[2026]["total"], await total(pg2))
        await pg2.click("#btnDivNet")
        await pg2.wait_for_timeout(300)
        check("데스크톱 실수령액", await total(pg2) == NET_2026, await total(pg2))
        ov2 = await pg2.evaluate("()=>{const d=document.documentElement;return d.scrollWidth-d.clientWidth;}")
        check("데스크톱 가로 넘침 0", ov2 <= 0, ov2)
        await pg2.screenshot(path=os.path.join(OUT, "dividends-1280.png"), full_page=True)
        for _ in range(2):
            await pg2.click("#btnDivPrev")
            await pg2.wait_for_timeout(250)
        await pg2.screenshot(path=os.path.join(OUT, "dividends-1280-2025.png"), full_page=True)
        await ctx2.close()

        check("콘솔·pageerror 0 (모바일)", not errs, errs)
        check("콘솔·pageerror 0 (데스크톱)", not errs2, errs2)
        await browser.close()

    passed = sum(1 for _, ok in RESULTS if ok)
    print(f"dividend_v23_check: {passed}/{len(RESULTS)} 통과  (스크린샷 {OUT})")
    return 0 if passed == len(RESULTS) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
