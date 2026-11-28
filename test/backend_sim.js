(async () => {
  const out = { steps: [], fails: [], syntaxError: null };
  const ok = (name, cond, extra) => {
    out.steps.push({ name, pass: !!cond, extra: extra === undefined ? '' : extra });
    if (!cond) out.fails.push(name + (extra ? ' :: ' + extra : ''));
  };

  const src = await (await fetch('./apps-script/Code.gs')).text();
  try { new Function(src); } catch (e) { out.syntaxError = String(e); return out; }

  /* ---------------------------------------------------------------- 스프레드시트 목업 */
  class Range {
    constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr || 1; this.nc = nc || 1; }
    getValues() {
      const rows = [];
      for (let i = 0; i < this.nr; i++) {
        const row = [];
        for (let j = 0; j < this.nc; j++) row.push(this.sh._get(this.r + i, this.c + j));
        rows.push(row);
      }
      return rows;
    }
    setValues(vals) {
      vals.forEach((row, i) => row.forEach((v, j) => this.sh._set(this.r + i, this.c + j, v)));
      return this;
    }
    setValue(v) {
      for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh._set(this.r + i, this.c + j, v);
      return this;
    }
    getValue() { return this.sh._get(this.r, this.c); }
    getFormula() {
      const v = this.sh._get(this.r, this.c);
      return (typeof v === 'string' && v.charAt(0) === '=') ? v : '';
    }
    getFormulas() {
      const rows = [];
      for (let i = 0; i < this.nr; i++) {
        const row = [];
        for (let j = 0; j < this.nc; j++) {
          const v = this.sh._get(this.r + i, this.c + j);
          row.push(typeof v === 'string' && v.charAt(0) === '=' ? v : '');
        }
        rows.push(row);
      }
      return rows;
    }
    setFormula(f) { return this.setValue(f); }
    clearContent() {
      for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh._set(this.r + i, this.c + j, '');
      return this;
    }
    setFontWeight() { return this; }
    setVerticalAlignment() { return this; }
    setNumberFormat(f) { this.sh.formats = this.sh.formats || {}; for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.formats[(this.r+i) + ',' + (this.c+j)] = f; return this; }
    getNumberFormat() { return (this.sh.formats || {})[this.r + ',' + this.c] || 'General'; }
  }
  class Sheet {
    constructor(name) { this.name = name; this.rows = []; }
    _get(r, c) { const row = this.rows[r - 1]; if (!row) return ''; const v = row[c - 1]; return v === undefined ? '' : v; }
    _set(r, c, v)    {
      while (this.rows.length < r) this.rows.push([]);
      const row = this.rows[r - 1];
      while (row.length < c) row.push('');
      row[c - 1] = v;
    }
    getLastRow() {
      let last = 0;
      this.rows.forEach((row, i) => { if (row.some(v => v !== '' && v !== null && v !== undefined)) last = i + 1; });
      return last;
    }
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
    getName() { return this.name; }
    setFrozenRows() { return this; }
    setColumnWidth() { return this; }
  }
  class SS {
    constructor() { this.sheets = {}; }
    getSheetByName(n) { return this.sheets[n] || null; }
    insertSheet(n) { const s = new Sheet(n); this.sheets[n] = s; return s; }
    getName() { return 'sim-spreadsheet'; }
  }

  /* ---------------------------------------------------------------- 외부 서비스 목업 */
  /* 종목코드 표(공개) — 실제 앱은 GitHub Pages 의 krx-codes.json(약 3,900종목) 을 받습니다.
     테스트에서는 예시 종목 + 자리수 채우기용 가짜 종목으로 모양만 같게 만듭니다. */
  const KRX = {
    at: '2026-11-29', src: 'test',
    KS: [['005930', '삼성전자'], ['017670', 'SK텔레콤'], ['105560', 'KB금융'],
         ['088980', '맥쿼리인프라'], ['005380', '현대차'], ['003570', '예시코스피']],
    KQ: [['092460', '예시코스닥'], ['241520', '예시바이오']]
  };
  for (let i = 0; i < 60; i++) {
    const code = String(900000 + i);
    (i % 2 ? KRX.KQ : KRX.KS).push([code, '예시종목' + i]);
  }
  const PRICES = {
    '005930.KS': 171900, '017670.KS': 56200, '105560.KS': 88500, '088980.KS': 12450,
    '005380.KS': 210000, '003570.KS': 30150, '092460.KQ': 12020, '241520.KQ': 6340
  };
  const NAMES = { '005930': '삼성전자', '017670': 'SK텔레콤', '105560': 'KB금융', '088980': '맥쿼리인프라', '005380': '현대차', '003570': '예시코스피', '092460': '예시코스닥' };
  /* 네이버 검색 목업 — 표에 없는 종목(신규 IPO·ETF) 경로 */
  const NAVER_SEARCH = { '새로상장': { code: '123456', typeCode: 'KOSDAQ' } };

  /* 배당 이벤트 목업 — "몇 개월 전 며칠에 얼마" 로 적고 실행 시각 기준으로 날짜를 만듭니다. */
  const DIV_EVENTS = {
    '005930': [
      { monthsBack: 2, day: 30, amount: 361 },
      { monthsBack: 5, day: 30, amount: 361 },
      { monthsBack: 8, day: 30, amount: 361 },
      { monthsBack: 11, day: 30, amount: 361 }
    ],
    '017670': [{ monthsBack: 11, day: 29, amount: 500 }],
    '105560': [{ monthsBack: 9, day: 27, amount: 850 }],
    '088980': [{ monthsBack: 8, day: 31, amount: 220 }],
    '005369': [],
    '003570': [
      { monthsBack: 30, day: 27, amount: 999 },   /* 2년보다 오래된 지급 = 계산 창 밖 */
      { monthsBack: 14, day: 4, amount: 200 },    /* 올해 그 달 지급이 없으면 작년 지급분을 씁니다 */
      { monthsBack: 11, day: 29, amount: 100 }
    ],
    '092460': [{ monthsBack: 11, day: 29, amount: 620 }]
  };
  const DIV_META = {
    '005930': { dps: 361, yld: 2.1, month: 12 },
    '017670': { dps: 500, yld: 3.4, month: 12 },
    '105560': { dps: 850, yld: 4.1, month: 12 },
    '088980': { dps: 220, yld: 6.2, month: 3 },
    '005380': { dps: 0, yld: 0, month: 12 },
    '241520': { dps: 40, yld: 1.2, month: 12 }
  };
  const calls = { fetch: [], cachePut: [], cachePutAll: 0 };
  const flags = { yahoo: true, yahooQ2: true, naver: true, krx: true };

  function divDate(monthsBack, day) {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth();
    return Math.floor(Date.UTC(y, m - monthsBack, day, 0, 0, 0) / 1000);
  }
  function monthOf(monthsBack) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 1)).getUTCMonth() + 1;
  }

  window.UrlFetchApp = {
    fetch(url, opt) {
      calls.fetch.push(url);
      const mk = (code, body) => ({ getResponseCode: () => code, getContentText: () => body });
      if (url.indexOf('stock-note/krx-codes.json') >= 0) {
        return flags.krx ? mk(200, JSON.stringify(KRX)) : mk(404, '{}');
      }
      if (url.indexOf('/v8/finance/chart/') >= 0) {
        if (!flags.yahoo) return mk(429, '{"error":"too many"}');
        if (url.indexOf('query2.') >= 0 && !flags.yahooQ2) return mk(500, '{}');
        const sym = decodeURIComponent((url.match(/chart\/([^?]+)/) || [])[1] || '');
        const isDiv = url.indexOf('range=2y') >= 0;
        if (PRICES[sym] === undefined) return mk(404, JSON.stringify({ chart: { result: null, error: { code: 'Not Found' } } }));
        const chart = { meta: { regularMarketPrice: PRICES[sym], regularMarketTime: Math.floor(Date.now() / 1000), currency: 'KRW' } };
        if (isDiv) {
          const code = sym.split('.')[0];
          chart.events = { dividends: {} };
          (DIV_EVENTS[code] || []).forEach((d, i) => {
            const ts = divDate(d.monthsBack, d.day);
            chart.events.dividends[String(ts + i)] = { amount: d.amount, date: ts };
          });
        }
        return mk(200, JSON.stringify({ chart: { result: [chart], error: null } }));
      }
      if (url.indexOf('ac.stock.naver.com/ac') >= 0) {
        if (!flags.naver) return mk(403, '{}');
        const q = decodeURIComponent((url.match(/[?&]q=([^&]*)/) || [])[1] || '');
        const e = NAVER_SEARCH[q];
        const items = e
          ? [{ code: e.code, name: q, nationCode: 'KOR', typeCode: e.typeCode }, { code: 'X', name: q + ' ADR', nationCode: 'USA' }]
          : [];
        return mk(200, JSON.stringify({ query: q, items }));
      }
      if (url.indexOf('polling.finance.naver.com') >= 0) {
        if (!flags.naver) return mk(403, '{}');
        const code = decodeURIComponent((url.match(/stock\/([^/?]+)/) || [])[1] || '');
        const sym = Object.keys(PRICES).filter(s => s.indexOf(code + '.') === 0)[0];
        if (!sym) return mk(404, '{}');
        return mk(200, JSON.stringify({ datas: [{ itemCode: code, closePrice: String(PRICES[sym]), stockExchangeType: { code: sym.split('.')[1] } }] }));
      }
      if (url.indexOf('/integration') >= 0) {
        if (!flags.naver) return mk(403, '{}');
        const code = decodeURIComponent((url.match(/api\/stock\/([^/]+)\/integration/) || [])[1] || '');
        const d = DIV_META[code];
        const infos = d ? [
          { code: 'per', key: 'PER', value: '10.00배' },
          { code: 'dividendYieldRatio', key: '배당수익률', value: d.yld + '%' },
          { code: 'dividend', key: '주당배당금', value: d.dps.toLocaleString('en-US') + '원' }
        ] : [];
        return mk(200, JSON.stringify({ itemCode: code, stockName: NAMES[code] || '', totalInfos: infos }));
      }
      if (url.indexOf('/finance/summary') >= 0) {
        if (!flags.naver) return mk(403, '{}');
        const code = decodeURIComponent((url.match(/api\/stock\/([^/]+)\/finance\/summary/) || [])[1] || '');
        const mm = String((DIV_META[code] && DIV_META[code].month) || 12).padStart(2, '0');
        return mk(200, JSON.stringify({ itemCode: code, chartIncomeStatement: { annual: {
          trTitleList: [{ title: '2024.' + mm + '.' }, { title: '2025.' + mm + '.' }] } } }));
      }
      if (url.indexOf('m.stock.naver.com/api/stock/') >= 0) {
        if (!flags.naver) return mk(403, '{}');
        const code = decodeURIComponent((url.match(/api\/stock\/([^/]+)\/basic/) || [])[1] || '');
        const sym = Object.keys(PRICES).filter(s => s.indexOf(code + '.') === 0)[0];
        if (!sym) return mk(500, '{}');
        return mk(200, JSON.stringify({ itemCode: code, closePrice: String(PRICES[sym]) }));
      }
      return mk(404, '{}');
    }
  };
  const cacheStore = {};
  window.CacheService = {
    getScriptCache() {
      return {
        get(k) { return cacheStore[k] === undefined ? null : cacheStore[k]; },
        put(k, v) { cacheStore[k] = String(v); calls.cachePut.push(k); return this; },
        putAll(obj, sec) {
          calls.cachePutAll += 1;
          Object.keys(obj).forEach(k => { cacheStore[k] = String(obj[k]); });
          return this;
        }
      };
    }
  };
  window.LockService = { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } };
  window.ContentService = {
    MimeType: { JAVASCRIPT: 'js', JSON: 'json' },
    createTextOutput(s) { return { setMimeType() { return { getContent: () => s }; }, getContent: () => s }; }
  };
  window.Utilities = { formatDate: (d) => d.toISOString().slice(0, 10) };
  window.Session = { getScriptTimeZone: () => 'Asia/Seoul' };

  let ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };

  const api = new Function(src + `
    return {
      BACKEND_VERSION: BACKEND_VERSION, TABS: TABS,
      padCode6_: padCode6_, lookupStock_: lookupStock_, naverCode_: naverCode_,
      krxIndex_: krxIndex_, marketOf_: marketOf_, symFor_: symFor_,
      yahooChart_: yahooChart_, yahooPrice_: yahooPrice_, yahooDividendMonths_: yahooDividendMonths_,
      yahooDivMonthsCached_: yahooDivMonthsCached_, quotePrice_: quotePrice_,
      naverSearch_: naverSearch_, naverPollPrice_: naverPollPrice_, naverPrice_: naverPrice_,
      naverDividendInfo_: naverDividendInfo_, naverFiscalMonth_: naverFiscalMonth_,
      refreshPrices_: refreshPrices_, refreshDividends_: refreshDividends_, refreshMarket_: refreshMarket_,
      readPrices_: readPrices_, saveAll_: saveAll_, loadAll_: loadAll_, holdingsQty_: holdingsQty_,
      diag_: diag_, setCodeCell_: setCodeCell_
    };`)();
  out.version = api.BACKEND_VERSION;

  /* ---------------------------------------------------------------- 1) 버전·함수 */
  ok('버전이 1.4.0', api.BACKEND_VERSION === '1.4.0', api.BACKEND_VERSION);
  ['padCode6_', 'lookupStock_', 'krxIndex_', 'symFor_', 'yahooChart_', 'yahooPrice_',
   'yahooDividendMonths_', 'quotePrice_', 'refreshPrices_', 'refreshDividends_',
   'refreshMarket_', 'readPrices_', 'saveAll_', 'loadAll_', 'holdingsQty_', 'diag_'].forEach(fn => {
    ok('함수 존재: ' + fn, typeof api[fn] === 'function');
  });

  /* ---------------------------------------------------------------- 2) 종목코드 6자리 맞추기 */
  ok('padCode6_: 3570 → 003570', api.padCode6_(3570) === '003570', api.padCode6_(3570));
  ok('padCode6_: 92460 → 092460', api.padCode6_(92460) === '092460', api.padCode6_(92460));
  ok('padCode6_: 101930 그대로', api.padCode6_('101930') === '101930', api.padCode6_('101930'));
  ok('padCode6_: 3570.0 → 003570', api.padCode6_('3570.0') === '003570', api.padCode6_('3570.0'));
  ok('padCode6_: 빈칸은 빈칸', api.padCode6_('') === '', '[' + api.padCode6_('') + ']');
  ok('padCode6_: 영문 코드 유지', api.padCode6_('0001A0') === '0001A0', api.padCode6_('0001A0'));
  ok('padCode6_: 보통주 이름은 코드 아님', api.padCode6_('삼성전자') === '', api.padCode6_('삼성전자'));

  /* ---------------------------------------------------------------- 3) 종목코드 표·티커 */
  const idx = api.krxIndex_();
  ok('krx-codes.json 읽음', idx.count >= 8, JSON.stringify({ count: idx.count, at: idx.at }));
  ok('이름 → 코드·시장(코스피)', JSON.stringify(api.lookupStock_('SK텔레콤')) === JSON.stringify({ code: '017670', market: 'KS' }), JSON.stringify(api.lookupStock_('SK텔레콤')));
  ok('이름 → 코드·시장(코스닥)', JSON.stringify(api.lookupStock_('예시코스닥')) === JSON.stringify({ code: '092460', market: 'KQ' }), JSON.stringify(api.lookupStock_('예시코스닥')));
  ok('공백 무시하고 찾기', api.lookupStock_(' 맥쿼리 인프라 ').code === '088980', JSON.stringify(api.lookupStock_(' 맥쿼리 인프라 ')));
  ok('표에 없는 종목은 네이버 검색 폴백', api.lookupStock_('새로상장').code === '123456', JSON.stringify(api.lookupStock_('새로상장')));
  ok('모르는 종목은 빈 코드', api.lookupStock_('없는종목').code === '', JSON.stringify(api.lookupStock_('없는종목')));
  ok('종목명 칸에 코드를 넣으면 그 코드', api.lookupStock_('105560').code === '105560', JSON.stringify(api.lookupStock_('105560')));
  ok('naverCode_ 호환', api.naverCode_('KB금융') === '105560', api.naverCode_('KB금융'));
  ok('marketOf_', api.marketOf_('092460') === 'KQ' && api.marketOf_('005930') === 'KS', api.marketOf_('092460'));
  ok('symFor_: 코스피 .KS', api.symFor_('017670') === '017670.KS', api.symFor_('017670'));
  ok('symFor_: 코스닥 .KQ', api.symFor_('092460') === '092460.KQ', api.symFor_('092460'));
  ok('symFor_: 앞자리 0 되살려 티커', api.symFor_(3570) === '003570.KS', api.symFor_(3570));
  ok('symFor_: 표에 없는 코드는 프로브', api.symFor_('005930') === '005930.KS', api.symFor_('005930'));

  /* ---------------------------------------------------------------- 4) 야후 가격·배당 파싱 */
  ok('yahoo 현재가', api.yahooPrice_('003570.KS') === 30150, api.yahooPrice_('003570.KS'));
  ok('yahoo 없는 티커는 0', api.yahooPrice_('999999.KS') === 0, api.yahooPrice_('999999.KS'));
  ok('quotePrice_ 는 야후 우선', ((q) => q.price === 12020 && q.source === 'yahoo')(api.quotePrice_('092460', '092460.KQ')), JSON.stringify(api.quotePrice_('092460', '092460.KQ')));
  {
    const m = api.yahooDividendMonths_('005930.KS');
    const expectMonths = [2, 5, 8, 11].map(monthOf).sort((a, b) => a - b);
    const gotMonths = Object.keys(m).map(Number).sort((a, b) => a - b);
    ok('야후 배당: 분기 4개월', JSON.stringify(gotMonths) === JSON.stringify(expectMonths), JSON.stringify({ gotMonths, expectMonths }));
    ok('야후 배당: 달마다 주당 361', gotMonths.every(x => m[x].per === 361), JSON.stringify(m));
  }
  {
    const m = api.yahooDividendMonths_('003570.KS');
    const got = Object.keys(m).map(Number).sort((a, b) => a - b);
    ok('야후 배당: 2년 밖 지급분 제외', got.indexOf(monthOf(30)) < 0, JSON.stringify({ got, outside: monthOf(30) }));
    ok('야후 배당: 작년 그 달 지급분 포함', !!m[monthOf(14)] && m[monthOf(14)].per === 200, JSON.stringify(m));
    ok('야후 배당: 월별 금액 구분', m[monthOf(11)].per === 100, JSON.stringify(m));
  }
  ok('야후 배당: 무배당은 빈 표', JSON.stringify(api.yahooDividendMonths_('005380.KS')) === '{}', JSON.stringify(api.yahooDividendMonths_('005380.KS')));
  ok('야후 배당: 응답 없으면 null', api.yahooDividendMonths_('999999.KS') === null, JSON.stringify(api.yahooDividendMonths_('999999.KS')));

  /* ---------------------------------------------------------------- 5) 시세 탭 갱신 */
  const T = api.TABS;
  const HDR = ['날짜', '종목명', '구분', '수량', '단가', '금액', '재원', '이유태그', '분위기', '목표기간', '매도조건', '메모', 'ID'];
  const tr = (date, name, side, qty, id) => [date, name, side, qty, 0, 0, '현금', '', '보통', '중기', '', '', id];

  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);

  const shT0 = ss.insertSheet(T.trades);
  shT0.getRange(1, 1, 1, 13).setValues([HDR]);
  shT0.getRange(2, 1, 3, 13).setValues([
    tr('2026-05-12', '삼성전자', '매수', 20, 't1'),
    tr('2026-06-18', '맥쿼리인프라', '매수', 100, 't3'),
    tr('2026-09-09', '맥쿼리인프라', '매도', 30, 't4')
  ]);
  const shP0 = ss.insertSheet(T.prices);
  shP0.getRange(1, 1, 1, 4).setValues([['종목명', '종목코드', '현재가', '갱신시각']]);
  shP0.getRange(2, 1, 3, 4).setValues([
    ['삼성전자', '005930', '=IF(B2="","",GOOGLEFINANCE("KRX:" & B2))', ''],
    ['예시코스닥', 92460, 11000, ''],        /* 시트가 숫자로 읽어 앞자리 0이 사라진 코드 */
    ['예시코스피', 3570, 29000, '']          /* 3570 → 003570 */
  ]);

  const r1 = api.refreshPrices_(ss);
  ok('refreshPrices_ ok', r1 && r1.ok === true);
  ok('refreshPrices_ 소스는 야후', r1.source === 'yahoo', r1.source);
  ok('현재가 4종목 이상', Object.keys(r1.prices).length >= 4, JSON.stringify(r1.prices));
  ok('삼성전자 현재가(수식 칸은 값 유지)', r1.prices['삼성전자'] === 171900, r1.prices['삼성전자']);
  ok('GOOGLEFINANCE 수식 보존', String(shP0._get(2, 3)).indexOf('GOOGLEFINANCE') >= 0, shP0._get(2, 3));
  ok('앞자리 0 되살려 기록(92460→092460)', String(shP0._get(3, 2)) === '092460', shP0._get(3, 2));
  ok('코드 칸은 텍스트 서식', shP0.getRange(3, 2).getNumberFormat() === '@', shP0.getRange(3, 2).getNumberFormat());
  ok('3570 → 003570 기록', String(shP0._get(4, 2)) === '003570', shP0._get(4, 2));
  ok('야후 현재가 반영(003570 30150)', Number(shP0._get(4, 3)) === 30150, shP0._get(4, 3));
  const mqRow = (() => {
    const last = shP0.getLastRow();
    const vals = shP0.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < vals.length; i++) if (String(vals[i][0]).trim() === '맥쿼리인프라') return i + 2;
    return -1;
  })();
  ok('시세 탭에 빠진 종목 줄 추가', mqRow > 0, 'row=' + mqRow);
  ok('추가한 줄에 코드 기록', String(shP0._get(mqRow, 2)) === '088980', shP0._get(mqRow, 2));
  ok('추가한 줄에 현재가 기록', Number(shP0._get(mqRow, 3)) === 12450, shP0._get(mqRow, 3));

  /* 60초 캐시 — 두 번째 호출은 야후를 다시 부르지 않음 */
  const beforeY = calls.fetch.filter(u => u.indexOf('finance.yahoo.com') >= 0).length;
  const r2 = api.refreshPrices_(ss);
  const afterY = calls.fetch.filter(u => u.indexOf('finance.yahoo.com') >= 0).length;
  ok('60초 캐시로 재호출 없음', afterY === beforeY, beforeY + ' -> ' + afterY);
  ok('캐시에서도 값 유지', r2.prices['삼성전자'] === 171900, r2.prices['삼성전자']);

  /* 야후가 막히면 네이버 실시간 폴백 → 그래도 안 되면 시트 숫자 유지 */
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  flags.yahoo = false;
  const r3 = api.refreshPrices_(ss);
  ok('야후 실패 시 네이버로 현재가', r3.prices['삼성전자'] === 171900 && (r3.sources['naver-poll'] || r3.sources.naver) >= 1, JSON.stringify(r3.sources));
  flags.yahoo = true;
  flags.naver = false;
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shP2 = ss.insertSheet(T.prices);
  shP2.getRange(1, 1, 1, 4).setValues([['종목명', '종목코드', '현재가', '갱신시각']]);
  shP2.getRange(2, 1, 1, 4).setValues([['모르는종목', '', 7500, '']]);
  ok('코드도 값도 없으면 기존 숫자 폴백', (() => {
    const r = api.refreshPrices_(ss);
    return r.prices['모르는종목'] === 7500;
  })(), 'fallback');
  flags.naver = true;

  /* ---------------------------------------------------------------- 6) 배당 자동 (달별 행) */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shT2 = ss.insertSheet(T.trades);
  shT2.getRange(1, 1, 1, 13).setValues([HDR]);
  shT2.getRange(2, 1, 5, 13).setValues([
    tr('2026-05-12', '삼성전자', '매수', 20, 't1'),
    tr('2026-08-12', '삼성전자', '매도', 5, 't2'),
    tr('2026-06-02', '맥쿼리인프라', '매수', 100, 't3'),
    tr('2026-09-09', '맥쿼리인프라', '매도', 100, 't4'),
    tr('2026-11-01', '현대차', '초기보유', 10, 'i1-x')
  ]);

  const hv = api.holdingsQty_(ss);
  ok('보유 수량 계산', hv.qty['삼성전자'] === 15 && hv.qty['맥쿼리인프라'] === 0 && hv.qty['현대차'] === 10, JSON.stringify(hv.qty));

  const divRows = () => {
    const sh = ss.getSheetByName(T.dividends);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues().filter(r => String(r[0]).trim());
  };
  const rowsOf = (nm) => divRows().filter(r => String(r[0]).trim() === nm);

  const d1 = api.refreshDividends_(ss, {});
  ok('배당 refresh ok', d1 && d1.ok === true, JSON.stringify(d1 && d1.error));
  ok('분기배당 종목은 달마다 행(4행)', rowsOf('삼성전자').length === 4 && d1.added === 4, 'rows=' + rowsOf('삼성전자').length + ' added=' + d1.added);
  const q1 = monthOf(2), q2 = monthOf(5), q3 = monthOf(8), q4 = monthOf(11);
  const ids = rowsOf('삼성전자').map(r => String(r[8]))
    .sort((a, b) => Number(a.split('-').pop()) - Number(b.split('-').pop()));
  ok('자동 행 ID auto-{코드}-{월}', JSON.stringify(ids) === JSON.stringify([q1, q2, q3, q4].sort((a, b) => a - b).map(m => 'auto-005930-' + m)), JSON.stringify(ids));
  ok('주당예상 = 야후 배당액', rowsOf('삼성전자').every(r => Number(r[2]) === 361), JSON.stringify(rowsOf('삼성전자').map(r => r[2])));
  ok('수량 = 보유 15주', rowsOf('삼성전자').every(r => Number(r[4]) === 15), JSON.stringify(rowsOf('삼성전자').map(r => r[4])));
  ok('매도 끝난 종목은 행 없음', rowsOf('맥쿼리인프라').length === 0, JSON.stringify(divRows().map(r => r[0])));
  ok('무배당 종목은 행 없음', rowsOf('현대차').length === 0, JSON.stringify(divRows().map(r => r[0])));
  const item0 = (d1.items || []).filter(x => x.name === '삼성전자')[0];
  ok('응답 items: 달 목록', !!item0 && item0.months.length === 4 && item0.dps === 1444, JSON.stringify(item0));

  /* 6시간 캐시 — 두 번째에는 야후 배당을 다시 부르지 않음 */
  const beforeD = calls.fetch.filter(u => u.indexOf('range=2y') >= 0).length;
  api.refreshDividends_(ss, {});
  const afterD = calls.fetch.filter(u => u.indexOf('range=2y') >= 0).length;
  ok('배당 6시간 캐시로 재호출 없음', afterD === beforeD, beforeD + ' -> ' + afterD);

  /* 사용자가 채운 주당확정·지급일·메모는 그 달에 그대로 보존 */
  const samRows = rowsOf('삼성전자');
  const q1RowIdx = divRows().findIndex(r => String(r[0]).trim() === '삼성전자' && Number(r[1]) === q1) + 2;
  const shD = ss.getSheetByName(T.dividends);
  shD.getRange(q1RowIdx, 4).setValue(400);
  shD.getRange(q1RowIdx, 7).setValue('2026-04-20');
  shD.getRange(q1RowIdx, 8).setValue('공시 확정');
  api.refreshDividends_(ss, {});
  const kept = rowsOf('삼성전자').filter(r => Number(r[1]) === q1)[0];
  ok('사용자 확정·지급일·메모 보존', Number(kept[3]) === 400 && String(kept[6]) === '2026-04-20' && String(kept[7]) === '공시 확정', JSON.stringify(kept));

  /* 더 사면 모든 달의 수량이 따라감 */
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-20', '삼성전자', '매수', 10, 't5')]);
  api.refreshDividends_(ss, {});
  ok('수량 자동 업데이트(25주)', rowsOf('삼성전자').every(r => Number(r[4]) === 25), JSON.stringify(rowsOf('삼성전자').map(r => r[4])));
  ok('보존 필드는 그대로', Number(rowsOf('삼성전자').filter(r => Number(r[1]) === q1)[0][3]) === 400);

  /* 야후 배당 금액이 바뀌면 주당예상만 그 달 갱신 */
  DIV_EVENTS['005930'][0].amount = 380;
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  api.refreshDividends_(ss, {});
  const changed = rowsOf('삼성전자').filter(r => Number(r[1]) === q1)[0];
  ok('금액 바뀐 달만 주당예상 갱신', Number(changed[2]) === 380, changed[2]);
  ok('확정값은 그대로(400)', Number(changed[3]) === 400, changed[3]);
  DIV_EVENTS['005930'][0].amount = 361;

  /* 지급하지 않은 달이 생기면 → 사용자 값이 없으면 행 삭제, 있으면 수량 0 보존 */
  const dropEvent = DIV_EVENTS['005930'].pop();          /* 11개월 전(12월) 지급분 제거 */
  const dropMonthNo = monthOf(dropEvent.monthsBack);
  const dropRowIdx = divRows().findIndex(r => String(r[0]).trim() === '삼성전자' && Number(r[1]) === dropMonthNo) + 2;
  ss.getSheetByName(T.dividends).getRange(dropRowIdx, 4).setValue(777);
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  api.refreshDividends_(ss, {});
  const afterDrop = rowsOf('삼성전자');
  ok('사라진 달의 값 없는 자동 행 정리', afterDrop.filter(r => Number(r[1]) === dropMonthNo && Number(r[4]) > 0).length === 0, JSON.stringify(afterDrop.map(r => [r[1], r[4]])));
  ok('사라진 달도 사용자가 채운 행은 수량 0으로 보존', (() => {
    const keep = afterDrop.filter(r => Number(r[1]) === dropMonthNo)[0];
    return !!keep && Number(keep[4]) === 0 && Number(keep[3]) === 777;
  })(), JSON.stringify(afterDrop));
  ok('남은 달은 그대로 살아 있음', afterDrop.filter(r => Number(r[1]) !== dropMonthNo && Number(r[4]) === 25).length === 3, JSON.stringify(afterDrop.map(r => [r[1], r[4]])));
  DIV_EVENTS['005930'].push(dropEvent);
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);

  /* 전량 매도 — 사용자가 채운 값이 있는 자동 행은 수량 0으로 보존 */
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-25', '삼성전자', '매도', 25, 't6')]);
  api.refreshDividends_(ss, {});
  const sold = rowsOf('삼성전자');
  ok('전량 매도 후에도 값 있는 행 보존', sold.length >= 1, JSON.stringify(sold));
  ok('보존 행 수량은 0', sold.every(r => Number(r[4]) === 0), JSON.stringify(sold.map(r => r[4])));

  /* 사용자가 안 채운 자동 행은 보유 0이 되면 정리 */
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-26', 'SK텔레콤', '매수', 30, 't7')]);
  api.refreshDividends_(ss, {});
  const skt = rowsOf('SK텔레콤');
  ok('새 종목 자동 행 생성', skt.length === 1 && String(skt[0][8]) === 'auto-017670-' + monthOf(11), JSON.stringify(skt));
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-27', 'SK텔레콤', '매도', 30, 't8')]);
  api.refreshDividends_(ss, {});
  ok('값 없는 자동 행은 매도 후 삭제', rowsOf('SK텔레콤').length === 0, JSON.stringify(rowsOf('SK텔레콤')));

  /* 사용자가 직접 넣은 행이 있으면 같은 달 자동 행을 만들지 않음 */
  const shD2 = ss.getSheetByName(T.dividends);
  shD2.getRange(shD2.getLastRow() + 1, 1, 1, 9).setValues([['삼성전자', monthOf(2), 361, '', 10, '', '', '내가 직접 넣은 행', 'u-manual']]);
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-28', '삼성전자', '매수', 10, 't9')]);
  api.refreshDividends_(ss, {});
  const sam2 = rowsOf('삼성전자');
  ok('직접 넣은 행과 이중 계산 안 함', sam2.filter(r => /^auto-/.test(String(r[8])) && Number(r[1]) === monthOf(2) && Number(r[4]) > 0).length === 0, JSON.stringify(sam2));
  ok('직접 넣은 행은 그대로', !!sam2.filter(r => String(r[8]) === 'u-manual' && String(r[7]) === '내가 직접 넣은 행')[0], JSON.stringify(sam2));

  /* 코드를 못 받은 종목도 기존 행을 유지 (야후·네이버 모두 실패) */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shT3 = ss.insertSheet(T.trades);
  shT3.getRange(1, 1, 1, 13).setValues([HDR]);
  shT3.getRange(2, 1, 1, 13).setValues([tr('2026-05-12', '삼성전자', '매수', 20, 't1')]);
  const shD3 = ss.insertSheet(T.dividends);
  shD3.getRange(1, 1, 1, 9).setValues([['종목명', '월', '주당예상', '주당확정', '수량', '배당기준일', '지급일', '메모', 'ID']]);
  shD3.getRange(2, 1, 1, 9).setValues([['삼성전자', 12, 350, '', 20, '', '', '', 'auto-005930-12']]);
  flags.yahoo = false;
  flags.naver = false;
  const dFail = api.refreshDividends_(ss, {});
  ok('소스 모두 실패해도 기존 행 유지', (() => {
    const r = ss.getSheetByName(T.dividends).getRange(2, 1, 1, 9).getValues()[0];
    return String(r[8]) === 'auto-005930-12' && Number(r[2]) === 350;
  })(), JSON.stringify(ss.getSheetByName(T.dividends).getRange(2, 1, 1, 9).getValues()));
  ok('실패 집계', dFail.failed === 1, JSON.stringify({ failed: dFail.failed }));
  flags.yahoo = true;
  flags.naver = true;

  /* 야후가 응답 못 하고 아직 행이 없으면 네이버 DPS·결산월로 대신 */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shT4 = ss.insertSheet(T.trades);
  shT4.getRange(1, 1, 1, 13).setValues([HDR]);
  shT4.getRange(2, 1, 1, 13).setValues([tr('2026-05-12', 'KB금융', '매수', 10, 't1')]);
  flags.yahoo = false;
  const dNav = api.refreshDividends_(ss, {});
  const kbRows = (() => {
    const sh = ss.getSheetByName(T.dividends);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues().filter(r => String(r[0]).trim());
  })();
  ok('야후 실패 → 네이버 DPS·결산월로 행 생성', kbRows.length === 1 && String(kbRows[0][8]) === 'auto-105560-12' && Number(kbRows[0][2]) === 850, JSON.stringify(kbRows));
  flags.yahoo = true;

  /* ---------------------------------------------------------------- 7) 저장·불러오기 왕복 */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const body = {
    action: 'save',
    data: {
      settings: { principal: 12000000, loanBase: 0, maintenanceRatio: 140, concWarn: 30, concDanger: 45 },
      prices: { '삼성전자': 76000 },
      sectors: { '삼성전자': '반도체' },
      customReasons: { buy: ['자사주 매입'], sell: [], div: [] },
      trades: [
        { id: 'a1', date: '2026-05-12', name: '삼성전자', side: 'buy', qty: 20, price: 68000, funding: 'cash', reasons: ['저평가(PER·PBR)', '자사주 매입'], mood: '보통', horizon: '중기', rule: '+12%', memo: '메모' },
        { id: 'a2', date: '2026-09-09', name: '삼성전자', side: 'sell', qty: 5, price: 79000, funding: 'cash', reasons: ['목표수익 도달'], mood: '과열', horizon: '단기', rule: '', memo: '' },
        { id: 'i1-x1', date: '2026-11-01', name: '현대차', side: 'init', qty: 10, price: 180000, funding: 'cash', prin: true, reasons: [], mood: '', horizon: '장기', rule: '', memo: '' }
      ],
      dividends: [{ id: 'd1', name: '삼성전자', month: 4, expectedPer: 361, confirmedPer: 361, qty: 20, exDate: '2026-03-31', payDate: '2026-04-20', note: '' }],
      gurus: [{ id: 'g1', author: '김봉수', title: '배당은 현금흐름', tags: ['배당'], points: ['요지1', '요지2'], src: '아카이브' }],
      curve: [{ date: '2026-05-31', total: 12010000, principal: 12000000 }]
    }
  };
  const sv = api.saveAll_(body);
  ok('saveAll_ ok', sv && sv.ok === true);
  ok('saveAll_ 시세 함께 반환', sv.prices && sv.prices['삼성전자'] === 171900, JSON.stringify(sv.prices));
  ok('saveAll_ codes 반환', sv.codes && sv.codes['현대차'] === '005380', JSON.stringify(sv.codes));
  ok('매매기록 탭 생성', !!ss.getSheetByName(T.trades));
  ok('설정 탭에 이유태그 행', (() => {
    const sh = ss.getSheetByName(T.settings);
    const vals = sh.getRange(1, 1, sh.getLastRow(), 3).getValues();
    const row = vals.filter(r => String(r[0]) === '이유태그')[0];
    return !!row && String(row[1]).indexOf('자사주 매입') >= 0;
  })(), '이유태그 행 없음');
  ok('저장 뒤 자동 배당 행 생성', (() => {
    const sh = ss.getSheetByName(T.dividends);
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues();
    const autos = vals.filter(r => /^auto-005930-/.test(String(r[8])));
    return autos.length >= 3 && autos.every(r => Number(r[4]) === 15);
  })(), JSON.stringify(ss.getSheetByName(T.dividends).getRange(2, 1, Math.max(1, ss.getSheetByName(T.dividends).getLastRow() - 1), 9).getValues()));

  const ld = api.loadAll_();
  ok('loadAll_ trades 3건', ld.data.trades.length === 3, ld.data.trades.length);
  const sellBack = ld.data.trades.filter(t => t.side === 'sell')[0];
  ok('판 이유 보존', sellBack && sellBack.reasons[0] === '목표수익 도달', JSON.stringify(sellBack && sellBack.reasons));
  const buyBack = ld.data.trades.filter(t => t.id === 'a1')[0];
  ok('직접 입력 태그 보존', buyBack && buyBack.reasons.indexOf('자사주 매입') >= 0, JSON.stringify(buyBack && buyBack.reasons));
  const initBack = ld.data.trades.filter(t => t.side === 'init')[0];
  ok('초기보유 구분 보존 + 원금 포함', !!initBack && initBack.prin === true, JSON.stringify(initBack && initBack.prin));
  ok('customReasons 왕복', ld.data.customReasons && ld.data.customReasons.buy && ld.data.customReasons.buy[0] === '자사주 매입', JSON.stringify(ld.data.customReasons));
  ok('섹터 왕복', ld.data.sectors['삼성전자'] === '반도체', JSON.stringify(ld.data.sectors));
  ok('설정 숫자 왕복', Number(ld.data.settings.principal) === 12000000, ld.data.settings.principal);
  ok('달별 자동 배당 행이 함께 읽힘', (ld.data.dividends || []).filter(x => /^auto-005930-/.test(x.id)).length >= 3, JSON.stringify((ld.data.dividends || []).map(x => x.id)));

  /* 기기가 모르는 자동 행을 저장해도 지워지지 않음 */
  const sv2 = api.saveAll_({ data: {
    settings: { principal: 12000000 },
    prices: {},
    trades: [{ id: 'a1', date: '2026-05-12', name: '삼성전자', side: 'buy', qty: 20, price: 68000, funding: 'cash', reasons: [], mood: '보통', horizon: '중기', rule: '', memo: '' }],
    dividends: []
  } });
  ok('앱이 auto 행을 몰라도 보존', sv2.ok === true && (() => {
    const sh = ss.getSheetByName(T.dividends);
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues();
    return vals.filter(r => /^auto-005930-/.test(String(r[8]))).length >= 3;
  })(), JSON.stringify(sv2.error || ''));

  /* 다른 기기에서 채운 확정값을 기기의 예전 사본이 지우지 않음 */
  const shDq = ss.getSheetByName(T.dividends);
  const allQ = shDq.getRange(2, 1, shDq.getLastRow() - 1, 9).getValues();
  const kbIdx = allQ.findIndex(r => /^auto-005930-/.test(String(r[8]))) + 2;
  shDq.getRange(kbIdx, 4).setValue(390);
  shDq.getRange(kbIdx, 8).setValue('다른 기기에서 적은 메모');
  const thatId = String(shDq.getRange(kbIdx, 9).getValue());
  api.saveAll_({ data: {
    settings: { principal: 12000000 },
    prices: {},
    trades: [{ id: 'a1', date: '2026-05-12', name: '삼성전자', side: 'buy', qty: 20, price: 68000, funding: 'cash', reasons: [], mood: '보통', horizon: '중기', rule: '', memo: '' }],
    dividends: [{ id: thatId, name: '삼성전자', month: 3, expectedPer: 0, confirmedPer: null, qty: 20, exDate: '', payDate: '', note: '' }]
  } });
  const kbAfter = shDq.getRange(2, 1, shDq.getLastRow() - 1, 9).getValues().filter(r => String(r[8]) === thatId)[0];
  ok('기기 사본이 다른 기기의 확정·메모를 지우지 않음', !!kbAfter && Number(kbAfter[3]) === 390 && String(kbAfter[7]) === '다른 기기에서 적은 메모', JSON.stringify(kbAfter));
  ok('저장 뒤에도 주당예상은 시세 소스 값', !!kbAfter && Number(kbAfter[2]) === 361, JSON.stringify(kbAfter));

  /* loadAll_(refresh) — 앱을 열 때 한 번에 최신화 */
  const ld2 = api.loadAll_({ refresh: true });
  ok('loadAll_(refresh) 에 배당 포함', Array.isArray(ld2.data.dividends) && ld2.data.dividends.length >= 2, JSON.stringify((ld2.data.dividends || []).map(x => x.id)));
  ok('loadAll_(refresh) 현재가 포함', !!ld2.data.prices['삼성전자'], JSON.stringify(ld2.data.prices));

  /* ID 없는 옛 배당 행 — 불러오기와 새로고침이 같은 고정 ID를 써서 중복이 생기지 않는다 */
  const shDo = ss.getSheetByName(T.dividends);
  shDo.getRange(shDo.getLastRow() + 1, 1, 1, 9).setValues([['LG유플러스', 6, 300, '', 5, '', '', '옛 행', '']]);
  const ldOld = api.loadAll_().data.dividends.filter(x => x.name === 'LG유플러스')[0];
  const rfOld = api.refreshDividends_(ss, {}).dividends.filter(x => x.name === 'LG유플러스')[0];
  ok('ID 없는 옛 행: 불러오기·새로고침 ID 일치', !!ldOld && !!rfOld && ldOld.id === rfOld.id, [ldOld && ldOld.id, rfOld && rfOld.id]);

  /* ---------------------------------------------------------------- 8) 안전장치·실행 시간 */
  const rej = api.saveAll_({ data: { settings: { principal: 0 }, trades: [], dividends: [] } });
  ok('빈 저장은 거부', rej.ok === false, JSON.stringify(rej));

  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const beforeFetch = calls.fetch.length;
  const limP = api.refreshPrices_(ss, { deadline: Date.now() - 1000 });
  ok('마감 지나면 현재가 호출 생략', calls.fetch.length === beforeFetch, calls.fetch.length - beforeFetch);
  ok('생략해도 partial 표시', limP.partial === true && limP.ok === true, JSON.stringify(limP));
  const limD = api.refreshDividends_(ss, {}, { deadline: Date.now() - 1000 });
  ok('마감 지나면 배당 호출 생략', calls.fetch.length === beforeFetch, calls.fetch.length - beforeFetch);
  ok('배당 skip 집계', limD.skipped >= 1 && limD.partial === true, JSON.stringify({ skipped: limD.skipped }));

  /* ---------------------------------------------------------------- 9) 자가 진단 */
  const dg = api.diag_();
  ok('diag_ 소스 점검', dg.ok === true && dg.sources.krx.ok === true && !!dg.sources.yahooPrice && !!dg.sources.naverPoll, JSON.stringify(dg.sources));
  ok('diag_ 종목별 결과', Array.isArray(dg.sample) && dg.sample.length >= 1, JSON.stringify(dg.sample));

  /* 종목코드 표가 없어도 네이버 검색으로 버틴다 */
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  flags.krx = false;
  const noKrx = api.lookupStock_('새로상장');
  ok('표 없음 → 네이버 검색 폴백', noKrx.code === '123456' && noKrx.market === 'KQ', JSON.stringify(noKrx));
  flags.krx = true;

  return out;
})()
