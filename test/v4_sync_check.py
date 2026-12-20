"""주식노트 v5.1 시트 동기화 시험 (Playwright + Code.gs 목업, 개인정보 0%).

    python3 test/v4_sync_check.py

확인: #s= 연결 링크 · 새 기기에서 시트 불러오기(초기보유·배당공시·고수매칭 보존) ·
      새 매매/배당 입력 → 시트 저장(16열: 확신도·자가점검·규율점수 14~16열 포함) ·
      산/판 이유·확신도·규율점수가 다른 새 기기로 그대로 복원 ·
      평소 삭제 버튼 0개 → 관리자 모드 ON에서만 confirm() 2단계 삭제 ·
      기록 카드·복기 통계 표시.
      v4.1.1: ① 이미 데이터가 있는 기기의 새로고침(syncLoad(false)) 시트 최신본 반영 ·
              ② 실데이터 기준일(basis_date) 이전/당일 기록 제외·이후 기록만 합산(이중집계 방지) ·
              ③ 실측 보정 모드에서 괴리 종목 신규 시트 매도 손익이 탭1·탭3 모두에 합산.
      v4.2.0: 메타인지 거울 심층 인사이트 엔진 · 실현손익은 「자본·업종」 렌즈에서 확인 · 범위 배지(상세 FIFO / 전체).
      v4.2.1: 범위 안내는 [ⓘ 기준] → '분석 기준 안내' 시트(상세 FIFO / 전체).
      v5.0: 상단 글로벌 [앱 표시 / 실측 보정] 스위치(#globalScoreMode) · 벤토 조종석(.bento/.b-card) ·
            메타인지 랩 3렌즈(.lens-tabs: 핵심 진단 / 손가락·교체 검증 / 자본·업종·히트맵) · SVG 시각화.
      v5.1: 보유 종목 위험도 스캔(.risk-list/.risk-row) · 연도별 실력 진화(.evo-tbl) & 5년 MDD 언더워터 차트 ·
            전 종목 통합 마스터 테이블(.mt-tbl/#mtSearch — 기존 실현손익 검색 카드 대체) 검색에 보정 실현손익 반영.
"""
import asyncio, base64, functools, json, os, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.async_api import async_playwright

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.cache/pwlibs/root/usr/lib/x86_64-linux-gnu')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = int(os.environ.get('STOCKNOTE_PORT', '8795')); BASE = f'http://127.0.0.1:{PORT}/'
DEMO_PATH = os.path.join(os.path.dirname(os.path.dirname(ROOT)), 'downloads', 'invest_mirror_demo.json')
REAL_PATH = os.path.join(os.path.dirname(DEMO_PATH), 'invest_mirror_data.json')  # 로컬 전용 실데이터 번들(공개 저장소에 없음)
MOCK = 'https://mock.local/exec'
TABS = ['매매기록', '배당공시', '고수매칭', '자산추이', '설정', '시세']
RES = []
def ok(n, c, e=''):
    RES.append((n, bool(c), str(e))); print(('PASS ' if c else 'FAIL ') + n + ((' :: ' + str(e)[:200]) if (e and not c) else ''))

class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle_error(self, *a): pass
def serve():
    threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT)).serve_forever, daemon=True).start()
def b64url(s): return base64.urlsafe_b64encode(s.encode()).decode().rstrip('=')
def kor(n):
    """앱의 kor() 표기를 파이썬에서 같은 규칙으로 계산(화면 표시 확인용)."""
    v = float(n or 0); sign = '+' if v > 0 else ('\u2212' if v < 0 else '')
    a = abs(round(v))
    if a >= 100000000:
        eok = a // 100000000; man = round((a % 100000000) / 10000)
        if man == 10000: eok += 1; man = 0
        return f'{sign}{eok}\uc5b5' + (f' {man:,}\ub9cc' if man else '')
    if a >= 10000: return f'{sign}{round(a / 10000):,}\ub9cc'
    return f'{sign}{a:,}'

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
    # 기본 시험은 '기준일 이전'에 번들이 만들어진 상황을 흉내 낸다 — 시험 중 오늘 날짜로 입력하는 기록이 합산되도록.
    # (케이스 ⑦의 이중집계 검사는 원래 기준일인 demo 원본을 그대로 쓴다.)
    demo_fixture = json.loads(json.dumps(demo, ensure_ascii=False)) if demo else None
    if demo_fixture: demo_fixture['meta']['basis_date'] = '2020-01-01'
    real = json.load(open(REAL_PATH, encoding='utf-8')) if os.path.exists(REAL_PATH) else None
    print('익명 데모 번들 시드:', '있음' if demo else '없음(번들 합산 검사는 건너뜀)')
    print('로컬 전용 실데이터 번들:', '있음' if real else '없음(케이스 ③ 건너뜀)')

    async with async_playwright() as p:
        b = await p.chromium.launch()

        async def new_page(seed=None, mirror=None):
            ctx = await b.new_context(viewport={'width': 430, 'height': 932}, locale='ko-KR')
            pg = await ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
            mir = demo_fixture if mirror is None else mirror
            if mir:
                await pg.add_init_script('try{ if(!localStorage.getItem("stocknote.mirror.v1")) localStorage.setItem("stocknote.mirror.v1", ' + json.dumps(json.dumps(mir, ensure_ascii=False)) + '); }catch(e){}')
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
        ok('1 기록 목록에 시트 초기보유 빠짐없이 표시', '초기보유' in t2 and '데모조선' in t2 and '예시에너지' in t2)
        ok('1 동기화 상태·건수 배지', '시트 동기화' in await pg.inner_text('#syncBadge') and '매매 2' in await pg.inner_text('#syncBadge') and '배당' in await pg.inner_text('#syncBadge'))
        if demo: ok('1 번들+시트 합산 표시', '합산 중' in t2)
        ok('1 평소 삭제 버튼 0개', await pg.locator('#recordsRoot .adm-del').count() == 0)
        await pg.click('#tabbar button[data-view="score"]')
        await pg.wait_for_timeout(300)
        t1a = await pg.inner_text('#scoreRoot')
        await pg.click('#globalScoreMode button[data-gmode="adjusted"]')
        await pg.wait_for_timeout(200)
        adj_before = await pg.inner_text('#scoreRoot')
        ok('1 상단 글로벌 스위치(실측 보정) 전환', '실측 보정 누적 순수익' in adj_before and 'on' in await pg.get_attribute('#globalScoreMode button[data-gmode="adjusted"]', 'class'))

        # ---- 2. 새 매수 입력(산 이유·확신도·자가점검) → 시트 저장(16열) ----
        await pg.click('#tabbar button[data-view="records"]')
        await pg.wait_for_timeout(250)
        await pg.click('#btnAddTrade')
        await pg.wait_for_timeout(250)
        ok('2 매매 모달 — 산 이유 10개 칩', await pg.locator('#pickReasons button').count() == 10)
        await pg.fill('#fName', '데모조선')
        await pg.fill('#fQty', '10')
        await pg.fill('#fPrice', '70000')
        await pg.click('#pickReasons button[data-r="저평가(PER·PBR)"]')
        await pg.click('#pickReasons button[data-r="실적·수주"]')
        await pg.click('#pickConf button[data-conf="4"]')
        await pg.locator('.fChk').nth(0).check(); await pg.locator('.fChk').nth(1).check(); await pg.locator('.fChk').nth(2).check()
        await pg.wait_for_timeout(100)
        ok('2 규율 점수 자동 산출(3/4=75점)', '75점' in await pg.inner_text('#discPreview'))
        await pg.fill('#fRule', '+15% 도달 시 절반 정리')
        await pg.fill('#fMemo', '시트 저장 검증 매수')
        await pg.click('#btnSaveTrade')
        await pg.wait_for_timeout(2600)
        tr = await sheet(pg, '매매기록')
        ok('2 시트 매매기록에 새 행 저장', len(tr) == 4 and tr[3][1] == '데모조선' and tr[3][2] == '매수' and tr[3][3] == 10 and tr[3][4] == 70000 and tr[3][5] == 700000, tr[3] if len(tr) > 3 else tr)
        ok('2 시트에 산 이유·메모·ID 저장', len(tr) == 4 and '저평가(PER·PBR)' in str(tr[3][7]) and '실적·수주' in str(tr[3][7]) and tr[3][11] == '시트 저장 검증 매수' and bool(tr[3][12]))
        ok('2 초기보유 행 보존', len(tr) == 4 and tr[1][2] == '초기보유' and tr[2][2] == '초기보유')
        ok('2 14열 확신도=4', len(tr) == 4 and int(tr[3][13]) == 4, tr[3][13:16])
        ok('2 15열 자가점검=[true,true,true,false]', len(tr) == 4 and json.loads(str(tr[3][14])) == [True, True, True, False], tr[3][14])
        ok('2 16열 규율점수=75', len(tr) == 4 and int(tr[3][15]) == 75, tr[3][15])
        g = await sheet(pg, '고수매칭')
        ok('2 고수매칭 시트 보존', len(g) == 2 and g[1][1] == '보존 확인용 아카이브')
        ok('2 배당공시 auto 행 보존', (await sheet(pg, '배당공시'))[1][8] == 'auto-900001-4')
        t2b = await pg.inner_text('#recordsRoot')
        ok('2 기록 카드에 이유·확신도·규율 배지', '저평가(PER·PBR)' in t2b and '확신 ★4' in t2b and '규율 75점' in t2b)
        ok('2 산 이유별 성적표 카드', '산 이유별 성적표' in t2b and '매도 복기 요약' in t2b)
        await pg.click('#tabbar button[data-view="score"]')
        await pg.wait_for_timeout(350)
        adj_after = await pg.inner_text('#scoreRoot')
        if demo: ok('2 성적표 합산 갱신', adj_before != adj_after)

        # ---- 2b. 새 매도 입력(판 이유 7칩·확신도·자가점검) → 시트 저장 ----
        await pg.click('#tabbar button[data-view="records"]')
        await pg.wait_for_timeout(250)
        await pg.click('#btnAddTrade')
        await pg.wait_for_timeout(250)
        await pg.click('#segSide button[data-side="sell"]')
        await pg.wait_for_timeout(120)
        ok('2b 매매 모달 — 판 이유 7개 칩', await pg.locator('#pickReasons button').count() == 7)
        await pg.fill('#fName', '데모조선')
        await pg.fill('#fQty', '5')
        await pg.fill('#fPrice', '80000')
        await pg.click('#pickReasons button[data-r="목표수익 도달"]')
        await pg.click('#pickConf button[data-conf="2"]')
        await pg.locator('.fChk').nth(0).check()
        await pg.fill('#fMemo', '시트 저장 검증 매도')
        await pg.click('#btnSaveTrade')
        await pg.wait_for_timeout(2600)
        tr = await sheet(pg, '매매기록')
        ok('2b 매도 행 16열 저장', len(tr) == 5 and tr[4][2] == '매도' and '목표수익 도달' in str(tr[4][7]) and int(tr[4][13]) == 2 and json.loads(str(tr[4][14])) == [True, False, False, False] and int(tr[4][15]) == 25, tr[4] if len(tr) > 4 else tr)
        t2c = await pg.inner_text('#recordsRoot')
        ok('2b 매도 복기 요약·판 이유별 성적표 표시', '매도 복기 요약' in t2c and '판 이유별 성적표' in t2c and '목표수익 도달' in t2c and ('잘 팔다' in t2c or '안 팔았으면' in t2c), t2c[:120])

        # ---- 3. 배당 입력(확정) → 시트 저장 ----
        await pg.click('#btnAddDiv')
        await pg.wait_for_timeout(200)
        await pg.fill('#dName', '데모조선')
        await pg.dispatch_event('#dName', 'change')
        await pg.fill('#dPer', '180')
        await pg.check('#dConf')
        await pg.click('#btnSaveDiv')
        await pg.wait_for_timeout(2600)
        dv = await sheet(pg, '배당공시')
        ok('3 배당공시에 확정 배당 저장', len(dv) == 3 and any(r[0] == '데모조선' and r[3] == 180 and r[4] == 505 for r in dv[1:]), dv)
        ok('3 콘솔 오류 0', len(errs) == 0, errs[:3])

        dump = {}
        for t in TABS:
            dump[t] = await sheet(pg, t)
        old_local_raw = await pg.evaluate("() => localStorage.getItem('stocknote.data.v1') || ''")
        await ctx.close()

        # ---- 4. 또 다른 새 기기: 같은 시트로 복원 ----
        ctx2, pg2, errs2 = await new_page(seed=dump)
        await pg2.goto(BASE + 'index.html#s=' + b64url(MOCK), wait_until='networkidle')
        await pg2.wait_for_timeout(1200)
        st2 = json.loads(await pg2.evaluate("() => localStorage.getItem('stocknote.data.v1') || '{}'"))
        ok('4 새 기기에 시트 기록 복원(초기보유2+매수1+매도1+확정배당)', len(st2.get('trades', [])) == 4 and len(st2.get('dividends', [])) == 2, (len(st2.get('trades', [])), len(st2.get('dividends', []))))
        ok('4 새 기기에도 고수매칭 데이터 유지', len(st2.get('gurus', [])) == 1)
        buy = next((t for t in st2.get('trades', []) if t.get('id') == tr[3][12]), None)
        ok('4 확신도·자가점검·규율점수 복원', bool(buy) and buy.get('confidence') == 4 and buy.get('checks') == [True, True, True, False] and buy.get('disciplineScore') == 75 and '저평가(PER·PBR)' in buy.get('reasons', []), buy)
        await pg2.click('#tabbar button[data-view="records"]')
        await pg2.wait_for_timeout(300)
        t2d = await pg2.inner_text('#recordsRoot')
        ok('4 새 기기 기록 목록에 매수·매도·배당 표시', '시트 저장 검증 매수' in t2d and '시트 저장 검증 매도' in t2d and '배당 확정' in t2d)
        ok('4 새 기기 카드 배지(이유·확신도·규율)', '확신 ★4' in t2d and '규율 75점' in t2d and '저평가(PER·PBR)' in t2d)

        # ---- 5. 삭제 잠금: 평소 0개 → 관리자 모드에서만, confirm() 2단계 ----
        ok('5 새 기기에도 평소 삭제 버튼 0개', await pg2.locator('#recordsRoot .adm-del').count() == 0)
        await pg2.click('#btnAdminToggle')
        await pg2.wait_for_timeout(250)
        n_del = await pg2.locator('#recordsRoot .adm-del').count()
        ok('5 관리자 모드 ON → 작은 삭제 버튼 표시', n_del >= 4, n_del)
        del_btns = pg2.locator('#recordsRoot .adm-del')
        dialog_answers = []
        async def on_dialog(d):
            a = dialog_answers.pop(0) if dialog_answers else False
            await (d.accept() if a else d.dismiss())
        pg2.on('dialog', lambda d: asyncio.ensure_future(on_dialog(d)))
        # 첫 confirm 취소 → 삭제 안 됨
        dialog_answers[:] = [False]
        await del_btns.first.click()
        await pg2.wait_for_timeout(300)
        st_after_cancel = json.loads(await pg2.evaluate("() => localStorage.getItem('stocknote.data.v1') || '{}'"))
        ok('5 confirm 취소 시 삭제 안 됨', len(st_after_cancel.get('trades', [])) == 4)
        # 2번째 confirm 에서 취소 → 삭제 안 됨
        dialog_answers[:] = [True, False]
        await del_btns.first.click()
        await pg2.wait_for_timeout(400)
        st_after_2nd = json.loads(await pg2.evaluate("() => localStorage.getItem('stocknote.data.v1') || '{}'"))
        ok('5 두 번째 confirm 취소 시에도 삭제 안 됨', len(st_after_2nd.get('trades', [])) == 4, len(st_after_2nd.get('trades', [])))
        dialog_answers[:] = [True, True]
        await del_btns.first.click()
        await pg2.wait_for_timeout(400)
        st_after_del = json.loads(await pg2.evaluate("() => localStorage.getItem('stocknote.data.v1') || '{}'"))
        ok('5 confirm 2번 통과 후에만 삭제', len(st_after_del.get('trades', [])) == 3, len(st_after_del.get('trades', [])))
        ok('5 새 기기 콘솔 오류 0', len(errs2) == 0, errs2[:3])
        await ctx2.close()

        # ---- 6. (v4.1.1) 이미 데이터가 있는 기기: syncLoad(false)로 시트 최신 데이터 반영 ----
        old_data_raw = old_local_raw
        old_n = len(json.loads(old_data_raw or '{}').get('trades', []))
        dump2 = {k: [list(r) for r in rows] for k, rows in dump.items()}
        buy_row = next((r for r in dump2['매매기록'] if len(r) > 12 and r[2] == '매수' and r[1] == '데모조선'), None)
        new_row = list(buy_row or [''] * 16)
        new_row[0] = '2026-12-18'; new_row[11] = '다른 기기에서 추가한 매수'; new_row[12] = 'other-dev-0001'
        dump2['매매기록'] = dump2['매매기록'] + [new_row]
        ctx6, pg6, errs6 = await new_page(seed=dump2)
        await pg6.add_init_script('try{ localStorage.setItem("stocknote.url", ' + json.dumps(MOCK) + '); localStorage.setItem("stocknote.demo", "0"); localStorage.setItem("stocknote.data.v1", ' + json.dumps(old_data_raw) + '); }catch(e){}')
        await pg6.goto(BASE + 'index.html', wait_until='networkidle')
        await pg6.wait_for_timeout(1400)
        st6 = json.loads(await pg6.evaluate("() => localStorage.getItem('stocknote.data.v1') || '{}'"))
        ids6 = [t.get('id') for t in st6.get('trades', [])]
        ok('6 이미 데이터가 있는 기기(syncLoad(false))에서 시트 최신 기록 반영', old_n >= 4 and 'other-dev-0001' in ids6 and len(ids6) == old_n + 1, (old_n, len(ids6), ids6[:8]))
        ok('6 반영 후 앱 상태(데모 아님)', await pg6.evaluate("() => localStorage.getItem('stocknote.demo')") == '0')
        ok('6 시트 연결 표시(초록 점)', await pg6.evaluate("() => document.querySelector('#syncDot').className") == 'dot on')
        await pg6.click('#tabbar button[data-view="records"]')
        await pg6.wait_for_timeout(300)
        t6 = await pg6.inner_text('#recordsRoot')
        ok('6 다른 기기에서 추가한 기록이 화면에 표시', '다른 기기에서 추가한 매수' in t6)
        ok('6 콘솔 오류 0(6)', len(errs6) == 0, errs6[:3])
        await ctx6.close()

        # ---- 7. (v4.1.1) 기준일(basis_date) 이후 시트 기록만 합산 — 이중 집계 방지 ----
        if demo:
            seed_basis = dict(SEED)
            seed_basis['매매기록'] = [
                ['날짜','종목명','구분','수량','단가','금액','재원','이유태그','분위기','목표기간','매도조건','메모','ID','확신도','자가점검','규율점수'],
                ['2026-12-18','데모조선','매도',10,70000,700000,'현금','','보통','장기','','기준일 이전 매도','b-before-0001','3','[]',''],
                ['2026-12-19','데모조선','매도',10,70000,700000,'현금','','보통','장기','','기준일 당일 매도','b-on-0001','3','[]',''],
                ['2026-12-20','데모조선','매도',10,80000,800000,'현금','','보통','장기','','기준일 이후 매도','b-after-0001','3','[]',''],
            ]
            seed_basis['배당공시'] = [
                ['종목명','월','주당예상','주당확정','수량','배당기준일','지급일','메모','ID'],
                ['데모조선',12,180,180,500,'2026-12-01','2026-12-18','기준일 이전 배당','d-before-0001'],
                ['데모조선',12,180,180,500,'2026-12-10','2026-12-19','기준일 당일 배당','d-on-0001'],
                ['데모조선',12,180,180,500,'2026-12-15','2026-12-20','기준일 이후 배당','d-after-0001'],
            ]
            ctx7, pg7, errs7 = await new_page(seed=seed_basis, mirror=demo)
            await pg7.goto(BASE + 'index.html#s=' + b64url(MOCK), wait_until='networkidle')
            await pg7.wait_for_timeout(1300)
            bv = await pg7.evaluate("""() => { var v = window.__snView; return { tradeCount:v.extraStats.tradeCount, divCount:v.extraStats.divCount,
                skipped:v.extraStats.skippedBeforeBasis, extraRealized:v.extraStats.extraRealized, extraSell:v.extraStats.extraSell,
                basis:v.basisDate, isDemoMirror:v.isDemoMirror }; }""")
            ok('7 실데이터 번들 기준일(2026-12-19) 확인', bv['isDemoMirror'] is False and bv['basis'] == '2026-12-19', bv)
            ok('7 기준일 이전·당일 매매 제외, 이후 1건만 합산', bv['tradeCount'] == 1 and bv['extraSell'] == 800000 and bv['extraRealized'] == -200000, bv)
            ok('7 기준일 이전·당일 배당 제외, 이후 1건만 합산', bv['divCount'] == 1, bv)
            ok('7 중복 제외된 기준일 이전·당일 기록 4건', bv['skipped'] == 4, bv)
            s7 = await pg7.inner_text('#scoreRoot')
            ok('7 성적표 합산에도 기준일 이후 매도만 반영(+1,610만)', '+1,610\ub9cc' in s7, s7[:160])
            await pg7.click('#tabbar button[data-view="records"]')
            await pg7.wait_for_timeout(300)
            t7 = await pg7.inner_text('#recordsRoot')
            ok('7 기록 탭에 기준일 이후 합산·중복 제외 안내', '기준일(2026-12-19) 이후 시트 매매 1건 · 확정 배당 1건' in t7 and '기준일 이전 4건 중복 제외' in t7, t7[:160])
            ok('7 콘솔 오류 0(7)', len(errs7) == 0, errs7[:3])
            await ctx7.close()

        # ---- 8. (v4.1.1) 실측 보정 모드: 괴리 종목 신규 시트 매도 손익이 탭1·탭3 모두에 합산 ----
        if real:
            GAP_NAME = 'SNT다이내믹스'
            snt = next((s for s in real['stocks'] if s.get('name') == GAP_NAME), None)
            disc = next((d for d in (real.get('namu_verified') or real.get('discrepancies') or []) if d.get('name') == GAP_NAME and (d.get('status') == 'gap' or (not d.get('status') and d.get('gap_won')))), None)
            add_qty, add_price = 10, 60000
            if snt and disc and disc.get('namu_net_won') is not None:
                add = (add_price - float(snt.get('avg_price_won') or 0)) * add_qty
                base_adj = float(real['portfolio']['adjusted']['realized_pnl_won']); base_app = float(real['portfolio']['app']['realized_pnl_won'])
                seed_snt = {k: v for k, v in SEED.items() if k not in ('매매기록', '배당공시')}
                seed_snt['매매기록'] = [
                    ['날짜','종목명','구분','수량','단가','금액','재원','이유태그','분위기','목표기간','매도조건','메모','ID','확신도','자가점검','규율점수'],
                    ['2026-12-20', GAP_NAME, '매도', add_qty, add_price, add_qty * add_price, '현금', '목표수익 도달', '보통', '장기', '', '신규 시트 매도 검증', 'snt-after-0001', '3', '[]', '75'],
                ]
                seed_snt['배당공시'] = [SEED['배당공시'][0]]
                ctx8, pg8, errs8 = await new_page(seed=seed_snt, mirror=real)
                await pg8.goto(BASE + 'index.html#s=' + b64url(MOCK), wait_until='networkidle')
                await pg8.wait_for_timeout(1400)
                exp_adj = base_adj + add; exp_app = base_app + add; exp_row = float(disc['namu_net_won']) + add
                await pg8.click('#globalScoreMode button[data-gmode="adjusted"]')
                await pg8.wait_for_timeout(250)
                s8 = await pg8.inner_text('#scoreRoot')
                ok('8 탭1(조종석) 실측 보정 실현수익에 신규 매도 손익 합산', '실측 보정 누적 순수익' in s8 and '실측 보정 반영' in s8 and kor(exp_adj) in s8, (kor(exp_adj), s8[:120]))
                ok('8 v5.1 조종석 보유 위험도 스캔 렌더', await pg8.locator('#scoreRoot .risk-list').count() == 1 and '현재 보유 종목 위험도 스캔' in s8)
                num8 = await pg8.evaluate("""() => { var v = window.__snView;
                    var row = v.realized_by_stock.filter(function(x){ return x.name === 'SNT다이내믹스'; })[0] || null;
                    return { appReal:v.portfolio.app.realized_pnl_won, adjReal:v.portfolio.adjusted.realized_pnl_won,
                             rowVal: row ? row.realized_pnl_won : null, rowAdd: row ? (row._sheetAdd || 0) : null, extraReal:v.extraStats.extraRealized }; }""")
                ok('8 포트폴리오 실현손익(앱·실측 보정) 모두 신규 손익 포함', abs(num8['appReal'] - exp_app) < 1 and abs(num8['adjReal'] - exp_adj) < 1 and abs(num8['extraReal'] - add) < 1, num8)
                ok('8 괴리 종목 realized_by_stock에 신규 시트 손익(_sheetAdd) 합산', num8['rowVal'] is not None and abs(num8['rowVal'] - (float(disc['domino_realized_won']) + add)) < 1 and abs(num8['rowAdd'] - add) < 1, num8)
                await pg8.click('#tabbar button[data-view="mirror"]')
                await pg8.wait_for_timeout(300)
                t8m = await pg8.inner_text('#mirrorRoot')
                sc8 = await pg8.evaluate('() => window.__snView.deep.scope')
                d8 = f"상세 {sc8['detailStocks']}종목 FIFO"; tt8 = f"전체 {sc8['realizedStocks']}종목"
                ok('8 v5.0 메타인지 랩 3렌즈·b-card', await pg8.locator('#mirrorLensSeg button').count() == 3 and await pg8.locator('#mirrorRoot .bento').count() == 1 and await pg8.locator('#mirrorRoot .b-card').count() >= 5 and '4축 투자 건강도' in t8m and '자동 생성 투자 헌법' in t8m and 'NaN' not in t8m and 'undefined' not in t8m, t8m[:160])
                ev8 = await pg8.evaluate("() => { var dp = window.__snView.deep; return { evoN: (dp.yearlyEvo||[]).length, seriesN: (dp.mdd.series||[]).length, maxDd: dp.mdd.maxDdPct }; }")
                ok('8 v5.1 연도별 실력 진화 표·5년 MDD 언더워터 차트',
                   await pg8.locator('#mirrorRoot .evo-tbl').count() == 1 and await pg8.locator('#mirrorRoot .evo-tbl tbody tr').count() == ev8['evoN'] and ev8['evoN'] >= 2
                   and await pg8.locator('#mirrorRoot svg[aria-label="5년 최대 낙폭 언더워터 차트"]').count() == 1 and ev8['seriesN'] >= 2, ev8)
                await pg8.click('#btnScopeInfo')
                await pg8.wait_for_timeout(200)
                sb8 = await pg8.inner_text('#sheetBody')
                ok('8 v4.2.1 ⓘ 기준 → 분석 기준 안내 시트', await pg8.inner_text('#sheetTitle') == '분석 기준 안내' and d8 in sb8 and tt8 in sb8, (d8, tt8, sb8[:120]))
                await pg8.click('#btnScopeClose')
                await pg8.wait_for_timeout(150)
                await pg8.click('#mirrorLensSeg button[data-lens="capital"]')
                await pg8.wait_for_timeout(300)
                ok('8 v5.1 전 종목 통합 마스터 테이블 렌더(.mt-tbl)',
                   await pg8.locator('#mirrorRoot .mt-tbl').count() == 1 and await pg8.locator('#mtBody tr').count() >= 1 and await pg8.locator('#mtSeg button').count() == 3)
                await pg8.fill('#mtSearch', GAP_NAME)
                await pg8.wait_for_timeout(250)
                mt8 = await pg8.inner_text('#mtBody')
                ms8 = await pg8.evaluate("""(nm) => { var a = (window.__snView.deep.masterStocks || []).filter(function(x){ return x.name === nm; }); return a.length ? { realized: a[0].realized, totalPnl: a[0].totalPnl, isHolding: a[0].isHolding } : null; }""", GAP_NAME)
                ok('8 탭3 마스터 테이블 검색에 보정 실현손익 반영', GAP_NAME in mt8 and bool(ms8) and abs(ms8['realized'] - exp_row) < 1 and kor(exp_row) in mt8, (mt8[:200], ms8, kor(exp_row)))
                await pg8.fill('#mtSearch', '')
                await pg8.wait_for_timeout(150)
                ok('8 콘솔 오류 0(8)', len(errs8) == 0, errs8[:3])
                await ctx8.close()
            else:
                print('케이스 ③ 건너뜀 — 실데이터 번들에서 괴리 종목을 찾지 못함')
        await b.close()
    fails = [r for r in RES if not r[1]]
    print(f'\nTOTAL {len(RES)} PASS {len(RES)-len(fails)} FAIL {len(fails)}')
    for f in fails: print('  FAIL:', f[0], '::', f[2][:200])

asyncio.run(main())
