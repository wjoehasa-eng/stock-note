"""v2.3.1 매도 수량 안전장치 검증 — 로컬 서버 + Playwright/Chromium (390×844)
    python3 work/_audit/stock-note/test/sell_guard_check.py
    스크린샷: downloads/stock-note-v1/sell-guard-*.png

  확인하는 것
   ① 예수금 1,000만 원에서 10주(주당 100만 원) 매수 → 예수금 0원
   ② 100주 매도 시도 → 저장이 막히고 "보유 수량(10주)보다 많이 매도할 수 없어요." 안내
   ③ 10주를 +1%(주당 101만 원)에 매도 → 예수금 1,010만 원 · 총자산 1,010만 원 · +1.0%
   ④ 이미 잘못 저장된(보유보다 많은 매도) 기록도 계산은 보유분까지만 (예수금이 부풀지 않음)
"""
import asyncio, threading, functools, re, json, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.async_api import async_playwright

ROOT = "/workspace/work/_audit/stock-note"
PORT = 8811
OUT = "/workspace/downloads/stock-note-v1"
KEY = "stocknote.data.v1"

fails = []


def check(label, ok, got=None):
    print(("  OK  " if ok else "  FAIL") + " " + label + ("" if got is None else "  → " + str(got)))
    if not ok:
        fails.append(label)


class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def serve():
    h = functools.partial(Q, directory=ROOT)
    threading.Thread(target=lambda: ThreadingHTTPServer(("127.0.0.1", PORT), h).serve_forever(), daemon=True).start()


def data(principal=10000000, trades=None):
    return {"settings": {"principal": principal, "loanBase": 0},
            "trades": trades or [], "prices": {}, "curve": [], "dividends": [], "gurus": []}


def trade(tid, date, side, qty, price, name="삼성전자"):
    return {"id": tid, "date": date, "name": name, "side": side, "qty": qty, "price": price,
            "funding": "cash", "reasons": [], "mood": "보통", "horizon": "중기", "rule": "", "memo": ""}


def num_of(txt):
    m = re.search(r"([\d,]+)원", txt or "")
    return int(m.group(1).replace(",", "")) if m else None


async def open_with(pg, base, payload):
    await pg.add_init_script("try{localStorage.setItem(%s, %s);}catch(e){}"
                             % (json.dumps(KEY), json.dumps(json.dumps(payload))))
    await pg.goto(base, wait_until="load")
    await pg.wait_for_timeout(900)


async def go(pg, view):
    await pg.click('#tabbar button[data-view="%s"]' % view)
    await pg.wait_for_timeout(250)


async def fill_trade(pg, side, name, qty, price):
    await go(pg, "trades")
    await pg.click("#btnAddTrade"); await pg.wait_for_timeout(300)
    await pg.click('#segSide button[data-side="%s"]' % side); await pg.wait_for_timeout(150)
    await pg.fill("#fName", name); await pg.wait_for_timeout(200)
    if qty is not None: await pg.fill("#fQty", str(qty))
    if price is not None: await pg.fill("#fPrice", str(price))
    await pg.wait_for_timeout(150)


async def close_sheet(pg):
    await pg.click("#sheetClose"); await pg.wait_for_timeout(300)


async def main():
    serve()
    base = f"http://127.0.0.1:{PORT}/index.html"
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                  color_scheme="light", locale="ko-KR")
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)

        # ① 매수
        print("\n[①] 예수금 1,000만 원 · 10주 매수(주당 100만 원)")
        await open_with(pg, base, data())
        check("앱 버전 v2.3.1 표시", "v2.3.1" in (await pg.text_content("body")))
        check("시작 총자산 10,000,000원", num_of(await pg.text_content("#sumAssets")) == 10000000,
              await pg.text_content("#sumAssets"))
        await fill_trade(pg, "buy", "삼성전자", 10, 1000000)
        await pg.click("#btnSaveTrade"); await pg.wait_for_timeout(500)
        await go(pg, "home")
        mini = (await pg.text_content("#sumMini")).replace("\n", " ").replace(" ", "")
        check("매수 후 예수금 0원", "예수금0원" in mini, mini)
        check("매수 후 총자산 10,000,000원", num_of(await pg.text_content("#sumAssets")) == 10000000,
              await pg.text_content("#sumAssets"))
        await pg.screenshot(path=f"{OUT}/sell-guard-01-after-buy.png")

        # ② 100주 매도 시도
        print("\n[②] 100주 매도 시도 → 차단")
        await fill_trade(pg, "sell", "삼성전자", None, None)
        lbl = await pg.inner_text("#lblQty")
        check("수량 라벨에 보유 수량 표시", "보유 10주" in lbl, lbl)
        await pg.fill("#fQty", "100"); await pg.fill("#fPrice", "1000000"); await pg.wait_for_timeout(150)
        await pg.screenshot(path=f"{OUT}/sell-guard-02-oversell-filled.png")
        await pg.click("#btnSaveTrade"); await pg.wait_for_timeout(400)
        msg = (await pg.inner_text("#formMsg")).strip()
        check("차단 안내 문구", msg == "보유 수량(10주)보다 많이 매도할 수 없어요.", msg)
        cls = await pg.get_attribute("#modal", "class") or ""
        check("입력 창이 닫히지 않음", "on" in cls, cls)
        await pg.screenshot(path=f"{OUT}/sell-guard-03-blocked.png")
        await close_sheet(pg)
        await go(pg, "trades")
        cnt = await pg.text_content("#tradeCount")
        check("차단된 기록은 저장되지 않음 (매도 0건)", "매도 0" in cnt, cnt)

        # ③ 10주 +1% 매도
        print("\n[③] 10주를 +1%(주당 101만 원)에 매도")
        await fill_trade(pg, "sell", "삼성전자", 10, 1010000)
        await pg.click("#btnSaveTrade"); await pg.wait_for_timeout(500)
        await go(pg, "home")
        check("매도 후 총자산 10,100,000원", num_of(await pg.text_content("#sumAssets")) == 10100000,
              await pg.text_content("#sumAssets"))
        profit = (await pg.text_content("#heroProfit")).strip()
        rate = (await pg.text_content("#heroRate")).strip()
        check("수익 +100,000원", profit.startswith("+") and num_of(profit) == 100000, profit)
        check("수익률 +1.0%", rate == "+1.0%", rate)
        await pg.screenshot(path=f"{OUT}/sell-guard-04-after-sell.png")

        await go(pg, "trades")
        tl = await pg.text_content("#timeline")
        check("정상 기록에는 초과 경고 없음", "보다 많은" not in tl)
        await pg.screenshot(path=f"{OUT}/sell-guard-05-trades.png")

        # ④ 이미 잘못 저장된 기록 (예전 데이터) — 계산은 보유분까지만
        print("\n[④] 예전에 잘못 저장된 100주 매도 기록 → 계산은 보유 10주까지만")
        pg2 = await ctx.new_page()
        pg2.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg2.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        await open_with(pg2, base, data(trades=[trade("b1", "2026-11-01", "buy", 10, 1000000),
                                               trade("s1", "2026-11-02", "sell", 100, 1000000)]))
        assets = num_of(await pg2.text_content("#sumAssets"))
        mini2 = (await pg2.text_content("#sumMini")).replace("\n", " ").replace(" ", "")
        check("총자산이 부풀지 않음 (10,000,000원)", assets == 10000000, assets)
        check("예수금이 부풀지 않음 (10,000,000원)", "예수금10,000,000원" in mini2, mini2)
        await go(pg2, "trades")
        tl2 = await pg2.text_content("#timeline")
        check("잘못된 기록 카드에 안내", "보유 10주보다 많은 100주" in tl2, (tl2 or "")[:120])
        await pg2.screenshot(path=f"{OUT}/sell-guard-06-legacy-oversell.png")

        # ④-b 그 기록을 고치려 할 때도 차단 (수량을 그대로 두고 저장하면 막힘)
        await pg2.click('.tcard[data-id="s1"] .tc-amt'); await pg2.wait_for_timeout(400)
        await pg2.click("#btnSaveTrade"); await pg2.wait_for_timeout(400)
        msg2 = (await pg2.inner_text("#formMsg")).strip()
        check("잘못된 기록 수정 저장도 차단", msg2 == "보유 수량(10주)보다 많이 매도할 수 없어요.", msg2)
        # 수량을 10주로 고치면 저장된다
        await pg2.fill("#fQty", "10"); await pg2.wait_for_timeout(150)
        await pg2.click("#btnSaveTrade"); await pg2.wait_for_timeout(450)
        cls2 = await pg2.get_attribute("#modal", "class") or ""
        check("보유 수량으로 고치면 저장됨", "on" not in cls2, cls2)
        await go(pg2, "trades")
        tl3 = await pg2.text_content("#timeline")
        check("고친 뒤 경고 사라짐", "보다 많은" not in tl3)
        await pg2.screenshot(path=f"{OUT}/sell-guard-07-fixed.png")

        print("\n콘솔 에러:", errs if errs else "없음")
        check("콘솔 에러 0", len(errs) == 0, errs[:3])
        await b.close()

    print("\n결과:", "전부 통과" if not fails else ("실패 %d건 — %s" % (len(fails), fails)))
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
