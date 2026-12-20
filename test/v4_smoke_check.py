"""주식노트 v4.2.1 구조 점검 (Playwright, 익명 데모만 사용 — 개인정보 0%).

    python3 test/v4_smoke_check.py            # 로컬
    python3 test/v4_smoke_check.py --live     # 라이브(gh-pages) 포함

확인: 4탭 렌더 · 고수매칭 탭 제거 · 네이버/자가점검 UI 복원(산/판 이유 칩·확신도·4문항·규율점수) ·
      삭제 잠금(평소 삭제 버튼 0개 → 관리자 모드 ON일 때만) · 성적표 토글 ·
      원금 vs 자산 추이(과거 5년 파란 자산선·기간 칩·툴팁) · 메타인지 브리핑 카드 ·
      메타인지 거울 4서브탭(종합·헌법 / 손가락 검증 / 행동·심리 / 자본·업종) · v4.2.1 무채색 리디자인(.m-card /
      .vbars / .split-bar / .m-strip / .m-list) · [ⓘ 기준] → 분석 기준 안내 시트(상세 FIFO vs 전체) ·
      스팩 제외 토글 · 시뮬레이터 슬라이더 연동 · 콘솔 오류 0건 · sw 캐시 v19.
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
    ok(f"{tag}: 고수매칭 탭 제거", "고수매칭" not in t1)
    ok(f"{tag}: 원금 vs 자산 추이", "원금 vs 자산 추이" in t1 and await page.locator("#trSvg").count() == 1)
    blue = page.locator('#trSvg path[stroke="#3182F6"]')
    bd = await blue.get_attribute("d") if await blue.count() else ""
    ok(f"{tag}: 과거 5년 파란 자산선", await blue.count() == 1 and bd.count("L") > 50, (await blue.count(), bd.count("L") if bd else 0))
    ok(f"{tag}: 파란선 안내 문구", "종목 과거 주가 기반 추정 추이 (시트 기록 시 실측 자동 연결)" in t1)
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
    ok(f"{tag}: 복기 카드 복원", all(x in t2 for x in ["매도 복기 요약", "산 이유별 성적표", "판 이유별 성적표", "매매 규율 자가점검"]))
    ok(f"{tag}: 평소 삭제 버튼 0개", await page.locator("#recordsRoot .adm-del").count() == 0 and "✕" not in t2)
    await page.click("#btnAddTrade")
    await page.wait_for_timeout(200)
    ok(f"{tag}: 매매 입력 — 산 이유 10칩", await page.locator("#pickReasons button").count() == 10)
    ok(f"{tag}: 확신도 별 5개 · 자가점검 4문항", await page.locator("#pickConf button").count() == 5 and await page.locator(".fChk").count() == 4)
    await page.click('#segSide button[data-side="sell"]')
    await page.wait_for_timeout(120)
    ok(f"{tag}: 판 이유 7칩", await page.locator("#pickReasons button").count() == 7)
    await page.locator(".fChk").nth(0).check(); await page.locator(".fChk").nth(1).check()
    await page.wait_for_timeout(100)
    ok(f"{tag}: 규율 점수 자동 산출", "50점" in await page.inner_text("#discPreview"))
    await page.click("#sheetClose")
    await page.wait_for_timeout(150)
    await page.click("#btnAdminToggle")
    await page.wait_for_timeout(200)
    ok(f"{tag}: 관리자 모드 ON 시에만 삭제 버튼", await page.locator("#recordsRoot .adm-del").count() >= 1 and "관리자 모드 ON" in await page.inner_text("#recordsRoot"))
    await page.click("#btnAdminLock")
    await page.wait_for_timeout(200)
    ok(f"{tag}: 잠금 시 삭제 버튼 다시 0개", await page.locator("#recordsRoot .adm-del").count() == 0)
    await page.click('#tabbar button[data-view="mirror"]')
    await page.wait_for_timeout(250)
    t3 = await page.inner_text("#mirrorRoot")
    ok(f"{tag}: 메타인지 건강도 요약", "투자 건강도 요약" in t3 and all(x in t3 for x in ["분산도", "추격매수", "회전효율", "배당방어"]))
    ok(f"{tag}: v4.2.1 m-card 리디자인", await page.locator("#mirrorRoot .m-card").count() >= 3 and await page.locator("#mirrorRoot .mg-grid .mg-item").count() == 4 and "5년 데이터 기반 투자 헌법" in t3 and await page.locator("#mirrorRoot .m-rules .m-rule").count() >= 1)
    ok(f"{tag}: 구형 ins-box/범위 설명문 제거", await page.locator("#mirrorRoot .ins-box, #mirrorRoot .ins-grid2, #mirrorRoot .ins-grid3, #mirrorRoot .scope-note").count() == 0)
    ok(f"{tag}: v4.2 4서브탭", await page.locator("#mirrorSubSeg button").count() == 4 and all(x in t3 for x in ["종합·헌법", "손가락 검증", "행동·심리", "자본·업종"]))
    sc = await page.evaluate("() => window.__snView.deep.scope")
    d_badge = f"상세 {sc['detailStocks']}종목 FIFO"
    t_badge = f"전체 {sc['realizedStocks']}종목"
    ok(f"{tag}: v4.2.1 ⓘ 기준 버튼", await page.locator("#btnScopeInfo").count() == 1 and "ⓘ 기준" in await page.inner_text("#btnScopeInfo"))
    await page.click("#btnScopeInfo")
    await page.wait_for_timeout(200)
    sheet_title = await page.inner_text("#sheetTitle")
    sheet_body = await page.inner_text("#sheetBody")
    ok(f"{tag}: 분석 기준 안내 시트 열림", "open" in await page.get_attribute("#modal", "class") and sheet_title == "분석 기준 안내" and d_badge in sheet_body and t_badge in sheet_body and "업종" in sheet_body, (sheet_title, d_badge, t_badge))
    await page.click("#btnScopeClose")
    await page.wait_for_timeout(150)
    ok(f"{tag}: 분석 기준 시트 닫기", "open" not in await page.get_attribute("#modal", "class"))
    subs = [
        ("summary", "종합·헌법", ["5년 데이터 기반 투자 헌법", "벤치마크 대결", "금융소득종합과세 한도"], ".vbars"),
        ("alpha", "손가락 검증", ['"가만히 뒀더라면" 대결', "교체매매(자본 재배치) 성과", "정찰병(1~2주) 매도 타이밍"], ".split-bar"),
        ("behavior", "행동·심리", ["처분 효과", "대박 직후", "물타기 vs 불타기 성적표", "4대 기본 습관 요약"], ".m-strip"),
        ("capital", "자본·업종", ["보유기간 × 베팅크기 히트맵", "파레토(Power Law) 의존도", "업종별 능력 범위", "자금 체류 효율", "종목 실현손익"], ".hm-table"),
    ]
    for sub, label, keys, sel in subs:
        await page.click(f'#mirrorSubSeg button[data-sub="{sub}"]')
        await page.wait_for_timeout(200)
        tx = await page.inner_text("#mirrorRoot")
        ok(f"{tag}: 서브탭 {label}", all(k in tx for k in keys), [k for k in keys if k not in tx])
        ok(f"{tag}: 서브탭 {label} m-card · {sel}", await page.locator("#mirrorRoot .m-card").count() >= 3 and await page.locator(f"#mirrorRoot {sel}").count() >= 1 and await page.locator("#mirrorRoot .m-head .m-title").count() >= 3, (await page.locator("#mirrorRoot .m-card").count(), await page.locator(f"#mirrorRoot {sel}").count()))
        ov = await page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        ok(f"{tag}: 서브탭 {label} 가로 넘침 없음", ov <= 1, ov)
        ok(f"{tag}: 서브탭 {label} NaN/undefined 없음", not any(w in tx for w in ["NaN", "undefined", "Infinity"]))
    sp = await page.inner_text("#btnSpacToggle")
    await page.click("#btnSpacToggle")
    await page.wait_for_timeout(250)
    sp2 = await page.inner_text("#btnSpacToggle")
    ok(f"{tag}: 스팩 제외 토글", "스팩 제외" in sp and "스팩 포함" in sp2, (sp, sp2))
    await page.click("#btnSpacToggle")
    await page.wait_for_timeout(250)
    ok(f"{tag}: 스팩 토글 복원", "스팩 제외" in await page.inner_text("#btnSpacToggle"))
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
            ok("live: sw 캐시 v19", sw == "stock-note-v19", sw)
            page2 = await ctx.new_page()
            await check(page2, LIVE, "라이브")
        await b.close()
    for n, c, e in STEPS:
        print(("PASS " if c else "FAIL ") + n + ((" :: " + e) if (not c and e) else ""))
    print(f"\n{len(STEPS)}개 중 {len(STEPS) - len(FE)}개 통과 · 실패 {len(FE)}개")
    sys.exit(1 if FE else 0)


if __name__ == "__main__":
    asyncio.run(main())
