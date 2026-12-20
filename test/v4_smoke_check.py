"""주식노트 v5.1 위험 스캔·MDD·통합 마스터 테이블 구조 점검 (Playwright, 익명 데모만 사용 — 개인정보 0%).

    python3 test/v4_smoke_check.py            # 로컬
    python3 test/v4_smoke_check.py --live     # 라이브(gh-pages) 포함

확인: 4탭(조종석 · 매매·배당 · 메타인지 랩 · 시뮬레이터) 렌더 · 고수매칭 탭 제거 ·
      상단 글로벌 스위치(#globalScoreMode: 앱 표시 ↔ 실측 보정) · 12-Column Bento Grid(.bento/.b-card) ·
      SVG 시각화(손익 구조 폭포수 · 투자 건강도 레이더 · 보유기간×수익률 산점도 · 비중 도넛 · 비교 막대) ·
      원금 vs 자산 추이(과거 5년 파란 자산선·기간 칩·툴팁) · 연도별 회전액/배당 차트 스위치 ·
      매매·배당 2열 워크스페이스·네이버/자가점검 UI 복원(산/판 이유 칩·확신도·4문항·규율점수) ·
      삭제 잠금(평소 삭제 버튼 0개 → 관리자 모드 ON일 때만) ·
      메타인지 랩 3개 집중 렌즈(.lens-tabs: 핵심 진단 / 손가락·교체 검증 / 자본·업종·히트맵) ·
      드릴다운 모달 · [ⓘ 기준] → 분석 기준 안내 시트 · 스팩 제외 토글 · 시뮬레이터 슬라이더 연동 ·
      v5.1: 현재 보유 종목 위험도 스캔(.risk-list/.risk-row · [보기] 타임라인 점프) ·
            연도별 실력 진화(.evo-tbl) & 5년 MDD 언더워터 차트 · 전 종목 통합 마스터 테이블(.mt-tbl · 검색 · 정렬 · 현역/졸업 탭) ·
      콘솔 오류 0건 · sw 캐시 v21.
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

    # ---- 탭 명칭 (v5.0) ----
    tab_text = await page.inner_text("#tabbar")
    ok(f"{tag}: 탭명 조종석·매매·배당·메타인지 랩·시뮬레이터",
       all(x in tab_text for x in ["조종석", "매매·배당", "메타인지 랩", "시뮬레이터"]), tab_text.replace("\n", " "))

    # ---- 탭 1: 조종석 ----
    t1 = await page.inner_text("#scoreRoot")
    ok(f"{tag}: 조종석 렌더", "투자 조종석" in t1 and "누적 순수익" in t1)
    ok(f"{tag}: 고수매칭 탭 제거", "고수매칭" not in t1)
    ok(f"{tag}: 벤토 그리드(.bento · .b-card)",
       await page.locator("#scoreRoot .bento").count() == 1 and await page.locator("#scoreRoot .b-card").count() >= 5,
       (await page.locator("#scoreRoot .bento").count(), await page.locator("#scoreRoot .b-card").count()))
    ok(f"{tag}: SVG 손익 구조 폭포수", await page.locator('#scoreRoot svg[aria-label="손익 구조 폭포수 차트"]').count() == 1)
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

    # ---- 글로벌 손익 기준 스위치 (#globalScoreMode) ----
    gm = await page.inner_text("#globalScoreMode")
    ok(f"{tag}: 글로벌 스위치(앱 표시 / 실측 보정)", "앱 표시" in gm and "실측 보정" in gm and await page.locator("#globalScoreMode button").count() == 2, gm.replace("\n", " "))
    await page.click('#globalScoreMode button[data-gmode="adjusted"]')
    await page.wait_for_timeout(200)
    t1adj = await page.inner_text("#scoreRoot")
    ok(f"{tag}: 글로벌 실측 보정 전환", "실측 보정 누적 순수익" in t1adj and "실측 보정 기준" in t1adj and "on" in await page.get_attribute('#globalScoreMode button[data-gmode="adjusted"]', "class"))
    await page.click('#globalScoreMode button[data-gmode="app"]')
    await page.wait_for_timeout(200)
    ok(f"{tag}: 글로벌 앱 표시 복귀", "앱 표시 누적 순수익" in await page.inner_text("#scoreRoot"))

    # ---- 연도별 흐름 차트 스위치 ----
    await page.click('#scoreChartSeg button[data-ctab="div"]')
    await page.wait_for_timeout(200)
    t1div = await page.inner_text("#scoreRoot")
    ok(f"{tag}: 연도별 배당·세금 차트 전환",
       await page.locator('#scoreRoot svg[aria-label="연도별 세후 배당 막대그래프"]').count() == 1 and "세후 누적" in t1div)
    await page.click('#scoreChartSeg button[data-ctab="turnover"]')
    await page.wait_for_timeout(200)
    ok(f"{tag}: 연도별 회전액 차트 복귀", await page.locator('#scoreRoot svg[aria-label="연도별 매매 회전액 막대그래프"]').count() == 1)
    ok(f"{tag}: 나무증권 실측 교차검증 카드", "증권사(나무증권) 실측 교차검증" in t1)

    # ---- v5.1: 현재 보유 종목 위험도 스캔 (조종석 Row 3 좌측) ----
    dpv = await page.evaluate("() => { var dp = window.__snView.deep; return { risks: dp.holdingRisks.length, firstCode: (dp.holdingRisks[0]||{}).code || '' }; }")
    ok(f"{tag}: 현재 보유 종목 위험도 스캔 (.risk-list/.risk-row)",
       await page.locator("#scoreRoot .risk-list").count() == 1
       and await page.locator("#scoreRoot .risk-row").count() == min(dpv["risks"], 4)
       and "현재 보유 종목 위험도 스캔" in t1 and dpv["risks"] > 0 and "종목 주의" in t1
       and await page.locator("#scoreRoot .risk-row .rpill").count() >= 1,
       (dpv, await page.locator("#scoreRoot .risk-row").count()))
    await page.click("#scoreRoot .risk-row .disc-go")
    await page.wait_for_timeout(300)
    ok(f"{tag}: 위험 종목 [보기] → 매매·배당 타임라인 점프",
       "매매·배당" in await page.inner_text("#tabbar button.on") and await page.input_value("#tlSelect") == dpv["firstCode"],
       (await page.inner_text("#tabbar button.on"), await page.input_value("#tlSelect") if await page.locator("#tlSelect").count() else ""))
    await page.click('#tabbar button[data-view="score"]')
    await page.wait_for_timeout(250)

    # ---- 탭 2: 매매·배당 ----
    await page.click('#tabbar button[data-view="records"]')
    await page.wait_for_timeout(250)
    t2 = await page.inner_text("#recordsRoot")
    ok(f"{tag}: 매매·배당 기록 탭", "매매·배당 기록" in t2 and "종목별 타임라인" in t2 and await page.locator("#tlSelect option").count() >= 1)
    ok(f"{tag}: 2열 워크스페이스(.split-ws)", await page.locator("#recordsRoot .split-ws").count() == 1)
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

    # ---- 탭 3: 메타인지 랩 (v5.0 3개 집중 렌즈) ----
    await page.click('#tabbar button[data-view="mirror"]')
    await page.wait_for_timeout(250)
    t3 = await page.inner_text("#mirrorRoot")
    ok(f"{tag}: 메타인지 랩 렌더", "메타인지 랩" in t3 and "5년 데이터를 차트와 패턴으로 해부합니다" in t3)
    ok(f"{tag}: 3개 집중 렌즈(.lens-tabs)",
       await page.locator("#mirrorRoot .lens-tabs").count() == 1 and await page.locator("#mirrorLensSeg button").count() == 3
       and all(x in t3 for x in ["핵심 진단", "손가락·교체 검증", "자본·업종·히트맵"]),
       (await page.locator("#mirrorLensSeg button").count(), t3[:120].replace("\n", " ")))
    ok(f"{tag}: 핵심 진단 — 벤토 카드·헌법",
       await page.locator("#mirrorRoot .bento").count() == 1 and await page.locator("#mirrorRoot .b-card").count() == 5
       and "4축 투자 건강도" in t3 and "자동 생성 투자 헌법" in t3 and await page.locator("#mirrorRoot .m-rules .m-rule").count() >= 1)
    ev = await page.evaluate("() => { var dp = window.__snView.deep; return { evoN: (dp.yearlyEvo||[]).length, evoYears: (dp.yearlyEvo||[]).map(function(y){ return y.year; }), maxDd: dp.mdd.maxDdPct, seriesN: (dp.mdd.series||[]).length }; }")
    evo_head = await page.inner_text("#mirrorRoot .evo-tbl thead")
    ok(f"{tag}: 연도별 실력 진화 표 (.evo-tbl)",
       await page.locator("#mirrorRoot .evo-tbl").count() == 1 and await page.locator("#mirrorRoot .evo-tbl tbody tr").count() == ev["evoN"]
       and ev["evoN"] >= 2 and all(k in evo_head for k in ["연도", "거래", "승률", "평균보유", "FIFO 실현", "세후배당"])
       and f"{ev['evoYears'][-1]}년" in await page.inner_text("#mirrorRoot .evo-tbl") and "연도별 실력 진화" in t3, (ev, evo_head.replace("\n", " ")))
    uw = page.locator('#mirrorRoot svg[aria-label="5년 최대 낙폭 언더워터 차트"]')
    uw_d = await uw.locator("path").last.get_attribute("d") if await uw.count() else ""
    ok(f"{tag}: 5년 MDD 최대 낙폭 · 언더워터 차트",
       await uw.count() == 1 and ev["seriesN"] >= 2 and bool(uw_d) and uw_d.count("L") > 50
       and "최대 낙폭 " in t3 and "(최대 낙폭 MDD)" in t3 and "고점 " in t3 and "저점 " in t3,
       (ev, (uw_d or "")[:40]))
    ok(f"{tag}: 핵심 진단 — SVG 레이더·산점도·비교바",
       await page.locator('#mirrorRoot svg[aria-label="투자 건강도 레이더 차트"]').count() == 1
       and await page.locator('#mirrorRoot svg[aria-label="보유기간 대 수익률 산점도"]').count() == 1
       and await page.locator('#mirrorRoot svg[aria-label="비교 막대 차트"]').count() == 1
       and await page.locator("#mirrorRoot .sc-pt").count() >= 1,
       (await page.locator("#mirrorRoot svg").count(), await page.locator("#mirrorRoot .sc-pt").count()))
    ok(f"{tag}: 산점도 툴팁", await page.evaluate("() => !!window.__scLots && window.__scLots.length > 0 && (function(){ var p=document.querySelector('#scSvg .sc-pt'); if(!p) return false; p.dispatchEvent(new PointerEvent('pointerover',{bubbles:true})); return document.getElementById('scTip').classList.contains('on'); })()"))

    sc = await page.evaluate("() => window.__snView.deep.scope")
    d_badge = f"상세 {sc['detailStocks']}종목 FIFO"
    t_badge = f"전체 {sc['realizedStocks']}종목"
    ok(f"{tag}: ⓘ 기준 버튼", await page.locator("#btnScopeInfo").count() == 1 and "ⓘ 기준" in await page.inner_text("#btnScopeInfo"))
    await page.click("#btnScopeInfo")
    await page.wait_for_timeout(200)
    sheet_title = await page.inner_text("#sheetTitle")
    sheet_body = await page.inner_text("#sheetBody")
    ok(f"{tag}: 분석 기준 안내 시트 열림", "open" in await page.get_attribute("#modal", "class") and sheet_title == "분석 기준 안내" and d_badge in sheet_body and t_badge in sheet_body and "업종" in sheet_body, (sheet_title, d_badge, t_badge))
    await page.click("#btnScopeClose")
    await page.wait_for_timeout(150)
    ok(f"{tag}: 분석 기준 시트 닫기", "open" not in await page.get_attribute("#modal", "class"))

    sp = await page.inner_text("#btnSpacToggle")
    await page.click("#btnSpacToggle")
    await page.wait_for_timeout(250)
    sp2 = await page.inner_text("#btnSpacToggle")
    ok(f"{tag}: 스팩 제외 토글", "스팩 제외" in sp and "스팩 포함" in sp2, (sp, sp2))
    await page.click("#btnSpacToggle")
    await page.wait_for_timeout(250)
    ok(f"{tag}: 스팩 토글 복원", "스팩 제외" in await page.inner_text("#btnSpacToggle"))

    ok(f"{tag}: 핵심 진단 NaN/undefined 없음", not any(w in t3 for w in ["NaN", "undefined", "Infinity"]))
    ov = await page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    ok(f"{tag}: 핵심 진단 가로 넘침 없음", ov <= 1, ov)

    # 렌즈 2: 손가락·교체 검증
    await page.click('#mirrorLensSeg button[data-lens="skill"]')
    await page.wait_for_timeout(250)
    t3s = await page.inner_text("#mirrorRoot")
    ok(f"{tag}: 렌즈 손가락·교체 검증 내용",
       all(k in t3s for k in ['"가만히 뒀더라면" 대결', "교체매매 (자본 재배치)", "대박 직후 & 손절 직후 멘탈", "물타기 vs 불타기 & 정찰병 매도", "정찰병(1~2주) 매도 방어율"]),
       [k for k in ['"가만히 뒀더라면" 대결', "교체매매 (자본 재배치)", "대박 직후 & 손절 직후 멘탈", "물타기 vs 불타기 & 정찰병 매도"] if k not in t3s])
    ok(f"{tag}: 렌즈 손가락·교체 검증 b-card·vbars·split-bar",
       await page.locator("#mirrorRoot .b-card").count() == 4 and await page.locator("#mirrorRoot .vbars").count() >= 2 and await page.locator("#mirrorRoot .split-bar").count() >= 1)
    await page.click("#btnDrillBh")
    await page.wait_for_timeout(200)
    ok(f"{tag}: Buy&Hold 드릴다운 시트", "open" in await page.get_attribute("#modal", "class") and await page.inner_text("#sheetTitle") == "Buy & Hold 대결 전체 종목" and await page.locator("#sheetBody .m-item").count() >= 1)
    await page.click("#btnDrillClose")
    await page.wait_for_timeout(150)
    ok(f"{tag}: 드릴다운 시트 닫기", "open" not in await page.get_attribute("#modal", "class"))
    ok(f"{tag}: 손가락·교체 검증 NaN/undefined 없음", not any(w in t3s for w in ["NaN", "undefined", "Infinity"]))
    ov = await page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    ok(f"{tag}: 손가락·교체 검증 가로 넘침 없음", ov <= 1, ov)

    # 렌즈 3: 자본·업종·히트맵
    await page.click('#mirrorLensSeg button[data-lens="capital"]')
    await page.wait_for_timeout(250)
    t3c = await page.inner_text("#mirrorRoot")
    ok(f"{tag}: 렌즈 자본·업종 내용",
       all(k in t3c for k in ["원금 쏠림 & 실질 분산도", "보유기간 × 베팅크기 히트맵", "업종별 누적 총손익", "전 종목 통합 마스터 테이블"]),
       [k for k in ["원금 쏠림 & 실질 분산도", "보유기간 × 베팅크기 히트맵", "업종별 누적 총손익", "전 종목 통합 마스터 테이블"] if k not in t3c])
    ok(f"{tag}: 렌즈 자본·업종 b-card·히트맵·도넛·마스터 테이블",
       await page.locator("#mirrorRoot .b-card").count() == 4 and await page.locator("#mirrorRoot .hm-table").count() == 1
       and await page.locator('#mirrorRoot svg[aria-label="비중 도넛 차트"]').count() == 1
       and await page.locator("#mirrorRoot .mt-tbl").count() == 1 and await page.locator("#mtBody tr").count() >= 1
       and await page.locator("#mtSearch").count() == 1 and await page.locator("#mtSeg button").count() == 3)

    # ---- v5.1: 전 종목 통합 마스터 테이블 (검색 · 정렬 · 현역/졸업 탭) ----
    msd = await page.evaluate("() => { var a = window.__snView.deep.masterStocks || []; var byP = a.slice().sort(function(x, y){ return (y.principal||0) - (x.principal||0); }); return { n: a.length, hold: a.filter(function(x){ return x.isHolding; }).length, grad: a.filter(function(x){ return !x.isHolding; }).length, maxName: byP[0] ? byP[0].name : '' }; }")
    seg_txt = (await page.inner_text("#mtSeg")).replace("\n", " ")
    heads = await page.locator("#mirrorRoot .mt-tbl thead th").count()
    ok(f"{tag}: 마스터 테이블 헤더·탭(전체·현역·졸업)·건수 표시",
       heads == 7 and all(k in seg_txt for k in ["전체", f"현역({msd['hold']})", f"졸업({msd['grad']})"])
       and await page.locator("#mtBody tr").count() == min(msd["n"], 30) and f"{msd['n']}종목 중" in await page.inner_text("#mtCount")
       and await page.locator("#mtBody .mt-badge").count() >= 1, (heads, seg_txt, await page.inner_text("#mtCount")))
    await page.click('#mtSeg button[data-mtab="hold"]')
    await page.wait_for_timeout(200)
    hold_rows = await page.locator("#mtBody tr").count()
    hold_txt = await page.inner_text("#mtBody")
    ok(f"{tag}: 마스터 테이블 현역 탭", hold_rows == min(msd["hold"], 30) and "현역" in hold_txt and "졸업" not in hold_txt, (hold_rows, msd["hold"]))
    await page.click('#mtSeg button[data-mtab="grad"]')
    await page.wait_for_timeout(200)
    grad_rows = await page.locator("#mtBody tr").count()
    grad_txt = await page.inner_text("#mtBody")
    ok(f"{tag}: 마스터 테이블 졸업 탭", grad_rows == min(msd["grad"], 30) and (("졸업" in grad_txt and "현역" not in grad_txt) if msd["grad"] else True), (grad_rows, msd["grad"]))
    await page.click('#mtSeg button[data-mtab="all"]')
    await page.wait_for_timeout(200)
    await page.fill("#mtSearch", "데모조선")
    await page.wait_for_timeout(250)
    mt_s = await page.inner_text("#mtBody")
    mt_names = await page.eval_on_selector_all("#mtBody tr .mt-name", "els => els.map(e => e.textContent)")
    ok(f"{tag}: 마스터 테이블 종목명 검색 동작", len(mt_names) >= 1 and all("데모조선" in x for x in mt_names) and "데모조선" in mt_s and "1종목 중" in await page.inner_text("#mtCount"), (mt_names, await page.inner_text("#mtCount")))
    await page.fill("#mtSearch", "")
    await page.wait_for_timeout(150)
    await page.click('#mirrorRoot .mt-tbl th[data-msort="principal"]')
    await page.wait_for_timeout(200)
    th_desc = await page.inner_text('#mirrorRoot .mt-tbl th[data-msort="principal"]')
    first_desc = await page.locator("#mtBody tr .mt-name").first.inner_text()
    ok(f"{tag}: 마스터 테이블 컬럼 정렬(원금 내림차순)",
       "on" in await page.get_attribute('#mirrorRoot .mt-tbl th[data-msort="principal"]', "class") and "↓" in th_desc and msd["maxName"] in first_desc, (th_desc, first_desc))
    await page.click('#mirrorRoot .mt-tbl th[data-msort="principal"]')
    await page.wait_for_timeout(200)
    th_asc = await page.inner_text('#mirrorRoot .mt-tbl th[data-msort="principal"]')
    first_asc = await page.locator("#mtBody tr .mt-name").first.inner_text()
    ok(f"{tag}: 마스터 테이블 컬럼 재클릭 정렬 반전(오름차순)", "↑" in th_asc and first_asc != first_desc, (th_asc, first_asc))
    ok(f"{tag}: 자본·업종 NaN/undefined 없음", not any(w in t3c for w in ["NaN", "undefined", "Infinity"]))
    ov = await page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    ok(f"{tag}: 자본·업종 가로 넘침 없음", ov <= 1, ov)

    # ---- 탭 4: 시뮬레이터 ----
    await page.click('#tabbar button[data-view="sim"]')
    await page.wait_for_timeout(250)
    t4 = await page.inner_text("#simRoot")
    ok(f"{tag}: 시뮬레이터 벤토 카드", "시뮬레이터" in t4 and await page.locator("#simRoot .bento").count() == 1 and await page.locator("#simRoot .b-card").count() == 3 and await page.locator("#simSelect").count() == 1)
    before = await page.inner_text("#targetResult")
    await page.evaluate("() => { const s=document.querySelector('#simSlider'); s.value = Math.round(Number(s.max)*0.2); s.dispatchEvent(new Event('input',{bubbles:true})); }")
    await page.wait_for_timeout(200)
    ok(f"{tag}: 추가매수→목표가 연동", before != await page.inner_text("#targetResult") and "추가매수 +" in await page.inner_text("#targetAddBadge"))
    await page.click('#targetPresets .preset[data-pct="25"]')
    await page.fill("#simTarget", "12345")
    await page.dispatch_event("#simTarget", "input")
    await page.wait_for_timeout(120)
    ok(f"{tag}: 직접 입력 시 프리셋 해제", "on" not in await page.get_attribute('#targetPresets .preset[data-pct="25"]', "class"))
    ok(f"{tag}: 전체 가로 넘침 없음", await page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 1)
    ok(f"{tag}: 콘솔 오류 0건", len(errs) == 0, errs[:3])


async def main():
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 430, "height": 932}, locale="ko-KR")
        page = await ctx.new_page()
        await check(page, LOCAL, "로컬")
        sw_local = await page.evaluate("async () => (await (await fetch('sw.js', {cache:'no-store'})).text()).match(/stock-note-v\\d+/)?.[0]")
        ok("로컬: sw 캐시 v21", sw_local == "stock-note-v21", sw_local)
        if "--live" in sys.argv:
            sw = await page.evaluate("async () => (await (await fetch('sw.js', {cache:'no-store'})).text()).match(/stock-note-v\\d+/)?.[0]")
            ok("live: sw 캐시 v21", sw == "stock-note-v21", sw)
            page2 = await ctx.new_page()
            await check(page2, LIVE, "라이브")
        await b.close()
    for n, c, e in STEPS:
        print(("PASS " if c else "FAIL ") + n + ((" :: " + e) if (not c and e) else ""))
    print(f"\n{len(STEPS)}개 중 {len(STEPS) - len(FE)}개 통과 · 실패 {len(FE)}개")
    sys.exit(1 if FE else 0)


if __name__ == "__main__":
    asyncio.run(main())
