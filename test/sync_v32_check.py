"""v3.2 ↔ Code.gs v1.6.0 시트 동기화 시험 (Playwright).

확인하는 것 — 실제 앱(index.html)과 실제 백엔드(apps-script/Code.gs)를 브라우저에서 그대로 돌립니다.
  S1. 기기 A: v3.1 기록(확신도·체크·규율점수·원장·기실현·트리거)을 그대로 저장 → 시트 열에 실제로 들어갔는지 확인
  S2. 새 기기: 시트만 있는 새 브라우저에서 열기 → 모두 복원되는지(같은 값·같은 UI)
  S3. 옛 v1.5 시트(13열): 읽기·저장이 오류 없이 되고, 머리글 뒤에만 열이 붙고 옛 데이터가 살아 있는지
  S4. 라이브: gh-pages 에 v3.2 / sw 캐시 v14 / Code.gs v1.6.0 이 올라갔는지

    python3 test/sync_v32_check.py            # S1~S3 (로컬)
    python3 test/sync_v32_check.py --live     # + S4 (배포 뒤)
"""
import asyncio
import base64
import functools
import json
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("STOCKNOTE_PORT", "8796"))
BASE = f"http://127.0.0.1:{PORT}/"
MOCK = "https://mock.local/exec"
LIVE = "https://wjoehasa-eng.github.io/stock-note/"

FE = []          # 실패 목록
STEPS = []       # (이름, 통과, 비고)


def ok(name, cond, extra=""):
    STEPS.append((name, bool(cond), extra if extra is None else str(extra)))
    if not cond:
        FE.append(f"{name} :: {extra}")


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def handle_error(self, request, client_address):
        pass


def serve():
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


def b64url(s):
    return base64.urlsafe_b64encode(s.encode("utf-8")).decode("ascii").rstrip("=")


DEVICE_A = {
    "settings": {"principal": 12000000, "loanBase": 0, "maintenanceRatio": 140, "concWarn": 30,
                 "concDanger": 45, "priorRealized": 780000, "priorDiv": 120000},
    "prices": {"삼성전자": 76000, "KB금융": 89000},
    "sectors": {"삼성전자": "반도체"},
    "customReasons": {"buy": [], "sell": [], "div": []},
    "priceAt": "",
    "cashflows": [
        {"id": "cf1", "date": "2026-01-05", "type": "in", "amount": 10000000, "memo": "초기 투자금"},
        {"id": "cf2", "date": "2026-05-02", "type": "out", "amount": 500000, "memo": "생활비 인출"},
    ],
    "trades": [
        {"id": "t1", "date": "2026-05-12", "name": "삼성전자", "side": "buy", "qty": 20, "price": 68000,
         "prin": False, "funding": "cash", "reasons": ["저평가(PER·PBR)"], "mood": "보통", "horizon": "장기",
         "rule": "+18%", "memo": "분할 1차", "confidence": 4, "checks": [True, True, False, True],
         "disciplineScore": 75},
        {"id": "t2", "date": "2026-06-02", "name": "KB금융", "side": "buy", "qty": 10, "price": 77000,
         "prin": False, "funding": "cash", "reasons": ["배당 매력"], "mood": "공포", "horizon": "장기",
         "rule": "", "memo": "", "confidence": 2, "checks": [False, False, False, False],
         "disciplineScore": 0},
    ],
    "dividends": [],
    "gurus": [
        {"id": "g1", "author": "내 원칙", "src": "2026-09-15 복기 노트", "url": "https://example.com/rule",
         "title": "수익화 직후 재매수 금지", "tags": ["불안·조급(FOMO)"],
         "triggers": ["과열 매수", "추격매수"], "points": ["1주일 냉각", "평단만 높인다"],
         "excerpt": "삼성전자를 재매수했다가 물린 경험."},
    ],
    "curve": [],
}


async def new_page(browser, mock_js, seed=None, legacy=False):
    ctx = await browser.new_context(viewport={"width": 420, "height": 900})
    pg = await ctx.new_page()
    pg.on("pageerror", lambda e: FE.append(f"[pageerror] {e}"))
    if seed is not None:
        await pg.add_init_script("window.__SN_SEED = " + json.dumps(seed, ensure_ascii=False) + ";")
    boot = mock_js
    if legacy:
        boot += "\n;(function(){ window.__SN_MOCK.seedLegacy(); })();"
    elif seed is not None:
        boot += "\n;(function(){ if (window.__SN_SEED) window.__SN_MOCK.import(window.__SN_SEED); })();"
    await pg.add_init_script(boot)

    async def handler(route):
        req = route.request
        info = {"method": req.method, "url": req.url, "body": req.post_data or ""}
        last = None
        for _ in range(8):
            try:
                res = await pg.evaluate("(r) => window.__SN_MOCK.handle(r)", info)
                await route.fulfill(status=200, body=res["body"],
                                    headers={"content-type": res["type"] + "; charset=utf-8"})
                return
            except Exception as e:      # 페이지가 아직 준비되지 않은 순간
                last = e
                await asyncio.sleep(0.1)
        await route.fulfill(status=500, body="/* mock error: %s */" % last)

    await pg.route("https://mock.local/**", handler)
    return ctx, pg


async def local_state(pg):
    raw = await pg.evaluate("localStorage.getItem('stocknote.data.v1')")
    return json.loads(raw) if raw else None


async def sheet(pg, name):
    return await pg.evaluate("(n) => window.__SN_MOCK.sheet(n)", name)


async def save_prior(pg, value):
    """설정/보정 시트에서 값을 바꿔 저장 → 앱이 시트로 보내는 실제 경로를 탑니다."""
    await pg.click("#btnAdjustProfit")
    await pg.wait_for_timeout(250)
    await pg.fill("#adjReal", str(value))
    await pg.click("#btnSaveAdj")
    await pg.wait_for_timeout(2600)      # 900ms 디바운스 + 왕복 + 시세 동기화


async def main():
    serve()
    code = open(os.path.join(ROOT, "apps-script", "Code.gs"), encoding="utf-8").read()
    mock_js = open(os.path.join(ROOT, "test", "mock_gs.js"), encoding="utf-8").read()
    mock_js = mock_js.replace("__CODE_GS_SRC__", json.dumps(code, ensure_ascii=False))

    do_live = "--live" in sys.argv
    dump = None

    async with async_playwright() as p:
        browser = await p.chromium.launch()

        # ---------------------------------------------------------------- S1. 기기 A → 시트
        ctx, pg = await new_page(browser, mock_js)
        await pg.goto(BASE + "index.html", wait_until="load")
        await pg.evaluate("""(d) => {
            localStorage.setItem('stocknote.data.v1', JSON.stringify(d));
            localStorage.setItem('stocknote.demo', '0');
            localStorage.setItem('stocknote.url', 'https://mock.local/exec');
        }""", DEVICE_A)
        await pg.reload(wait_until="load")
        await pg.wait_for_timeout(1200)
        st = await local_state(pg)
        ok("S1 시작 상태: 기록 2건이 v3.1 필드와 함께 있음",
           st and len(st["trades"]) == 2 and st["trades"][0]["disciplineScore"] == 75, json.dumps(st and st["trades"][0], ensure_ascii=False)[:200])

        await save_prior(pg, 1234567)
        st = await local_state(pg)
        ok("S1 저장 뒤 기기 상태: 기실현 1,234,567", st["settings"]["priorRealized"] == 1234567, st["settings"]["priorRealized"])

        trs = await sheet(pg, "매매기록")
        ok("S1 시트에 매매기록이 생김", trs and len(trs) >= 3, (len(trs) if trs else None))
        hdr = trs[0] if trs else []
        ok("S1 매매기록 머리글 16열(확신도·자가점검·규율점수)",
           len(hdr) >= 16 and hdr[13] == "확신도" and hdr[14] == "자가점검" and hdr[15] == "규율점수", hdr)
        row = next((r for r in trs[1:] if str(r[12]) == "t1"), None)
        ok("S1 확신도 4 · 자가점검 [T,T,F,T] · 규율 75 가 시트에",
           row and row[13] == 4 and str(row[14]) == "[true,true,false,true]" and row[15] == 75,
           row[13:16] if row else None)
        row2 = next((r for r in trs[1:] if str(r[12]) == "t2"), None)
        ok("S1 규율 0점도 그대로", row2 and row2[15] == 0, row2[13:16] if row2 else None)

        gs = await sheet(pg, "고수매칭")
        gh = gs[0] if gs else []
        ok("S1 아카이브 머리글 9열(트리거·발췌·링크)",
           len(gh) >= 9 and gh[6] == "트리거" and gh[7] == "발췌" and gh[8] == "링크", gh)
        ok("S1 트리거·발췌·링크가 시트에",
           gs and len(gs) > 1 and gs[1][6] == "과열 매수, 추격매수" and "재매수" in str(gs[1][7])
           and gs[1][8] == "https://example.com/rule", gs[1][6:9] if gs and len(gs) > 1 else None)

        ss_rows = await sheet(pg, "설정")
        by = {str(r[0]): r for r in (ss_rows or [])}
        ok("S1 설정: 기실현매도손익 1,234,567", by.get("기실현매도손익") and by["기실현매도손익"][1] == 1234567,
           by.get("기실현매도손익"))
        ok("S1 설정: 기존누적배당 120,000", by.get("기존누적배당") and by["기존누적배당"][1] == 120000,
           by.get("기존누적배당"))
        cf = json.loads(str(by["입출금원장"][1])) if by.get("입출금원장") else []
        ok("S1 설정: 입출금 원장 2건(입금/출금)",
           len(cf) == 2 and cf[0]["amount"] == 10000000 and cf[1]["type"] == "out", cf)

        dump = {}
        for name in ["매매기록", "고수매칭", "설정", "시세", "배당공시", "자산추이"]:
            rows = await sheet(pg, name)
            if rows:
                dump[name] = rows
        await ctx.close()

        # ---------------------------------------------------------------- S2. 새 기기 복원
        ctx, pg = await new_page(browser, mock_js, seed=dump)
        await pg.goto(BASE + "index.html#s=" + b64url(MOCK), wait_until="load")
        await pg.wait_for_timeout(1500)
        st = await local_state(pg)
        ok("S2 새 기기가 시트에서 기록을 받아옴", st and len(st["trades"]) == 2, len(st["trades"]) if st else None)
        t1 = next((t for t in (st or {}).get("trades", []) if t["id"] == "t1"), None)
        ok("S2 확신도 복원", t1 and t1["confidence"] == 4, t1 and t1.get("confidence"))
        ok("S2 자가점검 복원", t1 and t1["checks"] == [True, True, False, True], t1 and t1.get("checks"))
        ok("S2 규율점수 복원", t1 and t1["disciplineScore"] == 75, t1 and t1.get("disciplineScore"))
        t2 = next((t for t in (st or {}).get("trades", []) if t["id"] == "t2"), None)
        ok("S2 규율 0점 복원", t2 and t2["disciplineScore"] == 0, t2 and t2.get("disciplineScore"))
        ok("S2 입출금 원장 복원", st and len(st["cashflows"]) == 2 and st["cashflows"][0]["amount"] == 10000000,
           (st or {}).get("cashflows"))
        ok("S2 기실현·기존배당 복원", st and st["settings"]["priorRealized"] == 1234567
           and st["settings"]["priorDiv"] == 120000, (st or {}).get("settings"))
        g0 = ((st or {}).get("gurus") or [{}])[0]
        ok("S2 아카이브 트리거 복원", g0.get("triggers") == ["과열 매수", "추격매수"], g0.get("triggers"))
        ok("S2 아카이브 발췌·링크 복원", "재매수" in str(g0.get("excerpt")) and g0.get("url") == "https://example.com/rule",
           [g0.get("excerpt"), g0.get("url")])
        # 화면 확인
        await pg.click('#tabbar button[data-view="trades"]')
        await pg.wait_for_timeout(400)
        body = await pg.inner_text("#view-trades")
        ok("S2 화면에 규율 점수 표시", "규율 75점" in body, body[:80].replace("\n", " "))
        await pg.click('#tabbar button[data-view="home"]')
        await pg.wait_for_timeout(300)
        hero = await pg.inner_text("#heroProfit")
        ok("S2 홈 총 누적 수익이 0이 아님(기실현 보정 반영)", hero.strip() not in ("", "0원"), hero)
        await ctx.close()

        # ---------------------------------------------------------------- S3. 옛 v1.5 시트
        ctx, pg = await new_page(browser, mock_js, legacy=True)
        await pg.goto(BASE + "index.html#s=" + b64url(MOCK), wait_until="load")
        await pg.wait_for_timeout(1400)
        st = await local_state(pg)
        ok("S3 옛 시트에서 읽기 성공(기록 2건·메모 유지)",
           st and len(st["trades"]) == 2 and st["trades"][0]["memo"] == "옛 시트 기록",
           json.dumps((st or {}).get("trades"), ensure_ascii=False)[:180])
        ok("S3 옛 행은 새 키를 만들지 않음(기본값으로 읽힘)",
           st and st["trades"][0]["confidence"] == 3 and st["trades"][0]["checks"] is None,
           st and [st["trades"][0].get("confidence"), st["trades"][0].get("checks")])
        gs = await sheet(pg, "고수매칭")
        ok("S3 저장 전 옛 머리글 6열 그대로", gs and len(gs[0]) == 6, gs[0] if gs else None)

        await save_prior(pg, 300000)
        trs = await sheet(pg, "매매기록")
        hdr = trs[0] if trs else []
        ok("S3 저장하면 옛 머리글 뒤에 3열만 추가",
           len(hdr) == 16 and hdr[:13] == ["날짜", "종목명", "구분", "수량", "단가", "금액", "재원", "이유태그",
                                           "분위기", "목표기간", "매도조건", "메모", "ID"]
           and hdr[13:] == ["확신도", "자가점검", "규율점수"], hdr)
        ok("S3 옛 행 데이터 보존(메모·ID)", any(str(r[12]) == "o1" and r[11] == "옛 시트 기록" for r in trs[1:]),
           [r[11] for r in trs[1:]])
        gs = await sheet(pg, "고수매칭")
        ok("S3 고수매칭 머리글도 9열로 확장", gs and len(gs[0]) == 9 and gs[0][5] == "ID" and gs[0][6] == "트리거",
           gs[0] if gs else None)
        ss_rows = await sheet(pg, "설정")
        by = {str(r[0]): r for r in (ss_rows or [])}
        ok("S3 옛 설정(순수원금) 유지 + 기실현 추가",
           by.get("순수원금") and by["순수원금"][1] == 5000000 and by.get("기실현매도손익") and by["기실현매도손익"][1] == 300000,
           [by.get("순수원금"), by.get("기실현매도손익")])

        # 다시 새 기기로 읽어도 오류 없이 같은 값
        dump3 = {}
        for name in ["매매기록", "고수매칭", "설정"]:
            rows = await sheet(pg, name)
            if rows:
                dump3[name] = rows
        await ctx.close()

        ctx, pg = await new_page(browser, mock_js, seed=dump3)
        await pg.goto(BASE + "index.html#s=" + b64url(MOCK), wait_until="load")
        await pg.wait_for_timeout(1400)
        st = await local_state(pg)
        ok("S3 확장된 시트를 새 기기에서 읽기", st and len(st["trades"]) >= 1
           and any(t["id"] == "o1" and t["memo"] == "옛 시트 기록" for t in st["trades"])
           and st["settings"]["priorRealized"] == 300000,
           json.dumps((st or {}).get("trades"), ensure_ascii=False)[:160])
        await ctx.close()

        # ---------------------------------------------------------------- S4. 라이브 배포 확인
        if do_live:
            ctx = await browser.new_context(viewport={"width": 420, "height": 900})
            pg = await ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.goto(LIVE, wait_until="load")
            await pg.wait_for_timeout(1500)
            title = await pg.title()
            ok("S4 라이브 제목 v3.2", "v3.2" in title, title)
            ver = await pg.evaluate("""async () => {
                const t = await (await fetch('./index.html?ts=' + Date.now())).text();
                const m = t.match(/var APP_VERSION = '([^']+)'/);
                const sw = await (await fetch('./sw.js?ts=' + Date.now())).text();
                const c = sw.match(/const CACHE = '([^']+)'/);
                const gs = await (await fetch('./apps-script/Code.gs?ts=' + Date.now())).text();
                const v = gs.match(/BACKEND_VERSION = '([^']+)'/);
                return { app: m && m[1], cache: c && c[1], code: v && v[1],
                         cols: /'확신도', '자가점검', '규율점수'/.test(gs) };
            }""")
            ok("S4 라이브 index.html 이 3.2.0", ver.get("app") == "3.2.0", ver)
            ok("S4 라이브 sw 캐시 stock-note-v14", ver.get("cache") == "stock-note-v14", ver.get("cache"))
            ok("S4 라이브 Code.gs v1.6.0 + 새 열", ver.get("code") == "1.6.0" and ver.get("cols") is True, ver)
            ok("S4 라이브 화면 오류 없음", not errs, errs)
            await ctx.close()

        await browser.close()

    passed = sum(1 for s in STEPS if s[1])
    for name, good, extra in STEPS:
        print(("  OK   " if good else "  FAIL ") + name + ("" if good else f"  {extra}"))
    print(f"sync_v32_check: {passed}/{len(STEPS)} 통과")
    return 0 if passed == len(STEPS) and not FE else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
