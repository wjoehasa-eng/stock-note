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
    KQ: [['092460', '예시코스닥'], ['241520', '예시바이오'], ['101930', '인화정공']]
  };
  for (let i = 0; i < 60; i++) {
    const code = String(900000 + i);
    (i % 2 ? KRX.KQ : KRX.KS).push([code, '예시종목' + i]);
  }
  const PRICES = {
    '005930.KS': 171900, '017670.KS': 56200, '105560.KS': 88500, '088980.KS': 12450,
    '005380.KS': 210000, '003570.KS': 30150, '092460.KQ': 12020, '241520.KQ': 6340, '101930.KQ': 25000
  };
  const NAMES = { '005930': '삼성전자', '017670': 'SK텔레콤', '105560': 'KB금융', '088980': '맥쿼리인프라', '005380': '현대차', '003570': '예시코스피', '092460': '예시코스닥', '101930': '인화정공' };;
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
    '092460': [{ monthsBack: 11, day: 29, amount: 620 }],
    '101930': [
      { monthsBack: 2, day: 4, amount: 200 },     /* 중간배당 — 지급예정일이 9월 */
      { monthsBack: 11, day: 29, amount: 100 }     /* 결산배당 — 주총 다음 달 4월 수령 */
    ]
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
  const flags = { yahoo: true, yahooQ2: true, naver: true, krx: true, naverDisc: true };

  /* ---------------------------------------------------------------- 네이버 공시 목업
     실제 응답 모양 그대로: 목록은 배열, 본문은 <td><span>표</span></td> HTML 입니다.
     · basis/pay/agm/board 는 'YYYY-MM-DD' 또는 '-' — Code.gs 가 6·7·9·10번 칸을 읽습니다.
     · 배당기준일(배당락월) → 실제 수령월 변환을 확인하려고 종목마다 다르게 두었습니다. */
  const DISC = {};
  function ymd(y, m, d) { return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function yearFor(month) {
    const n = new Date();
    return month > (n.getUTCMonth() + 1) ? n.getUTCFullYear() - 1 : n.getUTCFullYear();
  }
  /* 결산(12월) 기준일은 다음 해 2월 말 주총 → 3월, 3월 말 주총 → 4월.
     분기(3·6·9월) 기준일은 그 두 달 뒤 이사회 → +15일이 같은 달에 남습니다. */
  function discForBasis(b, opts) {
    opts = opts || {};
    if (b === 12) {
      return { basis: ymd(yearFor(12), 12, 31), pay: opts.pay || '-',
               agm: opts.agm || ymd(yearFor(12) + 1, 3, 26), board: ymd(yearFor(12) + 1, 2, 26) };
    }
    const y = yearFor(b);
    const nm = b + 2 > 12 ? 1 : b + 2;
    const ny = b + 2 > 12 ? y + 1 : y;
    return { basis: ymd(y, b, 28), pay: opts.pay || '-', agm: opts.agm || '-', board: opts.board || ymd(ny, nm, 12) };
  }
  let discSeq = 9000;
  function discRec(title, f, datetime) {
    discSeq += 1;
    return { disclosureId: discSeq, title: title, datetime: datetime || '2026-01-01T06:50:00', f: f };
  }
  function discHtml_(f) {
    const row = (a, b) => '<tr><td colspan="2"><span>' + a + '</span></td><td><span>' + b + '</span></td></tr>';
    return '<div class="xforms"><div><div class="xforms_title"><div><span>현금ㆍ현물배당 결정</span></div></div>' +
      '<table><tbody>' +
      row('1. 배당구분', '분기배당') +
      row('2. 배당종류', '현금배당') +
      row('3. 1주당 배당금(원)', '400') +
      row('5. 배당금총액(원)', '4,616,441,000') +
      row('6. 배당기준일', f.basis || '-') +
      row('7. 배당금지급 예정일자', f.pay || '-') +
      row('8. 주주총회 개최여부', (f.agm && f.agm !== '-') ? '개최' : '미개최') +
      row('9. 주주총회 예정일자', f.agm || '-') +
      row('10. 이사회결의일(결정일)', f.board || '-') +
      '<tr><td colspan="2"><span>11. 기타 투자판단과 관련한 중요사항</span></td><td><span>-</span></td></tr>' +
      '</tbody></table></div></div>';
  }
  /* 삼성전자: 분기 4건 + 목록에서 걸러져야 할 '폐쇄' 공시 1건 */
  DISC['005930'] = [
    discRec('삼성전자(주) 현금ㆍ현물배당 결정', discForBasis(monthOf(2))),
    discRec('삼성전자(주) 현금ㆍ현물배당 결정', discForBasis(monthOf(5))),
    discRec('삼성전자(주) 현금ㆍ현물배당 결정', discForBasis(monthOf(8))),
    discRec('삼성전자(주) 현금ㆍ현물배당 결정', discForBasis(monthOf(11))),
    discRec('삼성전자(주) 현금ㆍ현물배당을 위한 주주명부폐쇄(기준일) 결정',
      { basis: ymd(yearFor(11), 11, 5), pay: '-', agm: '-', board: '-' })
  ];
  /* KB금융: 2월 기준일 + '지급 예정일자'가 있으면 그 달(2월) 그대로 — 폴백(4월)과 구분됩니다. */
  DISC['105560'] = [
    discRec('KB금융(주) 현금ㆍ현물배당 결정', discForBasis(2, { pay: ymd(yearFor(2), 2, 19) }))
  ];
  /* 한라IMS: 결산 12월 → 3월 주총(+21일) = 3월 수령 */
  DISC['092460'] = [
    discRec('한라아이엠에스(주) 현금ㆍ현물배당 결정',
      { basis: ymd(yearFor(12), 12, 31), pay: '-', agm: ymd(yearFor(12) + 1, 3, 26), board: ymd(yearFor(12) + 1, 2, 10) })
  ];
  /* 인화정공: 결산(12월 → 4월)과 중간배당(9월 기준일, 지급예정 9/19 → 9월) */
  DISC['101930'] = [
    discRec('인화정공(주) 현금ㆍ현물배당 결정', discForBasis(12)),
    discRec('인화정공(주) 현금ㆍ현물배당 결정(중간배당)',
      { basis: ymd(yearFor(9), 9, 5), pay: ymd(yearFor(9), 9, 19), agm: '-', board: ymd(yearFor(9), 8, 20) })
  ];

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
      if (url.indexOf('/disclosure?') >= 0) {
        if (!flags.naverDisc) return mk(403, '{}');
        const m = url.match(/api\/stock\/([^/]+)\/disclosure/);
        const code = decodeURIComponent((m || [])[1] || '');
        const rows = DISC[code];
        if (!rows) return mk(404, '[]');
        return mk(200, JSON.stringify(rows.map(r => ({
          itemCode: code, disclosureId: r.disclosureId, title: r.title, datetime: r.datetime, author: 'KOSCOM'
        }))));
      }
      if (/\/disclosure\/\d+/.test(url)) {
        if (!flags.naverDisc) return mk(403, '{}');
        const m = url.match(/api\/stock\/([^/]+)\/disclosure\/(\d+)/);
        const code = decodeURIComponent((m || [])[1] || '');
        const id = Number((m || [])[2]);
        const r = (DISC[code] || []).filter(x => x.disclosureId === id)[0];
        if (!r) return mk(404, '{}');
        return mk(200, JSON.stringify({ itemCode: code, disclosure: {
          itemCode: code, disclosureId: id, datetime: r.datetime, contents: discHtml_(r.f) } }));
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
      naverDisclosureList_: naverDisclosureList_, discRows_: discRows_, discDate_: discDate_,
      discFields_: discFields_, discPayMonth_: discPayMonth_, fallbackPayMonth_: fallbackPayMonth_,
      payMonthMap_: payMonthMap_, naverDividendPayMap_: naverDividendPayMap_, addDaysStr_: addDaysStr_,
      refreshPrices_: refreshPrices_, refreshDividends_: refreshDividends_, refreshMarket_: refreshMarket_,
      readPrices_: readPrices_, saveAll_: saveAll_, loadAll_: loadAll_, holdingsQty_: holdingsQty_,
      diag_: diag_, setCodeCell_: setCodeCell_, ensureHeader_: ensureHeader_, parseChecks_: parseChecks_,
      schema_: schema_
    };`)();
  out.version = api.BACKEND_VERSION;

  /* ---------------------------------------------------------------- 1) 버전·함수 */
  ok('버전이 1.6.0', api.BACKEND_VERSION === '1.6.0', api.BACKEND_VERSION);
  ['padCode6_', 'lookupStock_', 'krxIndex_', 'symFor_', 'yahooChart_', 'yahooPrice_',
   'yahooDividendMonths_', 'quotePrice_', 'refreshPrices_', 'refreshDividends_',
   'refreshMarket_', 'readPrices_', 'saveAll_', 'loadAll_', 'holdingsQty_', 'diag_',
   'discFields_', 'discPayMonth_', 'fallbackPayMonth_', 'payMonthMap_', 'naverDividendPayMap_'].forEach(fn => {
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

  /* ---------------------------------------------------------------- 4-2) 공시 → 실제 수령월 (v1.5.0) */
  {
    const f = api.discFields_(discHtml_({ basis: '2025-12-31', pay: '-', agm: '2026-03-26', board: '2026-02-26' }));
    ok('공시 파싱: 배당기준일', f.basis === '2025-12-31', JSON.stringify(f));
    ok('공시 파싱: 주총·이사회일', f.agm === '2026-03-26' && f.board === '2026-02-26', JSON.stringify(f));
    ok('공시 파싱: 지급예정 "-" 는 빈칸', f.pay === '', JSON.stringify(f));
    const g = api.discFields_(discHtml_({ basis: '2025-09-05', pay: '2025-09-19', agm: '-', board: '2025-08-20' }));
    ok('공시 파싱: 지급예정일 있는 건', g.pay === '2025-09-19' && g.basis === '2025-09-05', JSON.stringify(g));
  }
  ok('공시 날짜: 점·한글 표기도 읽기', api.discDate_('2025.12.31') === '2025-12-31' && api.discDate_('2025년 12월 31일') === '2025-12-31', api.discDate_('2025년 12월 31일'));
  ok('공시 날짜: 날짜가 아니면 빈칸', api.discDate_('-') === '' && api.discDate_('') === '', JSON.stringify(api.discDate_('-')));
  ok('날짜 더하기: 2/20 + 15일 = 3/7', api.addDaysStr_('2026-02-20', 15) === '2026-03-07', api.addDaysStr_('2026-02-20', 15));

  ok('수령월 ①: 지급예정일 그대로(9/19 → 9월)', api.discPayMonth_({ basis: '2025-09-05', pay: '2025-09-19', agm: '-', board: '2025-08-20' }) === 9, api.discPayMonth_({ basis: '2025-09-05', pay: '2025-09-19' }));
  ok('수령월 ②: 3월 말 주총 +21일 → 4월', api.discPayMonth_({ basis: '2025-12-31', pay: '', agm: '2026-03-26', board: '2026-02-26' }) === 4);
  ok('수령월 ②: 2월 말 주총 +21일 → 3월', api.discPayMonth_({ basis: '2025-12-31', pay: '', agm: '2026-02-27', board: '2026-01-29' }) === 3);
  ok('수령월 ③: 이사회 5/12 +15일 → 5월', api.discPayMonth_({ basis: '2026-03-31', pay: '', agm: '', board: '2026-05-12' }) === 5);
  ok('수령월 ③: 이사회 8/12 +15일 → 8월', api.discPayMonth_({ basis: '2026-06-30', pay: '', agm: '', board: '2026-08-12' }) === 8);
  ok('수령월 ③: 이사회 11/11 +15일 → 11월', api.discPayMonth_({ basis: '2026-09-30', pay: '', agm: '', board: '2026-11-11' }) === 11);
  ok('수령월: 날짜가 다 없으면 0', api.discPayMonth_({ basis: '2025-12-31', pay: '', agm: '', board: '' }) === 0);

  ok('폴백: 12→4 · 3→5 · 6→8 · 9→11', [api.fallbackPayMonth_(12), api.fallbackPayMonth_(3), api.fallbackPayMonth_(6), api.fallbackPayMonth_(9)].join() === '4,5,8,11');
  ok('폴백: 그 외 달은 +2개월', [api.fallbackPayMonth_(1), api.fallbackPayMonth_(2), api.fallbackPayMonth_(10), api.fallbackPayMonth_(11)].join() === '3,4,12,1');

  {
    const m = api.payMonthMap_({ 3: { per: 100, date: '2026-03-30' }, 6: { per: 200, date: '2026-06-29' } }, { 3: { pay: 5 }, 6: { pay: 8 } });
    ok('payMonthMap_: 공시 수령월로 이동', JSON.stringify(Object.keys(m.pay).map(Number).sort((a, b) => a - b)) === '[5,8]', JSON.stringify(m.pay));
    ok('payMonthMap_: 금액 유지', m.pay[5].per === 100 && m.pay[8].per === 200, JSON.stringify(m.pay));
    ok('payMonthMap_: 기준월 → 수령월 기록', JSON.stringify(m.shift) === '{"3":5,"6":8}', JSON.stringify(m.shift));
    ok('payMonthMap_: 공시 사용 집계', m.used === 2, m.used);
  }
  {
    const m = api.payMonthMap_({ 3: { per: 100 }, 6: { per: 200 } }, { 3: { pay: 5 }, 6: { pay: 5 } });
    ok('payMonthMap_: 같은 수령월이면 금액 합산', m.pay[5] && m.pay[5].per === 300, JSON.stringify(m.pay));
    ok('payMonthMap_: 합산 출처 보관', JSON.stringify(m.pay[5].from) === '[3,6]', JSON.stringify(m.pay[5]));
  }
  {
    const m = api.payMonthMap_({ 12: { per: 500 } }, null);
    ok('payMonthMap_: 공시 없으면 폴백 12→4', m.pay[4] && m.pay[4].per === 500 && m.used === 0, JSON.stringify(m));
  }

  {
    Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
    const map = api.naverDividendPayMap_('005930');
    ok('공시 맵: 삼성전자 기준월 4개', map && Object.keys(map).length === 4, JSON.stringify(map));
    ok('공시 맵: 12월 기준일 → 4월 수령', map && map[12] && map[12].pay === 4, JSON.stringify(map && map[12]));
    ok('공시 맵: 3월 기준일 → 5월 수령', map && map[3] && map[3].pay === 5, JSON.stringify(map && map[3]));
    ok('공시 맵: 폐쇄 공시는 걸러냄', map && !map[11], JSON.stringify(map));
  }
  {
    Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
    const map = api.naverDividendPayMap_('101930');
    ok('공시 맵: 인화정공 9월 → 9월(지급예정일)', map && map[9] && map[9].pay === 9, JSON.stringify(map));
    ok('공시 맵: 인화정공 12월 → 4월(주총+21일)', map && map[12] && map[12].pay === 4, JSON.stringify(map));
    const before = calls.fetch.filter(u => u.indexOf('/disclosure') >= 0).length;
    api.naverDividendPayMap_('101930');
    const after = calls.fetch.filter(u => u.indexOf('/disclosure') >= 0).length;
    ok('공시 6시간 캐시로 재호출 없음', after === before, before + ' -> ' + after);
  }
  {
    Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
    flags.naverDisc = false;
    ok('공시 목록을 못 받으면 null(폴백 사용)', api.naverDividendPayMap_('092460') === null);
    flags.naverDisc = true;
  }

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

  /* ---------------------------------------------------------------- 6) 배당 자동 (수령월 달별 행) */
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

  /* 야후 배당락월(3·6·9·12) → 공시 목업이 정하는 실제 수령월 */
  const q1 = monthOf(2), q2 = monthOf(5), q3 = monthOf(8), q4 = monthOf(11);
  ok('시험 전제: 배당락월은 3·6·9·12월', JSON.stringify([q1, q2, q3, q4].sort((a, b) => a - b)) === '[3,6,9,12]', JSON.stringify({ q1, q2, q3, q4 }));
  const PM = { 12: 4, 3: 5, 6: 8, 9: 11 };
  const p1 = PM[q1], p2 = PM[q2], p3 = PM[q3], p4 = PM[q4];
  const payList = [p1, p2, p3, p4].sort((a, b) => a - b);

  const d1 = api.refreshDividends_(ss, {});
  ok('배당 refresh ok', d1 && d1.ok === true, JSON.stringify(d1 && d1.error));
  ok('분기배당 종목은 달마다 행(4행)', rowsOf('삼성전자').length === 4 && d1.added === 4, 'rows=' + rowsOf('삼성전자').length + ' added=' + d1.added);
  const ids = rowsOf('삼성전자').map(r => String(r[8]))
    .sort((a, b) => Number(a.split('-').pop()) - Number(b.split('-').pop()));
  ok('자동 행 ID auto-{코드}-{수령월}', JSON.stringify(ids) === JSON.stringify(payList.map(m => 'auto-005930-' + m)), JSON.stringify({ ids, payList }));
  ok('배당락월(12월)이 아니라 수령월(4월) 행', !!rowsOf('삼성전자').filter(r => Number(r[1]) === p4)[0] && !rowsOf('삼성전자').filter(r => Number(r[1]) === q4)[0], JSON.stringify(rowsOf('삼성전자').map(r => r[1])));
  ok('주당예상 = 야후 배당액', rowsOf('삼성전자').every(r => Number(r[2]) === 361), JSON.stringify(rowsOf('삼성전자').map(r => r[2])));
  ok('수량 = 보유 15주', rowsOf('삼성전자').every(r => Number(r[4]) === 15), JSON.stringify(rowsOf('삼성전자').map(r => r[4])));
  ok('매도 끝난 종목은 행 없음', rowsOf('맥쿼리인프라').length === 0, JSON.stringify(divRows().map(r => r[0])));
  ok('무배당 종목은 행 없음', rowsOf('현대차').length === 0, JSON.stringify(divRows().map(r => r[0])));
  const item0 = (d1.items || []).filter(x => x.name === '삼성전자')[0];
  ok('응답 items: 달 목록', !!item0 && item0.months.length === 4 && item0.dps === 1444, JSON.stringify(item0));
  ok('응답 items: payMonths = 수령월', !!item0 && JSON.stringify(item0.payMonths) === JSON.stringify(payList), JSON.stringify(item0 && item0.payMonths));
  ok('응답 items: 공시로 맞춘 출처', !!item0 && String(item0.source).indexOf('disclosure') >= 0, item0 && item0.source);

  /* 6시간 캐시 — 두 번째에는 야후 배당·공시를 다시 부르지 않음 */
  const beforeD = calls.fetch.filter(u => u.indexOf('range=2y') >= 0).length;
  const beforeDisc = calls.fetch.filter(u => u.indexOf('/disclosure') >= 0).length;
  api.refreshDividends_(ss, {});
  const afterD = calls.fetch.filter(u => u.indexOf('range=2y') >= 0).length;
  const afterDisc = calls.fetch.filter(u => u.indexOf('/disclosure') >= 0).length;
  ok('배당 6시간 캐시로 재호출 없음', afterD === beforeD, beforeD + ' -> ' + afterD);
  ok('공시 6시간 캐시로 재호출 없음', afterDisc === beforeDisc, beforeDisc + ' -> ' + afterDisc);

  /* 사용자가 채운 주당확정·지급일·메모는 그 달에 그대로 보존 */
  const q1RowIdx = divRows().findIndex(r => String(r[0]).trim() === '삼성전자' && Number(r[1]) === p1) + 2;
  const shD = ss.getSheetByName(T.dividends);
  shD.getRange(q1RowIdx, 4).setValue(400);
  shD.getRange(q1RowIdx, 7).setValue('2026-04-20');
  shD.getRange(q1RowIdx, 8).setValue('공시 확정');
  api.refreshDividends_(ss, {});
  const kept = rowsOf('삼성전자').filter(r => Number(r[1]) === p1)[0];
  ok('사용자 확정·지급일·메모 보존', Number(kept[3]) === 400 && String(kept[6]) === '2026-04-20' && String(kept[7]) === '공시 확정', JSON.stringify(kept));

  /* 더 사면 모든 달의 수량이 따라감 */
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-20', '삼성전자', '매수', 10, 't5')]);
  api.refreshDividends_(ss, {});
  ok('수량 자동 업데이트(25주)', rowsOf('삼성전자').every(r => Number(r[4]) === 25), JSON.stringify(rowsOf('삼성전자').map(r => r[4])));
  ok('보존 필드는 그대로', Number(rowsOf('삼성전자').filter(r => Number(r[1]) === p1)[0][3]) === 400);

  /* 야후 배당 금액이 바뀌면 주당예상만 그 달 갱신 */
  DIV_EVENTS['005930'][0].amount = 380;
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  api.refreshDividends_(ss, {});
  const changed = rowsOf('삼성전자').filter(r => Number(r[1]) === p1)[0];
  ok('금액 바뀐 달만 주당예상 갱신', Number(changed[2]) === 380, changed[2]);
  ok('확정값은 그대로(400)', Number(changed[3]) === 400, changed[3]);
  DIV_EVENTS['005930'][0].amount = 361;

  /* 지급하지 않은 달이 생기면 → 사용자 값이 없으면 행 삭제, 있으면 수량 0 보존 */
  const dropEvent = DIV_EVENTS['005930'].pop();          /* 11개월 전(12월) 지급분 제거 */
  const dropMonthNo = PM[monthOf(dropEvent.monthsBack)]; /* 12월 배당락 → 4월 수령 */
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
  ok('새 종목 자동 행 생성', skt.length === 1 && String(skt[0][8]) === 'auto-017670-' + PM[monthOf(11)], JSON.stringify(skt));
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-27', 'SK텔레콤', '매도', 30, 't8')]);
  api.refreshDividends_(ss, {});
  ok('값 없는 자동 행은 매도 후 삭제', rowsOf('SK텔레콤').length === 0, JSON.stringify(rowsOf('SK텔레콤')));

  /* 사용자가 직접 넣은 행이 있으면 같은 달 자동 행을 만들지 않음 */
  const shD2 = ss.getSheetByName(T.dividends);
  shD2.getRange(shD2.getLastRow() + 1, 1, 1, 9).setValues([['삼성전자', p1, 361, '', 10, '', '', '내가 직접 넣은 행', 'u-manual']]);
  shT2.getRange(shT2.getLastRow() + 1, 1, 1, 13).setValues([tr('2026-11-28', '삼성전자', '매수', 10, 't9')]);
  api.refreshDividends_(ss, {});
  const sam2 = rowsOf('삼성전자');
  ok('직접 넣은 행과 이중 계산 안 함', sam2.filter(r => /^auto-/.test(String(r[8])) && Number(r[1]) === p1 && Number(r[4]) > 0).length === 0, JSON.stringify(sam2));
  ok('직접 넣은 행은 그대로', !!sam2.filter(r => String(r[8]) === 'u-manual' && String(r[7]) === '내가 직접 넣은 행')[0], JSON.stringify(sam2));

  /* 코드를 못 받은 종목도 기존 행을 유지 (야후·네이버·공시 모두 실패) */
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
  flags.naverDisc = false;
  const dFail = api.refreshDividends_(ss, {});
  ok('소스 모두 실패해도 기존 행 유지', (() => {
    const r = ss.getSheetByName(T.dividends).getRange(2, 1, 1, 9).getValues()[0];
    return String(r[8]) === 'auto-005930-12' && Number(r[2]) === 350;
  })(), JSON.stringify(ss.getSheetByName(T.dividends).getRange(2, 1, 1, 9).getValues()));
  ok('실패 집계', dFail.failed === 1, JSON.stringify({ failed: dFail.failed }));
  flags.yahoo = true;
  flags.naver = true;
  flags.naverDisc = true;

  /* 야후가 응답 못 하고 아직 행이 없으면 네이버 DPS·결산월로 대신 (12월 → 폴백 4월) */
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
  ok('야후 실패 → 네이버 DPS·결산월로 행 생성(수령월 4월)', kbRows.length === 1 && String(kbRows[0][8]) === 'auto-105560-4' && Number(kbRows[0][2]) === 850, JSON.stringify(kbRows));
  flags.yahoo = true;

  /* 공시의 '지급 예정일자'가 있으면 폴백(2월→4월)이 아니라 그 달 그대로 */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shT5 = ss.insertSheet(T.trades);
  shT5.getRange(1, 1, 1, 13).setValues([HDR]);
  shT5.getRange(2, 1, 1, 13).setValues([tr('2026-05-12', 'KB금융', '매수', 10, 't1')]);
  api.refreshDividends_(ss, {});
  const kbPay = (() => {
    const sh = ss.getSheetByName(T.dividends);
    return sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 9).getValues().filter(r => String(r[0]).trim());
  })();
  ok('지급예정일이 있으면 그 달(2월) 수령', kbPay.length === 1 && String(kbPay[0][8]) === 'auto-105560-2', JSON.stringify({ rows: kbPay, yahooMonth: monthOf(9) }));

  /* 인화정공 — 결산(12월→4월)과 중간배당(9월→9월, 지급예정일 그대로) */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shT6 = ss.insertSheet(T.trades);
  shT6.getRange(1, 1, 1, 13).setValues([HDR]);
  shT6.getRange(2, 1, 1, 13).setValues([tr('2026-05-12', '인화정공', '매수', 10, 't1')]);
  const dIn = api.refreshDividends_(ss, {});
  const inRows = (() => {
    const sh = ss.getSheetByName(T.dividends);
    return sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 9).getValues().filter(r => String(r[0]).trim());
  })();
  ok('인화정공: 9월·4월 두 행', JSON.stringify(inRows.map(r => Number(r[1])).sort((a, b) => a - b)) === '[4,9]', JSON.stringify(inRows.map(r => [r[1], r[2]])));
  ok('인화정공: 9월은 지급예정일 그대로', (() => {
    const r = inRows.filter(x => Number(x[1]) === 9)[0];
    return !!r && Number(r[2]) === 200;
  })(), JSON.stringify(inRows));
  ok('인화정공: 12월은 4월로', (() => {
    const r = inRows.filter(x => Number(x[1]) === 4)[0];
    return !!r && Number(r[2]) === 100;
  })(), JSON.stringify(inRows));

  /* v1.4.0 이 만든 배당락월 행(auto-005930-12)이 v1.5.0 수령월 행으로 옮겨지고
     그 행에 채워 둔 확정값·메모도 함께 따라갑니다. */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shT7 = ss.insertSheet(T.trades);
  shT7.getRange(1, 1, 1, 13).setValues([HDR]);
  shT7.getRange(2, 1, 1, 13).setValues([tr('2026-05-12', '삼성전자', '매수', 20, 't1')]);
  const shD7 = ss.insertSheet(T.dividends);
  shD7.getRange(1, 1, 1, 9).setValues([['종목명', '월', '주당예상', '주당확정', '수량', '배당기준일', '지급일', '메모', 'ID']]);
  shD7.getRange(2, 1, 1, 9).setValues([['삼성전자', 12, 350, 355, 20, '2025-12-31', '', '작년 결산 확정', 'auto-005930-12']]);
  api.refreshDividends_(ss, {});
  const migRows = ss.getSheetByName(T.dividends).getRange(2, 1, ss.getSheetByName(T.dividends).getLastRow() - 1, 9).getValues();
  ok('옛 12월 행이 사라짐', !migRows.filter(r => String(r[8]) === 'auto-005930-12')[0], JSON.stringify(migRows.map(r => r[8])));
  ok('새 4월 행이 생김', !!migRows.filter(r => String(r[8]) === 'auto-005930-4')[0], JSON.stringify(migRows.map(r => r[8])));
  ok('옛 행의 확정값·메모가 4월 행으로 이동', (() => {
    const r = migRows.filter(x => String(x[8]) === 'auto-005930-4')[0];
    return !!r && Number(r[3]) === 355 && String(r[7]) === '작년 결산 확정' && String(r[5]) === '2025-12-31';
  })(), JSON.stringify(migRows));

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
  const thatMonth = Number(shDq.getRange(kbIdx, 2).getValue());
  api.saveAll_({ data: {
    settings: { principal: 12000000 },
    prices: {},
    trades: [{ id: 'a1', date: '2026-05-12', name: '삼성전자', side: 'buy', qty: 20, price: 68000, funding: 'cash', reasons: [], mood: '보통', horizon: '중기', rule: '', memo: '' }],
    dividends: [{ id: thatId, name: '삼성전자', month: thatMonth, expectedPer: 0, confirmedPer: null, qty: 20, exDate: '', payDate: '', note: '' }]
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

  /* ---------------------------------------------------------------- 7-2) v1.6.0 새 열 왕복 (확신도·체크·점수·아카이브·원장·기실현) */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const full = {
    action: 'save',
    data: {
      settings: { principal: 12000000, loanBase: 0, maintenanceRatio: 140, concWarn: 30, concDanger: 45,
        priorRealized: -780000, priorDiv: 120000 },
      prices: { '삼성전자': 76000 }, sectors: { '삼성전자': '반도체' },
      customReasons: { buy: [], sell: [], div: [] },
      cashflows: [
        { id: 'cf1', date: '2026-01-05', type: 'in', amount: 10000000, memo: '초기 투자금' },
        { id: 'cf2', date: '2026-05-02', type: 'out', amount: 500000, memo: '생활비 인출' }
      ],
      trades: [
        { id: 'n1', date: '2026-05-12', name: '삼성전자', side: 'buy', qty: 20, price: 68000, funding: 'cash',
          reasons: ['저평가(PER·PBR)'], mood: '보통', horizon: '장기', rule: '+18%', memo: '분할 1차',
          confidence: 4, checks: [true, true, false, true], disciplineScore: 75 },
        { id: 'n2', date: '2026-06-02', name: 'KB금융', side: 'buy', qty: 10, price: 77000, funding: 'cash',
          reasons: ['배당 매력'], mood: '공포', horizon: '장기', rule: '', memo: '',
          confidence: 2, checks: [false, false, false, false], disciplineScore: 0 },
        { id: 'n3', date: '2026-06-03', name: 'SK텔레콤', side: 'div', qty: 10, price: 500, funding: 'cash',
          reasons: ['정기 배당'], mood: '보통', horizon: '장기', rule: '', memo: '',
          confidence: 3, checks: null, disciplineScore: null }
      ],
      dividends: [], curve: [],
      gurus: [
        { id: 'ga', author: '내 원칙', src: '2026-09-15 복기 노트', url: 'https://example.com/note',
          title: '수익화 직후 재매수 금지', tags: ['불안·조급(FOMO)'], triggers: ['과열 매수', '추격매수'],
          points: ['1주일 냉각 기간', '추격 재매수는 평단만 높인다'], excerpt: '삼성전자를 재매수했다가 물린 경험.' }
      ]
    }
  };
  const svf = api.saveAll_(full);
  ok('v1.6.0 saveAll_ ok', svf && svf.ok === true, JSON.stringify(svf && svf.error));

  const shTr = ss.getSheetByName(T.trades);
  const hdrNew = shTr.getRange(1, 1, 1, 16).getValues()[0];
  ok('매매기록 머리글 16열', hdrNew.join('|') === ['날짜','종목명','구분','수량','단가','금액','재원','이유태그','분위기','목표기간','매도조건','메모','ID','확신도','자가점검','규율점수'].join('|'), JSON.stringify(hdrNew));
  const tr1 = shTr.getRange(2, 1, 1, 16).getValues()[0];
  ok('확신도 열(4)', Number(tr1[13]) === 4, JSON.stringify(tr1));
  ok('자가점검 열(JSON)', String(tr1[14]) === '[true,true,false,true]', String(tr1[14]));
  ok('규율점수 열(75)', Number(tr1[15]) === 75, tr1[15]);
  const tr2 = shTr.getRange(3, 1, 1, 16).getValues()[0];
  const tr3 = shTr.getRange(4, 1, 1, 16).getValues()[0];
  ok('0점도 그대로 저장', Number(tr2[15]) === 0, tr2[15]);
  ok('체크 없는 배당 행은 빈칸', String(tr3[14]) === '' && String(tr3[15]) === '', JSON.stringify([tr3[14], tr3[15]]));

  const shG0 = ss.getSheetByName(T.gurus);
  const ghNew = shG0.getRange(1, 1, 1, 9).getValues()[0];
  ok('고수매칭 머리글 9열', ghNew.join('|') === ['저자','제목','태그','핵심요지','출처','ID','트리거','발췌','링크'].join('|'), JSON.stringify(ghNew));
  const gRow = shG0.getRange(2, 1, 1, 9).getValues()[0];
  ok('트리거 열', String(gRow[6]) === '과열 매수, 추격매수', String(gRow[6]));
  ok('발췌·링크 열', String(gRow[7]).indexOf('재매수') >= 0 && String(gRow[8]) === 'https://example.com/note', JSON.stringify([gRow[7], gRow[8]]));

  const shS0 = ss.getSheetByName(T.settings);
  const sVals = shS0.getRange(1, 1, shS0.getLastRow(), 3).getValues();
  const rowOfS = (k) => sVals.filter(r => String(r[0]) === k)[0];
  ok('설정에 기실현매도손익(음수)', Number((rowOfS('기실현매도손익') || [])[1]) === -780000, JSON.stringify(rowOfS('기실현매도손익')));
  ok('설정에 기존누적배당', Number((rowOfS('기존누적배당') || [])[1]) === 120000, JSON.stringify(rowOfS('기존누적배당')));
  ok('설정에 입출금원장(JSON)', (() => {
    const r = rowOfS('입출금원장');
    if (!r) return false;
    const j = JSON.parse(String(r[1]));
    return Array.isArray(j) && j.length === 2 && j[1].type === 'out' && j[0].amount === 10000000;
  })(), JSON.stringify(rowOfS('입출금원장')));

  /* 새 기기·재설치처럼 시트만 보고 다시 읽기 */
  const back = api.loadAll_();
  const bt = back.data.trades.filter(t => t.id === 'n1')[0];
  ok('확신도 복원', !!bt && bt.confidence === 4, JSON.stringify(bt && bt.confidence));
  ok('자가점검 복원', !!bt && JSON.stringify(bt.checks) === '[true,true,false,true]', JSON.stringify(bt && bt.checks));
  ok('규율점수 복원', !!bt && bt.disciplineScore === 75, JSON.stringify(bt && bt.disciplineScore));
  const bt0 = back.data.trades.filter(t => t.id === 'n2')[0];
  ok('규율점수 0 복원', !!bt0 && bt0.disciplineScore === 0, JSON.stringify(bt0 && bt0.disciplineScore));
  const bg = back.data.gurus[0];
  ok('아카이브 트리거 복원', !!bg && JSON.stringify(bg.triggers) === JSON.stringify(['과열 매수', '추격매수']), JSON.stringify(bg && bg.triggers));
  ok('아카이브 발췌·링크 복원', !!bg && String(bg.excerpt).indexOf('재매수') >= 0 && bg.url === 'https://example.com/note', JSON.stringify(bg && [bg.excerpt, bg.url]));
  ok('입출금 원장 복원', Array.isArray(back.data.cashflows) && back.data.cashflows.length === 2 && back.data.cashflows[0].amount === 10000000, JSON.stringify(back.data.cashflows));
  ok('기실현·기존배당 복원', Number(back.data.settings.priorRealized) === -780000 && Number(back.data.settings.priorDiv) === 120000, JSON.stringify({ a: back.data.settings.priorRealized, d: back.data.settings.priorDiv }));
  ok('settings 에 내부 JSON 키가 남지 않음', !('_cashflowsJson' in back.data.settings) && !('_pricesJson' in back.data.settings) && !('_sectorsJson' in back.data.settings), JSON.stringify(Object.keys(back.data.settings)));

  /* ---------------------------------------------------------------- 7-3) 옥 v1.5 시트(13열) 하위 호환 */
  ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  const shOld = ss.insertSheet(T.trades);
  shOld.getRange(1, 1, 1, 13).setValues([HDR]);
  shOld.getRange(2, 1, 2, 13).setValues([
    ['2025-03-04', '삼성전자', '매수', 10, 70000, 700000, '현금', '저평가(PER·PBR)', '보통', '장기', '', '옛 기록', 'o1'],
    ['2025-04-01', '삼성전자', '매도', 4, 75000, 300000, '현금', '목표수익 도달', '과열', '중기', '', '', 'o2']
  ]);
  const shOldG = ss.insertSheet(T.gurus);
  shOldG.getRange(1, 1, 1, 6).setValues([['저자', '제목', '태그', '핵심요지', '출처', 'ID']]);
  shOldG.getRange(2, 1, 1, 6).setValues([['김봉수', '배당은 현금흐름', '배당', '요지1 / 요지2', '아카이브', 'g1']]);
  const shOldS = ss.insertSheet(T.settings);
  shOldS.getRange(1, 1, 1, 3).setValues([['항목', '값', '비고']]);
  shOldS.getRange(2, 1, 1, 3).setValues([['순수원금', 5000000, '내 돈']]);

  const oldLd = api.loadAll_();
  ok('옛 시트 읽기 오류 없음', oldLd.ok === true && oldLd.data.trades.length === 2, JSON.stringify(oldLd.data.trades.length));
  ok('옛 행 값 그대로', String(oldLd.data.trades[0].memo) === '옛 기록' && oldLd.data.trades[0].reasons[0] === '저평가(PER·PBR)', JSON.stringify(oldLd.data.trades[0]));
  ok('옛 행은 새 키를 만들지 않음(기기 값 유지)', !('confidence' in oldLd.data.trades[0]) && !('checks' in oldLd.data.trades[0]) && !('disciplineScore' in oldLd.data.trades[0]), JSON.stringify(Object.keys(oldLd.data.trades[0])));
  ok('옛 아카이브는 트리거·링크 키 없음', !('triggers' in oldLd.data.gurus[0]) && !('excerpt' in oldLd.data.gurus[0]) && !('url' in oldLd.data.gurus[0]), JSON.stringify(Object.keys(oldLd.data.gurus[0])));
  ok('옛 아카이브 요지·태그 그대로', oldLd.data.gurus[0].points.length === 2 && oldLd.data.gurus[0].tags[0] === '배당', JSON.stringify(oldLd.data.gurus[0]));
  ok('옛 설정에 기실현 키 없음', !('priorRealized' in oldLd.data.settings) && !('priorDiv' in oldLd.data.settings), JSON.stringify(oldLd.data.settings));
  ok('옛 시트 입출금 원장은 빈 배열', Array.isArray(oldLd.data.cashflows) && oldLd.data.cashflows.length === 0, JSON.stringify(oldLd.data.cashflows));

  const oldSv = api.saveAll_({ data: {
    settings: { principal: 5000000, priorRealized: 300000, priorDiv: 50000 },
    prices: {},
    trades: [{ id: 'o1', date: '2025-03-04', name: '삼성전자', side: 'buy', qty: 10, price: 70000, funding: 'cash',
      reasons: ['저평가(PER·PBR)'], mood: '보통', horizon: '장기', rule: '', memo: '옛 기록',
      confidence: 5, checks: [true, true, true, true], disciplineScore: 100 }],
    dividends: [], gurus: [], curve: [],
    cashflows: [{ id: 'c1', date: '2025-01-02', type: 'in', amount: 5000000, memo: '입금' }]
  } });
  ok('옛 시트에 저장 ok', oldSv.ok === true, JSON.stringify(oldSv.error));
  const ext = shOld.getRange(1, 1, 1, 16).getValues()[0];
  ok('옛 머리글 뒤에 3열 추가', ext[0] === '날짜' && ext[12] === 'ID' && ext[13] === '확신도' && ext[14] === '자가점검' && ext[15] === '규율점수', JSON.stringify(ext));
  const extG = shOldG.getRange(1, 1, 1, 9).getValues()[0];
  ok('옛 아카이브 머리글 9열 확장', extG[5] === 'ID' && extG[6] === '트리거' && extG[7] === '발췌' && extG[8] === '링크', JSON.stringify(extG));
  const oldBack = api.loadAll_();
  ok('옛 시트 저장 뒤 새 값 복원', oldBack.data.trades[0].confidence === 5 && oldBack.data.trades[0].disciplineScore === 100 && oldBack.data.trades[0].memo === '옛 기록', JSON.stringify(oldBack.data.trades[0]));
  ok('옛 시트 저장 뒤 기실현·기존배당 복원', Number(oldBack.data.settings.priorRealized) === 300000 && Number(oldBack.data.settings.priorDiv) === 50000, JSON.stringify(oldBack.data.settings));
  ok('옛 시트 저장 뒤 원장 복원', oldBack.data.cashflows.length === 1 && oldBack.data.cashflows[0].amount === 5000000, JSON.stringify(oldBack.data.cashflows));
  ok('옛 행 순수원금 유지', Number(oldBack.data.settings.principal) === 5000000, oldBack.data.settings.principal);

  /* 머리글이 다른(사용자가 열을 바꾼) 시트는 건드리지 않음 */
  const shWeird = ss.insertSheet('사용자시트');
  shWeird.getRange(1, 1, 1, 3).setValues([['날짜', '종목', '구분']]);
  api.ensureHeader_(shWeird, ['날짜', '종목명', '구분', '수량']);
  ok('머리글이 다르면 확장 안 함', String(shWeird.getRange(1, 4).getValue()) === '', JSON.stringify(shWeird.getRange(1, 1, 1, 4).getValues()));
  /* 자가점검 표기·파싱 */
  ok('parseChecks_ JSON', JSON.stringify(api.parseChecks_('[true,false,true,true]')) === '[true,false,true,true]');
  ok('parseChecks_ O/X', JSON.stringify(api.parseChecks_('O,X,O,O')) === '[true,false,true,true]', JSON.stringify(api.parseChecks_('O,X,O,O')));
  ok('parseChecks_ 4문항 아니면 null', api.parseChecks_('[true,false]') === null && api.parseChecks_('') === null);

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
  ok('diag_ 에 schema 포함(탭별 열 상태)', !!dg.schema && !!dg.schema.trades && dg.schema.trades.cols === 16 && dg.schema.trades.have === 16, JSON.stringify(dg.schema && dg.schema.trades));
  ok('diag_ 공시 소스 점검', dg.sources.naverDisclosure && dg.sources.naverDisclosure.ok === true, JSON.stringify(dg.sources.naverDisclosure));
  ok('diag_ 종목별 결과', Array.isArray(dg.sample) && dg.sample.length >= 1, JSON.stringify(dg.sample));
  const dgSam = (dg.sample || []).filter(x => x.code === '005930')[0];
  ok('diag_ sample 에 payMonths', !!dgSam && Array.isArray(dgSam.payMonths) && dgSam.payMonths.length === 4, JSON.stringify(dgSam));
  ok('diag_ sample payMonths 는 수령월', !!dgSam && dgSam.payMonths.join() === [4, 5, 8, 11].join(), JSON.stringify(dgSam && dgSam.payMonths));

  /* 종목코드 표가 없어도 네이버 검색으로 버틴다 */
  Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
  flags.krx = false;
  const noKrx = api.lookupStock_('새로상장');
  ok('표 없음 → 네이버 검색 폴백', noKrx.code === '123456' && noKrx.market === 'KQ', JSON.stringify(noKrx));
  flags.krx = true;

  return out;
})()
