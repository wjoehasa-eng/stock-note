"""주식노트 v4.0 구조 점검 (Playwright, 익명 데모만 사용 — 개인정보 0%).

    python3 test/v4_smoke_check.py            # 로컬
    python3 test/v4_smoke_check.py --live     # 라이브(gh-pages) 포함

확인: 4탭 렌더 · 고수매칭/자가점검 제거 · 성적표 토글 · 원금 vs 자산 추이(기간 칩·툴팁) ·
      메타인지 브리핑 카드 · 시뮬레이터 슬라이더 연동 · 콘솔 오류 0건 · sw 캐시 v15.
"""
import asyncio, functools, os, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("STOCKNOTE_PORT", "8794"))
LOCAL = f"http://127.0.0.1:{PORT}/"
LIVE = "https://wjoehasa-eng.github.io/stock-note/"
FE, STEPS = [], []


def ok(name, cond, extra=""):
    STEPS.append((name, bool(cond), str(extra)))
    if not cond:
        FE.append(f"{name} :: {extra}")


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle_error(self, *a): pass


def serve():
    threading.Thread(target=ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT)).serve_forever, daemon=True).start()


async def check(page, base, tag):
    errs = []
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append("PAGEERROR: " + str(e)))
    await page.goto(base + "?demo=1", wait_until="networkidle")
    await page.wait_for_timeout(500)
    t1 = await page.inner_text("#scoreRoot")
    ok(f"{tag}: 성적표 렌더", "성적표" in t1 and "실측 보정" in t1)
    ok(f"{tag}: 고수매칭·자가점검 제거", "고수매칭" not in t1 and "자가점검" not in t1 and "확신도" not in t1)
    ok(f"{tag}: 원금 vs 자산 추이", "원금 vs 자산 추이" in t1 and await page.locator("#trSvg").count() == 1)
    for per in ["ytd", "6m", "1y", "5y"]:
        await page.click(f'#trendPeriods button[data-period="{per}"]')
        await page.wait_for_timeout(100)
        ok(f"{tag}: 기간 칩 {per}", "on" in await page.get_attribute(f'#trendPeriods button[data-period="{per}"]', "class"))
    await page.locator("#trSvg").scroll_into_view_if_needed()
    await page.wait_for_timeout(150)
    box = await page.locator("#trSvg").bounding_box()
    await page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
    await page.wait_for_timeout(150)
    ok(f"{tag}: 추이 툴팁", "on" in await page.get_attribute("#trendTip", "class") and "원금 대비 차이" in await page.inner_text("#trendTip"))
    await page.click('#scoreSeg button[data-mode="adjusted"]')
    await page.wait_for_timeout(200)
    ok(f"{tag}: 실측 보정 토글", "실측 보정 누적손익" in await page.inner_text("#scoreRoot"))
    await page.click('#tabbar button[data-view="records"]')
    await page.wait_for_timeout(250)
    t2 = await page.inner_text("#recordsRoot")
    ok(f"{tag}: 매매·배당 기록 탭", "종목별 타임라인" in t2 and await page.locator("#tlSelect option").count() >= 1)
    ok(f"{tag}: 타임라인 연도 헤더", await page.locator(".tl-year").count() >= 1)
    await page.click('#tabbar button[data-view="mirror"]')
    await page.wait_for_timeout(250)
    t3 = await page.inner_text("#mirrorRoot")
    ok(f"{tag}: 메타인지 브리핑", "종합 투자 메타인지 브리핑" in t3 and all(x in t3 for x in ["분산도", "추격매수", "회전효율", "배당방어"]))
    ok(f"{tag}: 잘한 판단/아픈 패턴", "잘한 판단" in t3 and "아픈 패턴" in t3)
    await page.click('#tabbar button[data-view="sim"]')
    await page.wait_for_timeout(250)
    before = await page.inner_text("#targetResult")
    await page.evaluate("() => { const s=document.querySelector('#simSlider'); s.value = Math.round(Number(s.max)*0.2); s.dispatchEvent(new Event('input',{bubbles:true})); }")
    await page.wait_for_timeout(200)
    ok(f"{tag}: 추가매수→목표가 연동", before != await page.inner_text("#targetResult") and "추가매수 +" in await page.inner_text("#targetAddBadge"))
    await page.click('#targetPresets .preset[data-pct="25"]')
    await page.fill("#simTarget", "12345")
    await page.dispatch_event("#simTarget", "input")
    await page.wait_for_timeout(120)
    ok(f"{tag}: 직접 입력 시 프리셋 해제", "on" not in await page.get_attribute('#targetPresets .preset[data-pct="25"]', "class"))
    ok(f"{tag}: 콘솔 오류 0건", len(errs) == 0, errs[:3])


async def main():
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR")
        page = await ctx.new_page()
        await check(page, LOCAL, "로컬")
        if "--live" in sys.argv:
            sw = await page.evaluate("async () => (await (await fetch('sw.js', {cache:'no-store'})).text()).match(/stock-note-v\\d+/)?.[0]")
            ok("live: sw 캐시 v15", sw == "stock-note-v15", sw)
            page2 = await ctx.new_page()
            await check(page2, LIVE, "라이브")
        await b.close()
    for n, c, e in STEPS:
        print(("PASS " if c else "FAIL ") + n + ((" :: " + e) if (not c and e) else ""))
    print(f"\n{len(STEPS)}개 중 {len(STEPS) - len(FE)}개 통과 · 실패 {len(FE)}개")
    sys.exit(1 if FE else 0)


if __name__ == "__main__":
    asyncio.run(main())
