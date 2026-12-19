"""주식노트 v4.0 시트 동기화 시험 (Playwright + Code.gs 목업, 개인정보 0%).

    python3 test/v4_sync_check.py

확인: #s= 연결 링크 · 새 기기에서 시트 불러오기(초기보유·배당공시·고수매칭 보존) ·
      새 매매/배당 입력 → 시트 저장(16열, 14~16열 비움) · 다른 새 기기로 복원.
"""
import asyncio, base64, functools, json, os, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.async_api import async_playwright

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.cache/pwlibs/root/usr/lib/x86_64-linux-gnu')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = int(os.environ.get('STOCKNOTE_PORT', '8795')); BASE = f'http://127.0.0.1:{PORT}/'
DEMO_PATH = os.path.join(os.path.dirname(os.path.dirname(ROOT)), 'downloads', 'invest_mirror_demo.json')
MOCK = 'https://mock.local/exec'
TABS = ['매매기록', '배당공시', '고수매칭', '자산추이', '설정', '시세']
RES = []
def ok(n, c, e=''):
    RES.append((n, bool(c), str(e))); print(('PASS ' if c else 'FAIL ') + n + ((' :: ' + str(e)[:160]) if (e and not c) else ''))

class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle_error(self, *a): pass
def serve():
    threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT)).serve_forever, daemon=True).start()
def b64url(s): return base64.urlsafe_b64encode(s.encode()).decode().rstrip('=')

SEED = {
    '매매기록': [
        ['날짜','종목명','구분','수량','단가','금액','재원','이유태그','분위기','목표기간','매도조건','메모','ID','확신도','자가점검','규율점수'],
        ['2024-02-19','데모조선','초기보유',500,100000,50000000,'현금','','보통','장기','','','i1-seed0001','3','',''],
        ['2024-02-19','예시에너지','초기보유',1000,12000,12000000,'현금','','보통','장기','','','i1-seed0002','3','',''],
    ],
    '배당공시': [
        ['종목명','월','주당예상','주당확정','수량','배당기준일','지급일','메모','ID'],
        ['데모조선',4,177,'',500,'','','','auto-900001-4'],
    ],
    '고수매칭': [
        ['저자','제목','태그','핵심요지','출처','ID','트리거','발췌','링크'],
        ['내 원칙','보존 확인용 아카이브','배당','요지 하나 / 요지 둘','2026-09-01','g-keep-1','','발췌',''],
    ],
    '설정': [
        ['항목','값','비고'],
        ['순수원금',0,''], ['기존담보대출',0,''], ['담보유지비율기준',140,''], ['집중도주의',30,''], ['집중도위험',45,''],
        ['기실현매도손익',0,''], ['기존누적배당',0,''], ['종목시세','{}',''], ['종목섹터','{}',''], ['이유태그','{"buy":[],"sell":[],"div":[]}',''], ['입출금원장','[]',''],
    ],
    '시세': [['종목명','종목코드','현재가','갱신시각']],
    '자산추이': [['날짜','총자산','순수원금','메모']],
}

async def main():
    serve()
    code_gs = open(os.path.join(ROOT, 'apps-script', 'Code.gs'), encoding='utf-8').read()
    mock_js = open(os.path.join(ROOT, 'test', 'mock_gs.js'), encoding='utf-8').read().replace('__CODE_GS_SRC__', json.dumps(code_gs, ensure_ascii=False))
    demo = json.load(open(DEMO_PATH, encoding='utf-8')) if os.path.exists(DEMO_PATH) else None
    print('익명 데모 번들 시드:', '있음' if demo else '없음(번들 합산 검사는 건너뜀)')

    async with async_playwright() as p:
        b = await p.chromium.launch()

        async def new_page(seed=None):
            ctx = await b.new_context(viewport={'width': 430, 'height': 932}, locale='ko-KR')
            pg = await ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
            if demo:
                await pg.add_init_script('try{ if(!localStorage.getItem("stocknote.mirror.v1")) localStorage.setItem("stocknote.mirror.v1", ' + json.dumps(json.dumps(demo, ensure_ascii=False)) + '); }catch(e){}')
            boot = mock_js + '\n;(function(){ window.__SN_MOCK.import(' + json.dumps(seed or SEED, ensure_ascii=False) + '); })();'
            await pg.add_init_script(boot)
            async def handler(route):
                req = route.request
                info = {'method': req.method, 'url': req.url, 'body': req.post_data or ''}
                for _ in range(10):
                    try:
                        res = await pg.evaluate('(r) => window.__SN_MOCK.handle(r)', info)
                        await route.fulfill(status=200, body=res['body'], headers={'content-type': res['type'] + '; charset=utf-8'})
                        return
                    except Exception:
                        await asyncio.sleep(0.1)
                await route.fulfill(status=500, body='')
            await pg.route('https://mock.local/**', handler)
            return ctx, pg, errs

        async def sheet(pg, name):
            return await pg.evaluate('(n) => window.__SN_MOCK.sheet(n)', name)

        # ---- 1. 새 기기: #s= 로 연결 → 시트 불러오기 ----
        ctx, pg, errs = await new_page()
        await pg.goto(BASE + 'index.html#s=' + b64url(MOCK), wait_until='networkidle')
        await pg.wait_for_timeout(1200)
        ok('1 #s= 연결 링크 → url 저장', await pg.evaluate("() => localStorage.getItem('stocknote.url')") == MOCK)
        ok('1 hash 제거', '#' not in pg.url)
        st = json.loads(await pg.evaluate("() => localStorage.getItem('stocknote.data.v1') || '{}'"))
        ok('1 시트 데이터로 전환(초기보유 2건)', len(st.get('trades', [])) == 2 and st.get('trades', [{}])[0].get('side') == 'init')
        ok('1 배당공시 자동행 로드', len(st.get('dividends', [])) == 1 and st['dividends'][0]['id'] == 'auto-900001-4')
        ok('1 고수매칭 데이터 보존(숨김)', len(st.get('gurus', [])) == 1 and st['gurus'][0]['id'] == 'g-keep-1')
        await pg.click('#tabbar button[data-view="records"]')
        await pg.wait_for_timeout(300)
        t2 = await pg.inner_text('#recordsRoot')
        ok('1 기록 목록에 시트 초기보유 표시', '초기보유' in t2 and '데모조선' in t2)
        if demo: ok('1 번들+시트 합산 표시', '합산 중' in t2)
        await pg.click('#tabbar button[data-view="score"]')
        await pg.wait_for_timeout(300)
        t1a = await pg.inner_text('#scoreRoot')
        await pg.click('#scoreSeg button[data-mode="adjusted"]')
        await pg.wait_for_timeout(200)
        adj_before = await pg.inner_text('#scoreRoot')

        # ---- 2. 새 매매 입력 → 시트 저장(POST save) ----
        await pg.click('#tabbar button[data-view="records"]')
        await pg.wait_for_timeout(250)
        await pg.click('#btnAddTrade')
        await pg.wait_for_timeout(200)
        await pg.fill('#fName', '데모조선')
        await pg.fill('#fQty', '10')
        await pg.fill('#fPrice', '70000')
        await pg.fill('#fMemo', '시트 저장 검증 매수')
        await pg.click('#btnSaveTrade')
        await pg.wait_for_timeout(2600)
        tr = await sheet(pg, '매매기록')
        ok('2 시트 매매기록에 새 행 저장', len(tr) == 4 and tr[3][1] == '데모조선' and tr[3][2] == '매수' and tr[3][3] == 10 and tr[3][4] == 70000 and tr[3][5] == 700000, tr[3] if len(tr) > 3 else tr)
        ok('2 시트에 메모·ID 저장', len(tr) == 4 and tr[3][11] == '시트 저장 검증 매수' and str(tr[3][12]).startswith('m') or bool(tr[3][12]))
        ok('2 초기보유 행 보존', len(tr) == 4 and tr[1][2] == '초기보유' and tr[2][2] == '초기보유')
        ok('2 14~16열 비움(자가점검 제거)', len(tr) == 4 and tr[3][13] in ('', None) and tr[3][14] in ('', None) and tr[3][15] in ('', None), tr[3][13:16])
        g = await sheet(pg, '고수매칭')
        ok('2 고수매칭 시트 보존', len(g) == 2 and g[1][1] == '보존 확인용 아카이브')
        ok('2 배당공시 auto 행 보존', (await sheet(pg, '배당공시'))[1][8] == 'auto-900001-4')
        await pg.click('#tabbar button[data-view="score"]')
        await pg.wait_for_timeout(350)
        adj_after = await pg.inner_text('#scoreRoot')
        if demo: ok('2 성적표 합산 갱신', adj_before != adj_after)

        # ---- 3. 배당 입력(확정) → 시트 저장 ----
        await pg.click('#tabbar button[data-view="records"]')
        await pg.wait_for_timeout(250)
        await pg.click('#btnAddDiv')
        await pg.wait_for_timeout(200)
        await pg.fill('#dName', '데모조선')
        await pg.dispatch_event('#dName', 'change')
        await pg.fill('#dPer', '180')
        await pg.check('#dConf')
        await pg.click('#btnSaveDiv')
        await pg.wait_for_timeout(2600)
        dv = await sheet(pg, '배당공시')
        ok('3 배당공시에 확정 배당 저장', len(dv) == 3 and any(r[0] == '데모조선' and r[3] == 180 and r[4] == 510 for r in dv[1:]), dv)
        ok('3 콘솔 오류 0', len(errs) == 0, errs[:3])

        dump = {}
        for t in TABS:
            dump[t] = await sheet(pg, t)
        await ctx.close()

        # ---- 4. 또 다른 새 기기: 같은 시트로 복원 ----
        ctx2, pg2, errs2 = await new_page(seed=dump)
        await pg2.goto(BASE + 'index.html#s=' + b64url(MOCK), wait_until='networkidle')
        await pg2.wait_for_timeout(1200)
        st2 = json.loads(await pg2.evaluate("() => localStorage.getItem('stocknote.data.v1') || '{}'"))
        ok('4 새 기기에 시트 기록 복원(초기보유2+매수1+확정배당)', len(st2.get('trades', [])) == 3 and len(st2.get('dividends', [])) == 2, (len(st2.get('trades', [])), len(st2.get('dividends', []))))
        ok('4 새 기기에도 고수매칭 데이터 유지', len(st2.get('gurus', [])) == 1)
        await pg2.click('#tabbar button[data-view="records"]')
        await pg2.wait_for_timeout(300)
        t2b = await pg2.inner_text('#recordsRoot')
        ok('4 새 기기 기록 목록에 매수·배당 표시', '시트 저장 검증 매수' in t2b and '배당 확정' in t2b)
        ok('4 새 기기 콘솔 오류 0', len(errs2) == 0, errs2[:3])
        await ctx2.close()
        await b.close()
    fails = [r for r in RES if not r[1]]
    print(f'\nTOTAL {len(RES)} PASS {len(RES)-len(fails)} FAIL {len(fails)}')
    for f in fails: print('  FAIL:', f[0], '::', f[2][:200])

asyncio.run(main())
