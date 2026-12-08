/* 주식노트 백엔드 목업 — Playwright 시험용 (test/sync_v32_check.py 가 주입)
 *
 * 실제 apps-script/Code.gs 원문을 브라우저에서 new Function 으로 그대로 실행하고,
 * 스프레드시트·LockService·CacheService 만 가짜로 바꿔 끼웁니다.
 * 앱이 부르는 .../exec 요청은 window.__SN_MOCK.handle(req) 이 받아 응답 문자열을 돌려줍니다.
 * 외부 인터넷(야후·네이버·krx-codes)은 모두 실패하게 두어 시험을 빠르고 결정적으로 만듭니다.
 */
(function () {
  'use strict';
  const GS_SRC = __CODE_GS_SRC__;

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
    setNumberFormat(f) {
      this.sh.formats = this.sh.formats || {};
      for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.formats[(this.r + i) + ',' + (this.c + j)] = f;
      return this;
    }
    getNumberFormat() { return (this.sh.formats || {})[this.r + ',' + this.c] || 'General'; }
  }
  class Sheet {
    constructor(name) { this.name = name; this.rows = []; }
    _get(r, c) { const row = this.rows[r - 1]; if (!row) return ''; const v = row[c - 1]; return v === undefined ? '' : v; }
    _set(r, c, v) {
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
    getLastColumn() {
      let last = 0;
      this.rows.forEach(row => { for (let i = row.length - 1; i >= 0; i--) if (row[i] !== '' && row[i] !== null && row[i] !== undefined) { last = Math.max(last, i + 1); break; } });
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
    getName() { return 'mock-spreadsheet'; }
  }

  /* ---------------------------------------------------------------- 외부 서비스 목업 */
  window.UrlFetchApp = {
    fetch(url) {
      /* 주식노트 백엔드는 시험에서 인터넷을 쓰지 않습니다 — 모두 '응답 없음'. */
      return { getResponseCode: () => 404, getContentText: () => '{}' };
    }
  };
  const cacheStore = {};
  window.CacheService = {
    getScriptCache() {
      return {
        get(k) { return cacheStore[k] === undefined ? null : cacheStore[k]; },
        put(k, v) { cacheStore[k] = String(v); return this; },
        putAll(obj) { Object.keys(obj).forEach(k => { cacheStore[k] = String(obj[k]); }); return this; }
      };
    }
  };
  window.LockService = { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } };
  window.Utilities = { formatDate: (d) => d.toISOString().slice(0, 10) };
  window.Session = { getScriptTimeZone: () => 'Asia/Seoul' };

  let ss = new SS();
  window.SpreadsheetApp = { getActive: () => ss, openById: () => ss, flush() {} };

  /* ---------------------------------------------------------------- 실제 Code.gs 실행 */
  const api = new Function(GS_SRC + '\nreturn {' +
    ' BACKEND_VERSION: BACKEND_VERSION, TABS: TABS, HEADERS: HEADERS,' +
    ' loadAll_: loadAll_, saveAll_: saveAll_, readTrades_: readTrades_, readGurus_: readGurus_,' +
    ' readSettings_: readSettings_, schema_: schema_, ensureHeader_: ensureHeader_' +
    '};')();

  /* ---------------------------------------------------------------- 앱이 부르는 요청 처리 */
  function dumpSheet(name) {
    const sh = ss.getSheetByName(name);
    if (!sh) return null;
    const out = [];
    const last = sh.rows.length;
    for (let r = 1; r <= last; r++) {
      const row = [];
      const width = Math.max(sh.getLastColumn(), 1);
      for (let c = 1; c <= width; c++) { const v = sh._get(r, c); row.push(v instanceof Date ? v.toISOString() : v); }
      out.push(row);
    }
    return out;
  }

  window.__SN_MOCK = {
    api,
    version: api.BACKEND_VERSION,
    reset() { ss = new SS(); cacheStore.clear ? cacheStore.clear() : Object.keys(cacheStore).forEach(k => delete cacheStore[k]); },
    /* 옛 v1.5 시트 모양으로 미리 채우기 */
    seedLegacy() {
      const t = ss.insertSheet(api.TABS.trades);
      t.getRange(1, 1, 1, 13).setValues([['날짜', '종목명', '구분', '수량', '단가', '금액', '재원', '이유태그', '분위기', '목표기간', '매도조건', '메모', 'ID']]);
      t.getRange(2, 1, 2, 13).setValues([
        ['2025-03-04', '삼성전자', '매수', 10, 70000, 700000, '현금', '저평가(PER·PBR)', '보통', '장기', '', '옛 시트 기록', 'o1'],
        ['2025-04-01', '삼성전자', '매도', 4, 75000, 300000, '현금', '목표수익 도달', '과열', '중기', '', '', 'o2']
      ]);
      const g = ss.insertSheet(api.TABS.gurus);
      g.getRange(1, 1, 1, 6).setValues([['저자', '제목', '태그', '핵심요지', '출처', 'ID']]);
      g.getRange(2, 1, 1, 6).setValues([['김봉수', '배당은 현금흐름이다', '배당,장기', '요지 하나 / 요지 둘', '아카이브', 'g1']]);
      const s = ss.insertSheet(api.TABS.settings);
      s.getRange(1, 1, 1, 3).setValues([['항목', '값', '비고']]);
      s.getRange(2, 1, 2, 3).setValues([['순수원금', 5000000, '내 돈'], ['앱연결시각', '2026-11-30T00:00:00.000Z', '']]);
    },
    sheet: dumpSheet,
    /* 시트 내용 덮어쓰기 — 다른 기기(다른 브라우저 상황)로 이어서 시험할 때 */
    import(dump) {
      ss = new SS();
      Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
      Object.keys(dump || {}).forEach(name => {
        const rows = dump[name];
        if (!rows || !rows.length) return;
        const sh = ss.insertSheet(name);
        const width = Math.max.apply(null, rows.map(r => r.length).concat([1]));
        const grid = rows.map(r => { const x = r.slice(); while (x.length < width) x.push(''); return x; });
        sh.getRange(1, 1, grid.length, width).setValues(grid);
      });
    },
    /* req = { method, url, body } → { body, type } */
    handle(req) {
      const u = new URL(req.url);
      const action = u.searchParams.get('action') || 'status';
      const cb = u.searchParams.get('callback') || '';
      let payload;
      if (req.method === 'POST') {
        let body = {};
        try { body = JSON.parse(req.body || '{}'); } catch (e) { body = {}; }
        payload = body.action === 'save' ? api.saveAll_(body)
          : body.action === 'load' ? api.loadAll_({ refresh: !!body.refresh })
            : { ok: true, app: 'stocknote', version: api.BACKEND_VERSION };
      } else if (action === 'load') {
        payload = api.loadAll_({ refresh: String(u.searchParams.get('refresh') || '') === '1' });
      } else if (action === 'ping' || action === 'status') {
        payload = { ok: true, app: 'stocknote', version: api.BACKEND_VERSION, now: new Date().toISOString() };
      } else if (action === 'diag') {
        payload = { ok: true, app: 'stocknote', version: api.BACKEND_VERSION, schema: api.schema_() };
      } else {
        /* prices/refresh — 시험에서는 시트에 있던 값 그대로 */
        payload = { ok: true, app: 'stocknote', version: api.BACKEND_VERSION, prices: {}, dividends: [], updated: '' };
      }
      const body = cb ? cb + '(' + JSON.stringify(payload) + ');' : JSON.stringify(payload);
      return { body, type: cb ? 'application/javascript' : 'application/json' };
    }
  };
})();
