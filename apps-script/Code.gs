/**
 * 주식노트 — 구글 시트 백엔드 (Google Apps Script) v1.6.0
 * ==========================================================
 * 쓰는 법 (한 번만, 약 5분)
 *  1. 구글 드라이브에서 새 스프레드시트를 만듭니다. (예: 「내 주식노트 데이터」)
 *  2. 그 시트에서 확장 프로그램 → Apps Script 를 엽니다.
 *  3. 기본 Code.gs 내용을 모두 지우고 이 파일 내용을 그대로 붙여 넣고 저장합니다.
 *  4. 배포 → 새 배포 → 유형(⚙) = 웹 앱
 *       · 설명: 주식노트 백엔드
 *       · 다음 사용자로 실행: 나
 *       · 액세스 권한: 모든 사용자   ← 폰 브라우저에서 접속하려면 반드시 이 값
 *     → 배포 → 권한 검토/허용(내 계정) → 웹 앱 URL(.../exec) 복사
 *  5. 복사한 URL을 앱 ⚙ 설정 → '구글 시트 연결'에 붙여 넣고 [연결].
 *     연결되면 주소창이 `...index.html#s=<base64>` 형태로 바뀝니다.
 *     그 주소를 즐겨찾기/홈 화면에 넣으면 다음부터 바로 연결됩니다.
 *     (my-portal·wealth-plan 과 같은 방식입니다. `#s=` 뒤가 base64 로 감싼 .../exec 주소입니다.)
 *
 * 코드를 고친 뒤에는 반드시 배포 → 배포 관리 → 수정(연필) → 버전: 새 버전 → 배포.
 *
 * 시트 구성 (없으면 자동으로 만듭니다)
 *  · 매매기록  : 날짜 | 종목명 | 구분 | 수량 | 단가 | 금액 | 재원 | 이유태그 | 분위기 | 목표기간 | 매도조건 | 메모 | ID
 *                | 확신도 | 자가점검 | 규율점수                    (v1.6.0 에서 늘어난 세 열)
 *                구분 = 매수 / 매도 / 배당 / 초기보유,  재원 = 현금 / 담보대출,  이유태그 = `,` 로 연결
 *                확신도 = 1~5,  자가점검 = 4문항 체크 JSON `[true,false,true,true]`,  규율점수 = 0~100
 *                (v1.5.0 이 쓰던 옛 시트에는 이 세 열이 없습니다 — 없으면 그 행은 값이 비어 있고,
 *                 앱이 기본값(확신도 3, 점수 없음)으로 읽습니다. 저장하면 열이 자동으로 뒤에 붙습니다.)
 *                · 초기보유 = 앱 「+ 기존 보유 추가」로 넣은 "예전부터 들고 있던 종목".
 *                  수량·평단·평가액에는 합산되고, 예수금·이유태그·분위기 통계에는 쓰이지 않습니다.
 *                  ID 열이 i1-로 시작하면 '매수 총액을 순수 원금에 포함', i0-이면 미포함입니다.
 *                    (이 접두어는 앱이 원금 포함 여부를 되살리려고 붙이는 표식이고, 일반 매매 ID에는 없습니다.)
 *  · 배당공시  : 종목명 | 월 | 주당예상 | 주당확정 | 수량 | 배당기준일 | 지급일 | 메모 | ID
 *                월 = **실제 통장에 들어오는 달(수령월)** — 배당락일(3·6·9·12월)이 아니라 지급월입니다.
 *                     예) 결산배당(기준 12-31, 주총 3월 말) → 4월 / 1분기(기준 3-31) → 5월
 *                주당확정이 비어 있으면 '아직 공시 전'으로 보고 예상치를 씁니다.
 *                ID가 `auto-` 로 시작하는 행은 시세·배당 자동화가 채운 행입니다
 *                (주당예상·월·수량 자동 관리). 직접 넣은 행은 ID가 auto- 로 시작하지 않습니다.
 *  · 고수매칭  : 저자 | 제목 | 태그 | 핵심요지 | 출처 | ID | 트리거 | 발췌 | 링크
 *                태그 = `,` 로 연결,  핵심요지 = ` / ` 로 구분(앱에서 줄바꿈 목록으로 표시)
 *                트리거 = `,` 로 연결(과열 매수·공포 매도 등),  발췌 = 원문 한두 줄,  링크 = 원문 주소
 *                (v1.5.0 시트에서는 트리거·발췌·링크 열이 ID 뒤에 새로 붙습니다.)
 *  · 자산추이  : 날짜 | 총자산 | 순수원금 | 메모
 *  · 설정      : 항목 | 값 | 비고
 *                항목 = 순수원금 · 기존담보대출 · 담보유지비율기준 · 집중도주의 · 집중도위험 ·
 *                       기실현매도손익 · 기존누적배당 · 종목시세 · 종목섹터 · 이유태그 ·
 *                       입출금원장(v1.6.0, JSON) · 앱연결시각
 *  · 시세      : 종목명 | 종목코드 | 현재가 | 갱신시각      (선택 · GOOGLEFINANCE 용)
 *
 * ── 시세·배당 자동화 (v1.5.0) ──────────────────────────────────
 *  구글 앱스 스크립트 서버 IP 를 네이버 금융(m.stock.naver.com)이 막는 경우가 있어,
 *  v1.4.0 부터는 야후 파이낸스 차트 API 를 1순위로 쓰고 네이버 금융은 보조로만 씁니다.
 *  저장(save)과 시세 조회(prices·refresh) 요청마다 아래 순서로 움직입니다.
 *   ① 매매기록에 있는 종목 중 시세 탭에 없는 종목을 시세 탭에 추가
 *   ② 종목코드가 빈 종목은 종목코드 표(krx-codes.json) → 네이버 검색(ac.stock.naver.com) 순서로 채움
 *      · 표 주소: https://wjoehasa-eng.github.io/stock-note/krx-codes.json (종목명·코드·시장만, 개인정보 없음)
 *      · 시트가 숫자로 읽어 앞자리 0이 사라진 코드(3570, 92460)는 003570·092460 으로 되살려 적습니다.
 *   ③ 코드가 있는 종목의 현재가를 야후 파이낸스에서 받아 시세 탭 C열의 숫자를 갱신
 *      · https://query1.finance.yahoo.com/v8/finance/chart/{코드}.KS|KQ?range=1d&interval=1d
 *      · 야후가 안 되면 네이버 실시간 폴링(polling.finance.naver.com) → 네이버 모바일 API 순서로 시도
 *      · 60초 캐시 · 실행 시간(30초) 보호
 *   ④ 지금 보유 중인 종목(매수+초기보유−매도 > 0)의 배당을 배당공시 탭에 자동으로 채움
 *      · 야후 차트 API 의 배당 이벤트(range=2y&interval=1mo&events=div)를 읽어
 *        최근 2년 사이에 실제로 지급된 달마다(달마다 가장 최근 금액) 자동 행을 만듭니다.
 *        예) 분기배당 3·6·9·12월 → 4행, 연 1회 12월 → 1행, 인화정공 9월·12월 → 2행
 *      · v1.5.0 부터 그 달은 **배당락일이 아니라 실제 수령월**입니다. 네이버 금융 공시
 *        (현금ㆍ현물배당 결정, 폐쇄 공시 제외)의 `6. 배당기준일`·`7. 배당금지급 예정일자`·
 *        `9. 주주총회 예정일자`·`10. 이사회결의일`을 읽어 수령월을 정합니다.
 *          ① 지급 예정일자가 있으면 그 달          ② 주총 예정일 + 21일의 달
 *          ③ 이사회결의일 + 15일의 달              ④ 공시가 없으면 표준 규칙 12→4·3→5·6→8·9→11
 *        예) SNT모티브 1분기(기준 3-31, 이사회 5-12) → 5월 수령, 결산(기준 12-31, 주총 2-27) → 3월 수령
 *      · 주당예상 = 그 달의 주당배당금, 수량 = 매매기록에서 계산한 보유 수량(사고팔면 자동으로 따라감)
 *      · 자동 행의 ID = `auto-{종목코드}-{수령월}` · 6시간 캐시(배당은 자주 바뀌지 않음)
 *      · v1.4.0 이 만들던 배당락월 행(auto-{코드}-12 등)은 다음 갱신 때 새 수령월 행으로 바뀝니다.
 *      · 야후가 응답하지 못하거나 배당 기록이 없으면 네이버 금융의 최근 DPS·결산월로 대신하고,
 *        이미 달별 행이 있으면 그 행을 그대로 두고 수량만 맞춥니다.
 *  · 자동 행은 주당예상·수량만 관리합니다. 사용자가 직접 채운 주당확정·배당기준일·지급일·메모와
 *    직접 추가한 행(ID가 auto- 로 시작하지 않음)은 절대 덮어쓰거나 지우지 않습니다.
 *  · 보유 수량이 0이 된 종목의 자동 행은 정리합니다. 다만 사용자가 값을 채워 둔 행은 지우지 않고
 *    수량 0으로 남겨 기록을 보존합니다.
 *  · 같은 종목·같은 달을 사용자가 직접 넣었으면 자동 행을 만들지 않습니다(이중 계산 방지).
 *  · 무배당 종목은 자동 행을 만들지 않습니다.
 *  · C열에 GOOGLEFINANCE 수식이 들어 있는 칸은 수식을 지우지 않고 그대로 둡니다.
 *  · 어느 소스도 응답하지 못한 종목은 시세 탭에 남아 있던 숫자, 배당공시 탭에 남아 있던 행을 그대로 돌려 줍니다(폴백).
 *  · 시세는 지연 시세이고 휴장일에는 전일 종가가 남습니다. 기록의 원본은 앱·시트이고 시세는 참고값입니다.
 *
 *  ※ 예전 방식(GOOGLEFINANCE)도 그대로 살아 있습니다.
 *      =IF(B2="","",GOOGLEFINANCE("KRX:" & B2))
 *    종목코드를 직접 넣어 두면 그 코드를 그대로 씁니다(종목코드 표 생략).
 *    예) 삼성전자 005930, SK텔레콤 017670, KB금융 105560, 맥쿼리인프라 088980
 *
 * API (브라우저는 JSONP GET 또는 text/plain POST 를 씁니다)
 *  ?action=ping                     연결 확인
 *  ?action=load                     전체 읽기 { ok, app, version, savedAt, data:{settings,prices,trades,dividends,gurus,curve,cashflows} }
 *  ?action=prices                   야후 파이낸스(보조: 네이버)에서 현재가·배당을 받아 시세·배당공시 탭을 갱신하고 반환
 *                                   { ok, prices:{종목명:현재가}, codes:{종목명:종목코드}, updated, refreshed,
 *                                     sources:{yahoo,naver-poll,naver,cached},
 *                                     dividends:[{id,name,month,expectedPer,confirmedPer,qty,exDate,payDate,note}],
 *                                     divAdded, divUpdated, divRemoved, divFailed }
 *                                   · month 는 배당락월이 아니라 실제 수령월입니다(v1.5.0).
 *  ?action=refresh                  action=prices 와 같습니다(이름만 다름)
 *  ?action=diag                     외부 소스(종목코드 표·야후·네이버·공시)가 이 스크립트에서 열리는지 자가 진단
 *                                   + schema(탭별 열 상태 — v1.6.0 새 열이 붙었는지 확인)
 *  ?action=save  (POST, JSON)       화면 상태 전체를 시트에 한 번에 저장 → 저장 뒤 시세도 같이 갱신
 *  ?callback=함수이름               JSONP 로 감싸서 응답
 *
 * 안전장치
 *  · 저장 요청이 비어 있으면(매매 0건 + 배당 0건 + 순수원금 0) 기존 시트를 지우지 않고 거부합니다.
 *    정말 전부 지울 때만 clear:true 를 함께 보냅니다.
 *  · 시트를 쓰는 동안 LockService 로 다른 기기의 동시 저장을 잠급니다.
 *  · 옛 시트(열이 적은 상태)에 저장해도 머리글을 뒤에 덧붙이기만 하고 기존 열·데이터는 그대로 둡니다.
 *    머리글이 지금 구성과 다르면(사용자가 열을 옮긴 경우) 아무것도 바꾸지 않고 그대로 씁니다.
 *
 * ── v1.6.0 (새 기기에서도 v3.1 기록이 100% 살아나게) ─────────────
 *  v1.5.0 은 매매의 확신도·4문항 자가점검·규율점수, 아카이브의 트리거·발췌·링크, 입출금 원장(cashflows),
 *  기실현 매도손익·기존 누적배당을 시트에 남기지 않아, 새 기기나 재설치 뒤에는 그 값이 사라졌습니다.
 *  v1.6.0 은 이 값들을 아래처럼 시트에 그대로 저장하고 그대로 돌려줍니다.
 *    · 매매기록 14~16열 : 확신도 · 자가점검(JSON) · 규율점수
 *    · 고수매칭 7~9열  : 트리거(` , ` 연결) · 발췌 · 링크
 *    · 설정 행         : 기실현매도손익 · 기존누적배당 · 입출금원장(JSON)
 *  옛 시트는 첫 저장 때 필요한 열만 자동으로 늘어나고, 옛 행은 빈칸으로 남아 지워지지 않습니다.
 *  (머리글을 새로 쓰지 않고 덧붙이기만 합니다. 앱도 값이 빈칸이면 기기에 있던 값을 그대로 씁니다.)
 *
 * 개인정보: 이 스크립트는 사용자 본인의 스프레드시트만 읽고 쓰며, 다른 곳으로 보내지 않습니다.
 *           웹 앱 주소(.../exec)를 아는 사람은 이 시트를 읽고 쓸 수 있으니 주소는 비공개로 두세요.
 */

/** 스프레드시트 ID. 시트에 붙인(컨테이너 바인딩) 스크립트라면 비워 두세요. */
var SHEET_ID = '';

var BACKEND_VERSION = '1.6.0';

var TABS = {
  trades: '매매기록',
  dividends: '배당공시',
  gurus: '고수매칭',
  curve: '자산추이',
  settings: '설정',
  prices: '시세'
};

var HEADERS = {
  trades: ['날짜', '종목명', '구분', '수량', '단가', '금액', '재원', '이유태그', '분위기', '목표기간', '매도조건', '메모', 'ID',
           '확신도', '자가점검', '규율점수'],
  dividends: ['종목명', '월', '주당예상', '주당확정', '수량', '배당기준일', '지급일', '메모', 'ID'],
  gurus: ['저자', '제목', '태그', '핵심요지', '출처', 'ID', '트리거', '발췌', '링크'],
  curve: ['날짜', '총자산', '순수원금', '메모'],
  settings: ['항목', '값', '비고'],
  prices: ['종목명', '종목코드', '현재가', '갱신시각']
};

/** 설정 시트의 한글 항목 ↔ 앱 키 */
var SETTING_KEYS = [
  ['principal', '순수원금', '내 돈으로 넣은 총액(재투입 제외)'],
  ['loanBase', '기존담보대출', '기록 전부터 있던 담보대출 잔액'],
  ['maintenanceRatio', '담보유지비율기준', '증권사 기준 % (보통 140)'],
  ['concWarn', '집중도주의', '상위 종목 비중 주의 %'],
  ['concDanger', '집중도위험', '상위 종목 비중 위험 %'],
  ['priorRealized', '기실현매도손익', '앱 사용 전 이미 실현한 매도손익 (손실은 음수)'],   /* v1.6.0 */
  ['priorDiv', '기존누적배당', '앱 사용 전에 받은 누적 배당금']                      /* v1.6.0 */
];

/** 설정 시트에 JSON 으로 담는 항목 (한글 항목명) */
var SETTING_JSON = {
  prices: '종목시세',
  sectors: '종목섹터',
  customReasons: '이유태그',
  cashflows: '입출금원장'      /* v1.6.0 — 입출금 원장 배열 [{id,date,type,amount,memo}] */
};

var SIDE_TO_KR = { buy: '매수', sell: '매도', div: '배당', init: '초기보유' };
var KR_TO_SIDE = { '매수': 'buy', '매도': 'sell', '배당': 'div', '초기보유': 'init', '기존보유': 'init' };
var FUND_TO_KR = { cash: '현금', loan: '담보대출' };
var KR_TO_FUND = { '현금': 'cash', '담보대출': 'loan' };

/* ------------------------------------------------------------------ 라우팅 */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = p.action || 'status';
  var callback = p.callback || '';
  try {
    if (action === 'load') return out_(loadAll_({ refresh: String(p.refresh || '') === '1' }), callback);
    if (action === 'prices' || action === 'refresh') return out_(readPrices_(), callback);
    if (action === 'diag') return out_(diag_(), callback);
    if (action === 'ping') return out_({ ok: true, app: 'stocknote', version: BACKEND_VERSION, now: new Date().toISOString() }, callback);
    return out_(status_(), callback);
  } catch (err) {
    return out_({ ok: false, error: errText_(err) }, callback);
  }
}

function doPost(e) {
  var req = {};
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return out_({ ok: false, error: '요청 본문(JSON)을 읽지 못했습니다.' });
  }
  try {
    var action = req.action || 'ping';
    if (action === 'save') return out_(saveAll_(req));
    if (action === 'load') return out_(loadAll_({ refresh: !!req.refresh }));
    if (action === 'prices' || action === 'refresh') return out_(readPrices_());
    if (action === 'diag') return out_(diag_());
    return out_(status_());
  } catch (err) {
    return out_({ ok: false, error: errText_(err) });
  }
}

/** callback이 있으면 JSONP(스크립트)로, 없으면 JSON으로 응답합니다. */
function out_(obj, callback) {
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + JSON.stringify(obj) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function errText_(err) {
  return String((err && err.message) || err || '알 수 없는 오류');
}

function ss_() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActive();
}

function tab_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}

/**
 * 헤더가 비어 있는 기존 시트도 안전하게 쓰도록 1행을 채웁니다.
 * v1.6.0 — 열이 모자란 옛 시트에는 머리글을 **뒤에 덧붙이기만** 합니다.
 *   · 기존 머리글이 지금 구성과 같은 순서면 → 빈 칸(뒤쪽)에만 새 머리글을 넣습니다. 데이터는 그대로 둡니다.
 *   · 이름이 다른 칸이 하나라도 있으면(사용자가 열을 옮기거나 고친 시트) 아무것도 바꾸지 않습니다.
 */
function ensureHeader_(sh, headers) {
  var first = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  var filled = 0;
  for (var i = 0; i < first.length; i++) if (String(first[i]).length) filled = i + 1;
  if (!filled) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sh.setFrozenRows(1);
    return sh;
  }
  for (var j = 0; j < filled; j++) {
    if (String(first[j] || '').trim() !== headers[j]) return sh;   /* 모양이 다른 시트 — 그대로 둡니다 */
  }
  if (filled >= headers.length) return sh;
  var add = headers.slice(filled);
  sh.getRange(1, filled + 1, 1, add.length).setValues([add]);
  sh.getRange(1, filled + 1, 1, add.length).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}

/* ------------------------------------------------------------------ 상태 */

function status_() {
  var ss = ss_();
  return {
    ok: true, app: 'stocknote', version: BACKEND_VERSION,
    title: ss.getName(), now: new Date().toISOString()
  };
}

/* ------------------------------------------------------------------ 읽기 */

function loadAll_(opts) {
  var ss = ss_();
  var settings = readSettings_(ss);
  /* 앱이 refresh=1 로 부르면 불러오면서 시세·배당도 한 번 맞춥니다(기본은 시트만 읽음 — 빠른 열기). */
  var fresh = null;
  if (opts && opts.refresh) { try { fresh = refreshMarket_(ss); } catch (e) { fresh = null; } }
  var live = !!(fresh && fresh.ok);
  var data = {
    settings: settings,
    prices: (live && fresh.prices && Object.keys(fresh.prices).length) ? fresh.prices : readPriceMap_(ss, settings),
    sectors: (settings && settings._sectorsJson && typeof settings._sectorsJson === 'object') ? settings._sectorsJson : {},
    customReasons: (settings && settings._customReasonsJson && typeof settings._customReasonsJson === 'object') ? settings._customReasonsJson : {},
    trades: readTrades_(ss),
    dividends: (live && fresh.dividends) ? fresh.dividends : readDividends_(ss),
    gurus: readGurus_(ss),
    curve: readCurve_(ss),
    cashflows: readCashflows_(settings)      /* v1.6.0 — 입출금 원장 */
  };
  delete data.settings._pricesJson;
  delete data.settings._sectorsJson;
  delete data.settings._customReasonsJson;
  delete data.settings._cashflowsJson;
  return {
    ok: true, app: 'stocknote', version: BACKEND_VERSION,
    savedAt: data.settings.appConnectedAt || '',
    data: data
  };
}

function readSettings_(ss) {
  var sh = ss.getSheetByName(TABS.settings);
  var out = {};
  if (!sh) return out;
  var last = sh.getLastRow();
  if (last < 2) return out;
  var values = sh.getRange(2, 1, last - 1, 3).getValues();
  var byKr = {};
  values.forEach(function(row){
    var k = String(row[0] || '').trim();
    if (k) byKr[k] = row[1];
  });
  SETTING_KEYS.forEach(function(pair){
    if (byKr[pair[1]] !== undefined && byKr[pair[1]] !== '') out[pair[0]] = num_(byKr[pair[1]]);
  });
  if (byKr['앱연결시각']) out.appConnectedAt = String(byKr['앱연결시각']);
  if (byKr[SETTING_JSON.prices]) {
    try { out._pricesJson = JSON.parse(String(byKr[SETTING_JSON.prices])); } catch (e) {}
  }
  if (byKr[SETTING_JSON.sectors]) {
    try { out._sectorsJson = JSON.parse(String(byKr[SETTING_JSON.sectors])); } catch (e) {}
  }
  if (byKr[SETTING_JSON.customReasons]) {
    try { out._customReasonsJson = JSON.parse(String(byKr[SETTING_JSON.customReasons])); } catch (e) {}
  }
  /* v1.6.0 — 입출금 원장(JSON). 옛 시트에는 이 행이 없어 빈 원장으로 읽힙니다. */
  if (byKr[SETTING_JSON.cashflows]) {
    try { out._cashflowsJson = JSON.parse(String(byKr[SETTING_JSON.cashflows])); } catch (e) {}
  }
  return out;
}

/**
 * 설정의 입출금 원장(JSON) → 앱이 읽는 배열.
 *   [{ id, date:'YYYY-MM-DD', type:'in'|'out', amount, memo }]
 * 모양이 틀린 항목과 빈 줄은 버립니다. 날짜가 비어 있어도 금액·메모가 있으면 살립니다(기록 유실 방지).
 */
function readCashflows_(settings) {
  var list = (settings || {})._cashflowsJson;
  if (!Array.isArray(list)) return [];
  var out = [];
  list.forEach(function (x) {
    if (!x || typeof x !== 'object') return;
    var date = dateStr_(x.date), amount = num_(x.amount), memo = String(x.memo || '');
    if (!date && !amount && !memo) return;
    out.push({
      id: String(x.id || ('cf' + (out.length + 1))),
      date: date,
      type: String(x.type || 'in') === 'out' ? 'out' : 'in',
      amount: amount,
      memo: memo
    });
  });
  return out;
}

function readPriceMap_(ss, settings) {
  var out = {};
  var s = settings || readSettings_(ss);
  if (s && s._pricesJson && typeof s._pricesJson === 'object'){
    Object.keys(s._pricesJson).forEach(function(k){ out[k] = num_(s._pricesJson[k]); });
  }
  /* 시세 탭 숫자가 있으면 우선합니다. */
  var p = ss.getSheetByName(TABS.prices);
  if (p && p.getLastRow() > 1){
    var rows = p.getRange(2, 1, p.getLastRow() - 1, 3).getValues();
    rows.forEach(function(r){
      var name = String(r[0] || '').trim();
      var v = num_(r[2]);
      if (name && v > 0) out[name] = v;
    });
  }
  return out;
}

function readTrades_(ss) {
  var sh = ss.getSheetByName(TABS.trades);
  if (!sh || sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.trades.length).getValues();
  var out = [];
  rows.forEach(function(r){
    var name = String(r[1] || '').trim();
    if (!name) return;
    var rec = {
      id: String(r[12] || '') || ('r' + out.length + '-' + Math.random().toString(36).slice(2, 6)),
      date: dateStr_(r[0]),
      name: name,
      side: KR_TO_SIDE[String(r[2] || '').trim()] || 'buy',
      /* 기존 보유의 '원금에 더하기' 여부는 ID 접두어(i1-/i0-)로 되살립니다. */
      prin: /^i1-/.test(String(r[12] || '')),
      qty: num_(r[3]),
      price: num_(r[4]),
      funding: KR_TO_FUND[String(r[6] || '').trim()] || 'cash',
      reasons: splitList_(r[7]),
      mood: String(r[8] || '보통').trim() || '보통',
      horizon: String(r[9] || '중기').trim() || '중기',
      rule: String(r[10] || ''),
      memo: String(r[11] || '')
    };
    /* v1.6.0 — 확신도·자가점검·규율점수. 옛 시트에는 이 열이 없어 비어 있고,
       그때는 값을 넣지 않아 앱이 기기에 있던 값(없으면 기본값)을 그대로 씁니다. */
    var conf = r.length > 13 ? r[13] : '';
    if (conf !== '' && conf !== null && conf !== undefined) rec.confidence = clampInt_(num_(conf), 1, 5);
    var chk = r.length > 14 ? r[14] : '';
    if (chk !== '' && chk !== null && chk !== undefined) {
      var arr = parseChecks_(chk);
      if (arr) rec.checks = arr;
    }
    var score = r.length > 15 ? r[15] : '';
    if (score !== '' && score !== null && score !== undefined) rec.disciplineScore = clampInt_(num_(score), 0, 100);
    out.push(rec);
  });
  return out;
}

/** 1~5·0~100 같은 범위로 정수 반올림 */
function clampInt_(v, lo, hi) {
  var n = Math.round(num_(v));
  if (n < lo) n = lo;
  if (n > hi) n = hi;
  return n;
}

/**
 * 자가점검 열(문자열) → [true,false,true,true]
 *   `[true,false,true,true]` (앱이 쓰는 JSON) 과 `O,X,O,O` 같은 쉼표 표기 모두 받습니다.
 * 4문항이 아니면 null.
 */
function parseChecks_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return null;
  if (s.charAt(0) === '[') {
    try {
      var a = JSON.parse(s);
      if (Array.isArray(a) && a.length === 4) return a.map(function (x) { return !!x; });
    } catch (e) {}
  }
  var parts = s.split(/[,\s]+/).filter(function (x) { return x.length; });
  if (parts.length !== 4) return null;
  return parts.map(function (x) {
    var t = x.toLowerCase();
    return !(t === 'false' || t === '0' || t === 'x' || t === 'no' || t === 'n' || t === '미');
  });
}

/** 자가점검 배열 → 셀에 쓸 문자열 (4문항이 아니면 빈칸) */
function checksCell_(v) {
  if (!Array.isArray(v) || v.length !== 4) return '';
  return JSON.stringify(v.map(function (x) { return !!x; }));
}

function readDividends_(ss) {
  var sh = ss.getSheetByName(TABS.dividends);
  if (!sh || sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.dividends.length).getValues();
  var out = [];
  rows.forEach(function(r, i){
    var name = String(r[0] || '').trim();
    if (!name) return;
    var conf = r[3];
    out.push({
      /* ID가 없는 옛 행에도 새로고침(자동 행 병합)과 같은 고정 ID를 붙입니다. */
      id: String(r[8] || '').trim() || stableId_(name + '|' + (num_(r[1]) || 1) + '|' + i),
      name: name,
      month: num_(r[1]) || 1,
      expectedPer: num_(r[2]),
      confirmedPer: (conf === '' || conf === null || conf === undefined) ? null : num_(conf),
      qty: num_(r[4]),
      exDate: dateStr_(r[5]),
      payDate: dateStr_(r[6]),
      note: String(r[7] || '')
    });
  });
  return out;
}

function readGurus_(ss) {
  var sh = ss.getSheetByName(TABS.gurus);
  if (!sh || sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.gurus.length).getValues();
  var out = [];
  rows.forEach(function(r){
    var title = String(r[1] || '').trim();
    if (!title) return;
    var rec = {
      id: String(r[5] || '') || ('g' + out.length),
      author: String(r[0] || '').trim() || '아카이브',
      title: title,
      tags: splitList_(r[2]),
      points: String(r[3] || '').split(' / ').map(function(s){ return s.trim(); }).filter(Boolean),
      src: String(r[4] || '')
    };
    /* v1.6.0 — 트리거·발췌·링크. 옛 시트에는 이 열이 없어 빈칸이고, 그때는 값을 넣지 않습니다. */
    var trig = r.length > 6 ? r[6] : '';
    if (trig !== '' && trig !== null && trig !== undefined) rec.triggers = parseTriggers_(trig);
    var excerpt = r.length > 7 ? r[7] : '';
    if (excerpt !== '' && excerpt !== null && excerpt !== undefined) rec.excerpt = String(excerpt);
    var url = r.length > 8 ? r[8] : '';
    if (url !== '' && url !== null && url !== undefined) rec.url = String(url);
    out.push(rec);
  });
  return out;
}

/** 트리거 열 → ['과열 매수', '추격매수'] — JSON 배열과 쉼표 표기 모두 받습니다. */
function parseTriggers_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return [];
  if (s.charAt(0) === '[') {
    try {
      var a = JSON.parse(s);
      if (Array.isArray(a)) return a.map(function (x) { return String(x).trim(); }).filter(Boolean);
    } catch (e) {}
  }
  return splitList_(s);
}

function readCurve_(ss) {
  var sh = ss.getSheetByName(TABS.curve);
  if (!sh || sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
  var out = [];
  rows.forEach(function(r){
    var d = dateStr_(r[0]);
    if (!d) return;
    out.push({ date: d, total: num_(r[1]), principal: num_(r[2]) });
  });
  return out;
}

/* ------------------------------------------------------------------ 시세·배당 소스 (야후 파이낸스 + 네이버 금융) */

var BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';
/** 종목명 → 종목코드·시장 표. GitHub Pages 정적 파일(개인정보 없음). */
var KRX_CODES_URL = 'https://wjoehasa-eng.github.io/stock-note/krx-codes.json';
var YAHOO_HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

var PRICE_CACHE_SEC = 60;         /* 현재가는 60초만 기억 — 화면을 열 때마다 최신에 가깝게 */
var DIV_CACHE_SEC = 21600;        /* 배당 이벤트는 하루 몇 번만 바뀝니다 — 6시간 캐시 */
var DIV_FAIL_CACHE_SEC = 600;     /* 실패는 10분만 기억해 다음 요청에서 다시 시도 */
var KRX_CACHE_SEC = 21600;
var SYM_CACHE_SEC = 21600;
var DIV_WINDOW_MONTHS = 24;       /* 배당월 계산 창 — 최근 2년(야후 range=2y)에 실제 지급된 배당을 봅니다 */
var DISC_CACHE_SEC = 21600;       /* 네이버 공시(수령월)는 자주 바뀌지 않습니다 — 6시간 캐시 */
var DISC_FAIL_CACHE_SEC = 600;    /* 공시 조회 실패는 10분만 기억 */
var DISC_LOOKBACK = 5;            /* 최근 배당 결정 공시 5건까지 본문을 읽어 수령월을 맞춥니다 */
var DISC_BUDGET_MS = 3500;        /* 종목 하나의 공시 조회에 쓰는 시간 상한(실행 시간 30초 보호) */
var MAX_AUTO_DIV = 40;            /* 자동 배당 행 대상 종목 수 상한(실행 시간 30초 보호) */
var PRICE_BUDGET_MS = 20000;
var KST_MS = 9 * 60 * 60 * 1000;

/**
 * 시세·배당 조회 = 야후 파이낸스(1순위)·네이버 금융(보조)에서 받아 시트를 갱신하고 앱에 돌려 줍니다.
 * 실패한 종목은 시트에 있던 값을 그대로 돌려 줍니다.
 */
function readPrices_() {
  var ss = ss_();
  var fresh = null;
  try { fresh = refreshMarket_(ss); } catch (e) { fresh = null; }
  if (fresh && fresh.ok && (Object.keys(fresh.prices || {}).length || (fresh.dividends || []).length)) return fresh;

  /* 폴백: 시트 숫자 그대로 (GOOGLEFINANCE 수식 결과 포함) */
  var sh = ss.getSheetByName(TABS.prices);
  var prices = {};
  var updated = '';
  if (sh && sh.getLastRow() > 1){
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
    rows.forEach(function(r){
      var name = String(r[0] || '').trim();
      var v = num_(r[2]);
      if (name && v > 0) prices[name] = v;
      if (r[3]) updated = String(r[3]);
    });
  }
  var divs = [];
  try { divs = readDividends_(ss); } catch (e) { divs = []; }
  var base = { ok: true, prices: prices, codes: {}, dividends: divs, updated: updated, refreshed: 0, fallback: true };
  if (!sh) base.error = '시세 탭이 없습니다. 시트를 한 번 저장(앱에서 매매 기록)하면 자동으로 만들어집니다.';
  return base;
}

/**
 * 시세 + 배당을 한 번에 맞춥니다. (저장·조회·새로고침이 모두 이 함수를 씁니다)
 * 한쪽이 실패해도 다른 쪽 결과는 그대로 돌려 줍니다.
 */
function refreshMarket_(ss, opt) {
  ss = ss || ss_();
  opt = opt || {};
  /* Apps Script 실행 제한(30초) 보호 — 이 시점을 넘으면 외부 호출을 멈추고 시트에 있던 값을 씁니다. */
  if (!opt.deadline) opt.deadline = Date.now() + (opt.budgetMs || PRICE_BUDGET_MS);
  var out = { ok: true, app: 'stocknote', version: BACKEND_VERSION, source: 'yahoo' };
  var mark = null;
  try { mark = refreshPrices_(ss, opt); } catch (e) { mark = null; }
  if (mark && mark.ok) {
    out.prices = mark.prices || {};
    out.codes = mark.codes || {};
    out.updated = mark.updated || '';
    out.refreshed = mark.refreshed || 0;
    out.added = mark.added || 0;
    out.coded = mark.coded || 0;
    out.failed = mark.failed || 0;
    out.sources = mark.sources || {};
  }
  var div = null;
  try { div = refreshDividends_(ss, out.codes || {}, opt); } catch (e) { div = null; }
  if (div && div.ok) {
    out.dividends = div.dividends;
    out.divCount = div.rows;
    out.divAdded = div.added;
    out.divUpdated = div.updated;
    out.divRemoved = div.removed;
    out.divKept = div.kept;
    out.divFailed = div.failed;
    out.divSkipped = div.skipped;
    out.divItems = div.items;
  }
  if (mark && mark.partial) out.partial = true;
  if (div && div.partial) out.partial = true;
  if (!mark || !mark.ok) {
    out.ok = !!(div && div.ok);
    if (!out.prices) out.prices = {};
  }
  return out;
}

/** 매매기록 탭에 나오는 종목명 목록(중복 제거) */
function tradeNames_(ss) {
  var out = [], seen = {};
  var sh = ss.getSheetByName(TABS.trades);
  if (!sh || sh.getLastRow() < 2) return out;
  var rows = sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues();
  rows.forEach(function(r){
    var n = String(r[0] || '').trim();
    if (n && !seen[n]) { seen[n] = 1; out.push(n); }
  });
  return out;
}

/**
 * 종목코드를 6자리 문자열로 맞춥니다.
 * 시트가 숫자로 읽어 앞자리 0이 사라진 경우를 되살립니다. 예) 3570 → '003570', 92460 → '092460'
 * 종목명 칸에 코드를 직접 넣은 경우(1~6자리)와, 영문이 섞인 코드(신주인수권 등)도 받습니다.
 */
function padCode6_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return '';
  s = s.replace(/\.0+$/, '');                    /* 3570.0 처럼 숫자로 읽힌 값 */
  if (/^\d{1,6}$/.test(s)) return ('000000' + s).slice(-6);
  if (/^[0-9A-Z]{6}$/.test(s)) return s;
  return '';
}

/* ------------------------------------------------------------------ 작은 캐시 도구 */

function cacheRead_(k, dflt) {
  try {
    var v = CacheService.getScriptCache().get(k);
    return (v === null || v === undefined) ? dflt : v;
  } catch (e) { return dflt; }
}

function cacheWrite_(k, v, sec) {
  try { CacheService.getScriptCache().put(k, String(v), sec); } catch (e) {}
}

/** ScriptCache 는 한 키 100KB 제한이라 긴 문자열은 잘라서 나눠 담습니다. */
function cacheGetChunks_(key) {
  var n = Number(cacheRead_(key + ':n', '0'));
  if (!n || n > 40) return '';
  var s = '';
  for (var i = 0; i < n; i++) {
    var part = cacheRead_(key + ':' + i, null);
    if (part === null) return '';
    s += part;
  }
  return s;
}

function cachePutChunks_(key, text, sec) {
  var size = 24000;
  var n = Math.ceil(text.length / size);
  if (n > 40) return;
  var obj = {};
  for (var i = 0; i < n; i++) obj[key + ':' + i] = text.substr(i * size, size);
  obj[key + ':n'] = String(n);
  try { CacheService.getScriptCache().putAll(obj, sec); } catch (e) {}
}

/* ------------------------------------------------------------------ 종목코드 표 (krx-codes.json) */

var KRX_MEMO = null;   /* 한 실행 안에서는 한 번만 만듭니다 */

function krxRaw_() {
  var hit = cacheGetChunks_('krx:v1');
  if (hit && hit.length > 200) return hit;
  var text = '';
  try {
    var res = UrlFetchApp.fetch(KRX_CODES_URL, {
      muteHttpExceptions: true,
      headers: { 'User-Agent': BROWSER_UA, 'Accept': 'application/json' }
    });
    if (res.getResponseCode() === 200) {
      var t = res.getContentText();
      if (t && t.length > 200 && t.charAt(0) === '{') text = t;
    }
  } catch (e) { text = ''; }
  if (text) cachePutChunks_('krx:v1', text, KRX_CACHE_SEC);
  return text;
}

/**
 * krx-codes.json → { byName:{'삼성전자':{c:'005930',m:'KS'}}, byCode:{'005930':'KS'}, count, at }
 * 파일이 없거나 못 받으면 빈 표를 돌려주고, 그때는 네이버 검색으로 코드를 찾습니다.
 */
function krxIndex_() {
  if (KRX_MEMO) return KRX_MEMO;
  var byName = {}, byCode = {}, at = '', count = 0;
  var raw = krxRaw_();
  if (raw) {
    try {
      var j = JSON.parse(raw);
      at = String(j && j.at || '');
      ['KS', 'KQ'].forEach(function (mk) {
        var list = (j && j[mk]) || [];
        for (var i = 0; i < list.length; i++) {
          var pair = list[i] || [];
          var code = padCode6_(pair[0]);
          var name = String(pair[1] || '').trim();
          if (!code || !name) continue;
          var k = name.replace(/\s+/g, '');
          if (!byName[k]) { byName[k] = { c: code, m: mk }; count += 1; }
          if (!byCode[code]) byCode[code] = mk;
        }
      });
    } catch (e) {}
  }
  KRX_MEMO = { byName: byName, byCode: byCode, count: count, at: at };
  return KRX_MEMO;
}

/** 종목코드 → 시장 접미어('KS' 코스피 / 'KQ' 코스닥). 모르면 '' */
function marketOf_(code) {
  code = padCode6_(code);
  if (!code) return '';
  var mk = krxIndex_().byCode[code];
  return mk || '';
}

/**
 * 종목명 → { code:'005930', market:'KS' } (모르면 code:'')
 *  ① 종목명 칸에 코드를 직접 넣은 경우  ② krx-codes.json  ③ 네이버 금융 검색
 */
function lookupStock_(name) {
  name = String(name || '').trim();
  if (!name) return { code: '', market: '' };
  var direct = padCode6_(name);
  if (direct) return { code: direct, market: marketOf_(direct) };

  var key = 'lc:' + name;
  var hit = cacheRead_(key, '');
  if (hit) {
    try { var c = JSON.parse(hit); if (c && typeof c.code === 'string') return c; } catch (e) {}
  }
  var out = { code: '', market: '' };
  var idx = krxIndex_();
  var e = idx.byName[name.replace(/\s+/g, '')];
  if (e) out = { code: e.c, market: e.m };
  else {
    var nv = naverSearch_(name);
    if (nv.code) out = nv;
  }
  cacheWrite_(key, JSON.stringify(out), out.code ? DIV_CACHE_SEC : DIV_FAIL_CACHE_SEC);
  return out;
}

/** 종목명 → 6자리 종목코드 (v1.3.0 호환 이름). 실패하면 '' */
function naverCode_(name) {
  return lookupStock_(name).code;
}

/* ------------------------------------------------------------------ 야후 파이낸스 */

/**
 * 야후 차트 API 한 번 호출 → chart.result[0] (meta·timestamp·events).
 * query1 이 막히면 query2 로 한 번 더 시도합니다. 실패는 null.
 */
function yahooChart_(sym, range, interval) {
  sym = String(sym || '').trim();
  if (!sym) return null;
  var q = '?range=' + encodeURIComponent(range || '1d') +
          '&interval=' + encodeURIComponent(interval || '1d') +
          '&events=div&includePrePost=false';
  for (var i = 0; i < YAHOO_HOSTS.length; i++) {
    var url = YAHOO_HOSTS[i] + '/v8/finance/chart/' + encodeURIComponent(sym) + q;
    try {
      var res = UrlFetchApp.fetch(url, {
        muteHttpExceptions: true,
        headers: { 'User-Agent': BROWSER_UA, 'Accept': 'application/json' }
      });
      if (res.getResponseCode() !== 200) continue;
      var j = JSON.parse(res.getContentText());
      var r = j && j.chart && j.chart.result;
      if (r && r[0] && r[0].meta) return r[0];
    } catch (e) {}
  }
  return null;
}

/** 야후 차트 결과 → 현재가. 실패는 0 */
function yahooPrice_(sym, chart) {
  var r = chart || yahooChart_(sym, '1d', '1d');
  if (!r) return 0;
  var p = num_(r.meta && r.meta.regularMarketPrice);
  if (p > 0) return p;
  try {
    var q = ((r.indicators || {}).quote || [])[0] || {};
    var closes = q.close || [];
    for (var i = closes.length - 1; i >= 0; i--) {
      var c = num_(closes[i]);
      if (c > 0) return c;
    }
  } catch (e) {}
  return 0;
}

/** 밀리초 → 한국 시간 기준 연·월·일 (스크립트 시간대와 무관하게) */
function kstParts_(ms) {
  var d = new Date(num_(ms) + KST_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

/** 지금으로부터 N개월 전(한국 시간 기준)의 밀리초 */
function monthsAgoMs_(months) {
  var now = new Date();
  var p = kstParts_(now.getTime());
  return Date.UTC(p.y, (p.m - 1) - months, p.d) - KST_MS;
}

/**
 * 야후 배당 이벤트 → { 월: { per: 주당배당금, date: 'YYYY-MM-DD', ms: 지급시각 } }
 *  · 최근 2년 안에 실제로 지급된 배당을 보고, 달마다 '가장 최근에 지급한 금액'을 씁니다.
 *    예) 분기배당 3·6·9·12월, 반기배당 9·12월 — 올해 그 달 지급이 아직 없으면 작년 그 달 지급분.
 *  · 야후가 응답하지 못하면 null(실패), 응답했는데 배당이 없으면 {} (무배당).
 */
function yahooDividendMonths_(sym, chart) {
  var r = chart || yahooChart_(sym, '2y', '1mo');
  if (!r) return null;
  var ev = (r.events && r.events.dividends) || {};
  var fromMs = monthsAgoMs_(DIV_WINDOW_MONTHS);
  var byYm = {};
  Object.keys(ev).forEach(function (k) {
    var e = ev[k];
    if (!e) return;
    var t = num_(e.date) * 1000;
    if (!(t >= fromMs)) return;
    var p = kstParts_(t);
    var ym = p.y + '-' + p.m;
    var cur = byYm[ym] || (byYm[ym] = { ms: 0, per: 0, date: '' });
    cur.per += num_(e.amount);
    if (t > cur.ms) cur.ms = t;
    cur.date = p.y + '-' + ('0' + p.m).slice(-2) + '-' + ('0' + p.d).slice(-2);
  });
  var months = {};
  var keys = Object.keys(byYm).sort();
  keys.forEach(function (ym) {
    var cur = byYm[ym];
    var p = kstParts_(cur.ms);
    var prev = months[p.m];
    if (!prev || cur.ms > prev.ms) {
      months[p.m] = { per: Math.round(cur.per * 100) / 100, date: cur.date, ms: cur.ms };
    }
  });
  return months;
}

/** 배당 이벤트 6시간 캐시(실패 10분) — 같은 종목을 여러 번 부르지 않게 */
function yahooDivMonthsCached_(sym) {
  var key = 'yd:' + sym;
  var hit = cacheRead_(key, '');
  if (hit) {
    try {
      var c = JSON.parse(hit);
      if (c && typeof c.ok === 'boolean') return c.ok ? c.months : null;
    } catch (e) {}
  }
  var months = yahooDividendMonths_(sym);
  var ok = !!months;
  cacheWrite_(key, JSON.stringify({ ok: ok, months: ok ? months : null, at: new Date().toISOString() }),
    ok ? DIV_CACHE_SEC : DIV_FAIL_CACHE_SEC);
  return months;
}

/** 종목코드 → 야후 티커(예: 101930.KQ). 시장을 모르면 .KS → .KQ 순서로 확인하고 기억합니다. */
function symFor_(code) {
  code = padCode6_(code);
  if (!code) return '';
  var mk = marketOf_(code);
  if (mk) return code + '.' + mk;
  var hit = cacheRead_('sym:' + code, '');
  if (hit) return hit === '-' ? '' : hit;
  mk = naverMarket_(code);
  if (mk) { cacheWrite_('sym:' + code, code + '.' + mk, SYM_CACHE_SEC); return code + '.' + mk; }
  var order = ['KS', 'KQ'];
  for (var i = 0; i < order.length; i++) {
    var sym = code + '.' + order[i];
    if (yahooChart_(sym, '5d', '1d')) { cacheWrite_('sym:' + code, sym, SYM_CACHE_SEC); return sym; }
  }
  cacheWrite_('sym:' + code, '-', DIV_FAIL_CACHE_SEC);
  return '';
}

/* ------------------------------------------------------------------ 네이버 금융 (보조·폴백) */

/** 네이버 금융 JSON GET — 실패하면 null */
function naverJson_(url) {
  try {
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': BROWSER_UA } });
    if (res.getResponseCode() !== 200) return null;
    return JSON.parse(res.getContentText());
  } catch (e) { return null; }
}

/** 종목명 → { code, market } (네이버 자동완성 검색). 모르면 code:'' */
function naverSearch_(name) {
  name = String(name || '').trim();
  var out = { code: '', market: '' };
  if (!name) return out;
  var j = naverJson_('https://ac.stock.naver.com/ac?q=' + encodeURIComponent(name) + '&target=stock');
  var items = (j && j.items) || [];
  var dom = items.filter(function (it) { return it && String(it.nationCode || 'KOR') === 'KOR'; });
  var flat = name.replace(/\s+/g, '');
  var exact = dom.filter(function (it) { return String(it.name || '').replace(/\s+/g, '') === flat; })[0];
  var pick = exact || dom[0] || items[0];
  var code = padCode6_(pick && pick.code);
  if (!code) return out;
  var t = String((pick && (pick.typeCode || pick.typeName)) || '').toUpperCase();
  var mk = '';
  if (t.indexOf('KOSPI') >= 0) mk = 'KS';
  else if (t.indexOf('KOSDAQ') >= 0) mk = 'KQ';
  return { code: code, market: mk };
}

/** 종목코드 → 시장 접미어. 네이버 실시간 폴링이 알려 줍니다. 모르면 '' */
function naverMarket_(code) {
  code = padCode6_(code);
  if (!code) return '';
  var j = naverJson_('https://polling.finance.naver.com/api/realtime/domestic/stock/' + encodeURIComponent(code));
  var d = j && j.datas && j.datas[0];
  var mk = String(((d || {}).stockExchangeType || {}).code || '').toUpperCase();
  return (mk === 'KS' || mk === 'KQ') ? mk : '';
}

/** 종목코드 → 현재가 (네이버 실시간 폴링). 실패는 0 */
function naverPollPrice_(code) {
  code = padCode6_(code);
  if (!code) return 0;
  var j = naverJson_('https://polling.finance.naver.com/api/realtime/domestic/stock/' + encodeURIComponent(code));
  var d = j && j.datas && j.datas[0];
  var p = num_(d && d.closePrice);
  return p > 0 ? p : 0;
}

/** 종목코드 → 현재가 (네이버 모바일 API). 실패는 0 */
function naverPrice_(code) {
  code = padCode6_(code);
  if (!code) return 0;
  var j = naverJson_('https://m.stock.naver.com/api/stock/' + encodeURIComponent(code) + '/basic');
  if (!j) return 0;
  var p = num_(j.closePrice);
  if (p > 0) return p;
  p = num_(j.lastClosePrice);
  return p > 0 ? p : 0;
}

/** 종목코드 → 현재가. 야후 → 네이버 실시간 → 네이버 모바일 순서. { price, source } */
function quotePrice_(code, sym) {
  var p = sym ? yahooPrice_(sym) : 0;
  if (p > 0) return { price: p, source: 'yahoo' };
  p = naverPollPrice_(code);
  if (p > 0) return { price: p, source: 'naver-poll' };
  p = naverPrice_(code);
  if (p > 0) return { price: p, source: 'naver' };
  return { price: 0, source: '' };
}

/* ------------------------------------------------------------------ 네이버 공시 → 실제 수령월 (v1.5.0) */

/**
 * 네이버 금융 공시 목록 (m.stock.naver.com). 실패하면 null.
 * 한 건 = { itemCode, disclosureId, title, datetime, author }
 */
function naverDisclosureList_(code) {
  code = padCode6_(code);
  if (!code) return null;
  var j = naverJson_('https://m.stock.naver.com/api/stock/' + encodeURIComponent(code) + '/disclosure?pageSize=40&page=1');
  return Array.isArray(j) ? j : null;
}

/**
 * 공시 본문(HTML 표) → 줄마다 칸 배열.
 *   <td><span>6. 배당기준일</span></td><td><span>2025-12-31</span></td>
 *   → [['6. 배당기준일', '2025-12-31'], ...]
 */
function discRows_(html) {
  var s = String(html || '');
  s = s.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ');
  s = s.replace(/<\s*\/\s*(td|th)\s*>/gi, '\u0001');
  s = s.replace(/<\s*\/\s*tr\s*>/gi, '\u0002');
  s = s.replace(/<[^>]*>/g, '');
  s = s.replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
       .replace(/&quot;/gi, '"').replace(/&#39;/g, "'").replace(/&amp;/gi, '&');
  return s.split('\u0002').map(function (row) {
    return row.split('\u0001').map(function (c) { return String(c).replace(/\s+/g, ' ').trim(); });
  });
}

/** '2025-12-31' · '2025.12.31' · '-' → 'YYYY-MM-DD' (날짜가 아니면 '') */
function discDate_(v) {
  var m = String(v || '').match(/(\d{4}\s*[.\-\/년]\s*\d{1,2}\s*[.\-\/월]\s*\d{1,2})/);
  if (!m) return '';
  var p = m[1].match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!p) return '';
  var mo = Number(p[2]), d = Number(p[3]);
  if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return '';
  return p[1] + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
}

/** 'YYYY-MM-DD' + n일 → 'YYYY-MM-DD' (한국 시간과 무관하게 UTC 로 계산) */
function addDaysStr_(ds, n) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ds || ''));
  if (!m) return '';
  var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + num_(n)));
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}

/** 'YYYY-MM-DD' → 월(1~12). 아니면 0 */
function monthOfDate_(ds) {
  var m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(ds || ''));
  if (!m) return 0;
  var mo = Number(m[2]);
  return (mo >= 1 && mo <= 12) ? mo : 0;
}

/**
 * 배당 결정 공시 본문 → { basis, pay, agm, board }
 *   6. 배당기준일 / 7. 배당금지급 예정일자 / 9. 주주총회 예정일자 / 10. 이사회결의일(결정일)
 * '(정정)현금ㆍ현물배당 결정' 처럼 표가 두 번 나오면 뒤에 나오는(정정된) 값이 이깁니다.
 */
function discFields_(html) {
  var raw = {};
  discRows_(html).forEach(function (row) {
    if (!row || row.length < 2) return;
    var label = String(row[0] || '').replace(/\s+/g, '');
    var val = '';
    for (var i = row.length - 1; i >= 1; i--) { if (row[i]) { val = row[i]; break; } }
    if (/^6\.배당기준일/.test(label)) raw.basis = val;
    else if (/^7\.배당금지급예정일자/.test(label)) raw.pay = val;
    else if (/^9\.주주총회예정일자/.test(label)) raw.agm = val;
    else if (/^10\.이사회결의일/.test(label)) raw.board = val;
  });
  return { basis: discDate_(raw.basis), pay: discDate_(raw.pay), agm: discDate_(raw.agm), board: discDate_(raw.board) };
}

/**
 * 배당 한 건의 **실제 수령월**.
 *   ① 7. 배당금지급 예정일자가 있으면 그 달
 *   ② 9. 주주총회 예정일자 + 21일의 달 (2월 말 주총 → 3월, 3월 주총 → 4월)
 *   ③ 10. 이사회결의일 + 15일의 달 (5월 중순 → 5월, 8월 중순 → 8월, 11월 중순 → 11월)
 * 모르면 0.
 */
function discPayMonth_(f) {
  if (!f) return 0;
  var m = monthOfDate_(f.pay);
  if (m) return m;
  m = monthOfDate_(addDaysStr_(f.agm, 21));
  if (m) return m;
  m = monthOfDate_(addDaysStr_(f.board, 15));
  if (m) return m;
  return 0;
}

/**
 * 공시를 못 읽었을 때 쓰는 표준 한국주식 폴백: 12→4, 3→5, 6→8, 9→11, 그 외는 +2개월.
 * (배당기준일 이·삼개월 뒤에 통장에 들어오는 것이 보통입니다)
 */
function fallbackPayMonth_(m) {
  m = Math.round(num_(m));
  if (m === 12) return 4;
  if (m === 3) return 5;
  if (m === 6) return 8;
  if (m === 9) return 11;
  if (!(m >= 1 && m <= 12)) return 0;
  return ((m - 1 + 2) % 12) + 1;
}

/**
 * 종목코드 → { 기준월: { pay: 수령월, basis: 배당기준일, payDate, agm, board } }
 * 네이버 공시의 '현금ㆍ현물배당 결정'(폐쇄 공시 제외) 최근 5건을 읽어 기준일의 월로 키잉합니다.
 * 공시가 없으면 {}, 목록을 못 받으면 null. 6시간 캐시(실패 10분).
 */
function naverDividendPayMap_(code, opt) {
  code = padCode6_(code);
  if (!code) return null;
  opt = opt || {};
  var key = 'ndiv:' + code;
  var hit = cacheRead_(key, '');
  if (hit) {
    try {
      var c = JSON.parse(hit);
      if (c && typeof c.ok === 'boolean') return c.ok ? (c.map || {}) : null;
    } catch (e) {}
  }
  var list = naverDisclosureList_(code);
  if (!list) {
    cacheWrite_(key, JSON.stringify({ ok: false, at: new Date().toISOString() }), DISC_FAIL_CACHE_SEC);
    return null;
  }
  var decisions = list.filter(function (x) {
    var t = String((x && x.title) || '');
    return t.indexOf('배당') >= 0 && t.indexOf('결정') >= 0 && t.indexOf('폐쇄') < 0;
  }).slice(0, DISC_LOOKBACK);

  var map = {}, got = 0, start = Date.now();
  for (var i = 0; i < decisions.length; i++) {
    if (Date.now() - start > DISC_BUDGET_MS) break;
    if (opt.deadline && Date.now() > opt.deadline) break;
    var id = decisions[i] && decisions[i].disclosureId;
    if (!id) continue;
    var j = naverJson_('https://m.stock.naver.com/api/stock/' + encodeURIComponent(code) + '/disclosure/' + encodeURIComponent(id));
    var f = discFields_(((j || {}).disclosure || {}).contents);
    var bm = monthOfDate_(f.basis);
    if (!bm) continue;
    var pay = discPayMonth_(f);
    if (!pay) continue;
    var prev = map[bm];
    if (prev && String(prev.basis) >= f.basis) continue;   /* 같은 기준월이면 더 최근 기준일을 씁니다 */
    map[bm] = { pay: pay, basis: f.basis, payDate: f.pay, agm: f.agm, board: f.board };
    got += 1;
  }
  cacheWrite_(key, JSON.stringify({ ok: true, map: map, at: new Date().toISOString(), decisions: decisions.length, got: got }), DISC_CACHE_SEC);
  return map;
}

/**
 * 야후 배당 달 표(배당락월 키) → 실제 수령월 달 표.
 *   { 12: {per,date}, 3: {...}, 6: {...} }  →  { 4: {per,date,from:[12]}, 5:{...}, 8:{...} }
 * 같은 수령월로 모이는 배당이 있으면 금액을 더합니다.
 * 돌려주기: { pay: 수령월표, shift: {기준월: 수령월}, basis: [기준월…], used: 공시를 쓴 건수 }
 */
function payMonthMap_(months, disc) {
  var pay = {}, shift = {}, basis = [], used = 0;
  Object.keys(months || {}).forEach(function (k) {
    var m = Number(k);
    if (!(m >= 1 && m <= 12)) return;
    var hit = disc && disc[m];
    var target = (hit && hit.pay) ? hit.pay : fallbackPayMonth_(m);
    if (!target) return;
    shift[m] = target;
    basis.push(m);
    if (hit && hit.pay) used += 1;
    var cur = pay[target];
    if (cur) {
      cur.per += num_(months[m].per);
      cur.from.push(m);
    } else {
      pay[target] = { per: num_(months[m].per), date: months[m].date || '', from: [m], src: (hit && hit.pay) ? 'disclosure' : 'fallback' };
    }
  });
  Object.keys(pay).forEach(function (p) { pay[p].per = Math.round(pay[p].per * 100) / 100; });
  return { pay: pay, shift: shift, basis: basis.sort(function (a, b) { return a - b; }), used: used };
}

/* ------------------------------------------------------------------ 배당공시 (야후 파이낸스 → 네이버 금융) */

/**
 * 종목코드 → 최근 주당배당금(DPS)·배당수익률 (네이버 금융 통합 정보).
 * m.stock.naver.com/api/stock/{code}/integration 의 totalInfos 안에서
 *   { code:'dividend', value:'5,913원' }        ← 최근 결산 주당배당금
 *   { code:'dividendYieldRatio', value:'3.45%' }
 * 를 읽습니다. 6시간 캐시(실패는 10분만 기억).
 */
function naverDividendInfo_(code) {
  code = padCode6_(code);
  if (!code) return { ok: false, dps: 0, yieldRatio: 0 };
  var key = 'div:' + code;
  var hit = cacheRead_(key, '');
  if (hit) {
    try { var c = JSON.parse(hit); if (c && typeof c.ok === 'boolean') return c; } catch (e) {}
  }
  var out = { ok: false, dps: 0, yieldRatio: 0 };
  var j = naverJson_('https://m.stock.naver.com/api/stock/' + encodeURIComponent(code) + '/integration');
  if (j) {
    out.ok = true;
    (j.totalInfos || []).forEach(function (it) {
      if (!it) return;
      if (it.code === 'dividend') out.dps = num_(it.value);
      else if (it.code === 'dividendYieldRatio') out.yieldRatio = num_(String(it.value).replace('%', ''));
    });
    out.at = new Date().toISOString();
  }
  cacheWrite_(key, JSON.stringify(out), out.ok ? DIV_CACHE_SEC : DIV_FAIL_CACHE_SEC);
  return out;
}

/**
 * 종목코드 → 결산월(1~12). finance/summary 연간 손익의 마지막 열 제목('2025.12.')에서 읽습니다.
 * 모르면 12월(한국 상장사 대부분이 12월 결산)을 돌려 줍니다. 6시간 캐시.
 */
function naverFiscalMonth_(code) {
  code = padCode6_(code);
  if (!code) return 12;
  var key = 'fmon:' + code;
  var hit = cacheRead_(key, '');
  if (hit && /^\d{1,2}$/.test(hit)) return Number(hit);
  var month = 12;
  var j = naverJson_('https://m.stock.naver.com/api/stock/' + encodeURIComponent(code) + '/finance/summary');
  try {
    var ann = ((j || {}).chartIncomeStatement || {}).annual || {};
    var titles = ann.trTitleList || [];
    if (titles.length) {
      var t = String(titles[titles.length - 1].title || titles[titles.length - 1].key || '');
      var m = t.match(/(\d{1,2})\.?$/);
      if (m) {
        var v = Number(m[1]);
        if (v >= 1 && v <= 12) month = v;
      }
    }
  } catch (e) {}
  cacheWrite_(key, String(month), DIV_CACHE_SEC);
  return month;
}

/** 매매 기록에서 지금 보유 중인 수량(매수 + 초기보유 − 매도). 배당 기록은 수량에 영향 없음. */
function holdingsQty_(ss) {
  var qty = {}, order = [];
  var sh = ss.getSheetByName(TABS.trades);
  if (!sh || sh.getLastRow() < 2) return { qty: qty, order: order };
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.trades.length).getValues();
  rows.forEach(function (r) {
    var name = String(r[1] || '').trim();
    if (!name) return;
    var side = KR_TO_SIDE[String(r[2] || '').trim()] || 'buy';
    if (side === 'div') return;
    var q = num_(r[3]);
    if (qty[name] === undefined) { qty[name] = 0; order.push(name); }
    qty[name] += (side === 'sell' ? -q : q);
  });
  order.forEach(function (n) { qty[n] = Math.round(qty[n] * 10000) / 10000; });
  return { qty: qty, order: order };
}

/**
 * 배당공시 탭을 지금 보유 종목에 맞춰 자동으로 채우고 고칩니다.
 *  · 보유 수량 > 0 인 종목마다, 실제로 배당을 받는 달(수령월)마다 자동 행 1개(id = auto-{코드}-{수령월})을 유지
 *      예) 분기배당(3·6·9·12월) → 4행, 연 1회(12월) → 1행, 인화정공(9·12월) → 2행
 *  · 주당예상 = 야후 파이낸스에 기록된 그 달의 주당배당금, 수량 = 보유 수량
 *  · 야후가 응답하지 못하면 네이버 금융의 최근 DPS·결산월로 대신하고, 그것도 안 되면 기존 행을 그대로 둡니다.
 *  · 사용자 행(id가 auto- 아님)과 사용자가 채운 주당확정·배당기준일·지급일·메모는 보존
 *  · 보유 수량이 0이 된 자동 행은 지우되, 사용자가 값을 채운 행은 수량 0으로 남겨 보존
 */
function refreshDividends_(ss, codes, opt) {
  ss = ss || ss_();
  codes = codes || {};
  opt = opt || {};
  var deadline = opt.deadline || (Date.now() + PRICE_BUDGET_MS);
  var sh = ensureHeader_(tab_(ss, TABS.dividends, HEADERS.dividends), HEADERS.dividends);
  var last = sh.getLastRow();
  var raw = last > 1 ? sh.getRange(2, 1, last - 1, HEADERS.dividends.length).getValues() : [];
  var userRows = [], autoRows = [];
  raw.forEach(function (r, i) {
    var name = String(r[0] || '').trim();
    if (!name) return;
    var rec = {
      name: name, month: num_(r[1]) || 1, expectedPer: num_(r[2]),
      confirmedPer: nullNum_(r[3]), qty: num_(r[4]),
      exDate: dateStr_(r[5]), payDate: dateStr_(r[6]),
      note: String(r[7] || ''), id: String(r[8] || '').trim()
    };
    if (/^auto-/.test(rec.id)) autoRows.push(rec);
    else {
      if (!rec.id) rec.id = stableId_(rec.name + '|' + rec.month + '|' + i);   /* ID 없는 옛 행에도 고정 ID */
      userRows.push(rec);
    }
  });

  var hold = holdingsQty_(ss);
  var out = [], items = [];
  var added = 0, updated = 0, removed = 0, kept = 0, failed = 0, skipped = 0;
  var taken = {}, budget = MAX_AUTO_DIV;

  function userHas(name, month) {
    for (var i = 0; i < userRows.length; i++) {
      if (userRows[i].name === name && (num_(userRows[i].month) || 1) === month) return true;
    }
    return false;
  }
  function hasUserContent(rec) {
    return rec.confirmedPer !== null || !!rec.payDate || !!rec.exDate || !!rec.note;
  }
  function keepPrev(rec, qty, dropIfEmpty) {
    taken[rec.id] = 1;
    rec.qty = qty;
    if (dropIfEmpty && !hasUserContent(rec)) { removed += 1; return; }
    if (dropIfEmpty) kept += 1;
    out.push(rec);
  }
  function sameRow(a, b) {
    return a.name === b.name && num_(a.month) === num_(b.month) && num_(a.expectedPer) === num_(b.expectedPer) &&
      num_(a.qty) === num_(b.qty) &&
      (a.confirmedPer === b.confirmedPer || num_(a.confirmedPer) === num_(b.confirmedPer)) &&
      (a.exDate || '') === (b.exDate || '') && (a.payDate || '') === (b.payDate || '') &&
      (a.note || '') === (b.note || '');
  }
  function emptyCarry() { return { confirmedPer: null, exDate: '', payDate: '', note: '' }; }

  hold.order.filter(function (n) { return hold.qty[n] > 0; }).forEach(function (name) {
    var qty = hold.qty[name];
    var prev = autoRows.filter(function (a) { return a.name === name; });
    if (budget <= 0 || Date.now() > deadline) { prev.forEach(function (p) { keepPrev(p, qty, false); }); skipped += 1; return; }
    budget -= 1;

    var code = padCode6_(codes[name]) || lookupStock_(name).code;
    var sym = code ? symFor_(code) : '';
    var months = sym ? yahooDivMonthsCached_(sym) : null;
    var source = 'yahoo';
    /* v1.5.0 — 배당락월을 실제 수령월로 바꿀 공시 맵 (기준월 → 수령월) */
    var disc = code ? naverDividendPayMap_(code, opt) : null;

    if (!months || !Object.keys(months).length) {
      /* 야후가 응답하지 못했거나 배당 이벤트가 없음 — 네이버 금융으로 교차 확인합니다. */
      var info = code ? naverDividendInfo_(code) : { ok: false, dps: 0 };
      if (info.ok && info.dps > 0) {
        if (prev.length) {
          /* 이미 받아 둔 달별 행이 있으면 그대로 두고 수량만 맞춥니다. */
          prev.forEach(function (p) { keepPrev(p, qty, false); });
          items.push({ name: name, code: code, ok: true, source: 'naver-keep', dps: info.dps, months: prev.map(function (p) { return num_(p.month); }), qty: qty });
          return;
        }
        months = {};
        months[clampMonth_(naverFiscalMonth_(code))] = { per: info.dps, date: '' };
        source = 'naver';
      } else if (months) {
        /* 야후는 정상 응답했는데 배당이 없음 → 무배당으로 보고 자동 행을 정리합니다. */
        source = 'yahoo';
      } else {
        failed += 1;
        prev.forEach(function (p) { keepPrev(p, qty, false); });
        items.push({ name: name, code: code, ok: false, source: '', dps: 0, months: prev.map(function (p) { return num_(p.month); }), qty: qty });
        return;
      }
    }

    /* v1.5.0 — 3·6·9·12월(배당락월)을 실제 통장에 들어오는 달(4·5·8·11월 등)로 옮깁니다. */
    var shift = {}, fromBasis = [];
    if (months && Object.keys(months).length) {
      var pm = payMonthMap_(months, disc);
      months = pm.pay;
      shift = pm.shift || {};
      fromBasis = pm.basis || [];
      if (pm.used) source = source + '+disclosure';
    }

    /* 달별로 사용자가 채운 값은 이어받습니다.
       v1.4.0 이 만들던 배당락월 행(auto-{코드}-12)을 수령월 행으로 옮길 때도 값을 잃지 않습니다. */
    var carry = {};
    prev.forEach(function (p) {
      var m = num_(p.month) || 1;
      var key = m;
      if (!months[m] && shift[m]) key = shift[m];
      var c = carry[key] || (carry[key] = emptyCarry());
      if (c.confirmedPer === null && p.confirmedPer !== null) c.confirmedPer = p.confirmedPer;
      if (!c.exDate && p.exDate) c.exDate = p.exDate;
      if (!c.payDate && p.payDate) c.payDate = p.payDate;
      if (!c.note && p.note) c.note = p.note;
    });

    var monthList = Object.keys(months).map(Number).filter(function (m) { return m >= 1 && m <= 12; })
      .sort(function (a, b) { return a - b; });
    var made = [];
    var madeMonths = {};
    monthList.forEach(function (m) {
      if (userHas(name, m)) {
        /* 같은 종목·같은 달을 사용자가 직접 넣었으면 자동 행은 만들지 않습니다(이중 계산 방지). */
        prev.filter(function (p) { return (num_(p.month) || 1) === m; }).forEach(function (p) {
          taken[p.id] = 1;
          if (hasUserContent(p)) { p.qty = 0; kept += 1; out.push(p); } else removed += 1;
        });
        return;
      }
      var c = carry[m] || emptyCarry();
      madeMonths[m] = 1;
      made.push({
        name: name, month: m, expectedPer: months[m].per, confirmedPer: c.confirmedPer,
        qty: qty, exDate: c.exDate, payDate: c.payDate, note: c.note,
        id: 'auto-' + code + '-' + m
      });
    });

    made.forEach(function (rec) {
      var old = prev.filter(function (p) { return p.id === rec.id; })[0];
      taken[rec.id] = 1;
      if (!old) added += 1;
      else if (!sameRow(old, rec)) updated += 1;
      out.push(rec);
    });
    /* 이번에 만들지 않은 기존 자동 행 — 그 달 배당이 사라졌거나 종목코드가 바뀐 경우 */
    prev.forEach(function (p) {
      if (taken[p.id]) return;
      taken[p.id] = 1;
      var om = num_(p.month) || 1;
      var to = (!months[om] && shift[om]) ? shift[om] : 0;
      /* v1.4.0 의 배당락월 행을 수령월 행으로 옮긴 경우 — 값을 옮겨 담았으니 옛 행은 지웁니다 */
      if (to && madeMonths[to]) { removed += 1; return; }
      if (hasUserContent(p)) { p.qty = 0; kept += 1; out.push(p); }
      else removed += 1;
    });

    var dps = 0;
    monthList.forEach(function (m) { dps += num_(months[m].per); });
    items.push({
      name: name, code: code, ok: true, source: source, dps: Math.round(dps * 100) / 100,
      months: monthList, payMonths: monthList, basisMonths: fromBasis, qty: qty
    });
  });

  /* 보유하지 않게 된 종목의 자동 행 — 사용자가 채운 값이 없으면 정리 */
  autoRows.forEach(function (p) {
    if (taken[p.id]) return;
    if (hasUserContent(p)) { p.qty = 0; kept += 1; out.push(p); }
    else removed += 1;
  });

  var rows = userRows.concat(out);
  var next = rows.map(function (x) {
    return [
      x.name, x.month, x.expectedPer,
      (x.confirmedPer === null || x.confirmedPer === '' || x.confirmedPer === undefined) ? '' : x.confirmedPer,
      x.qty, x.exDate || '', x.payDate || '', x.note || '', x.id || ''
    ];
  });
  var same = next.length === raw.length && JSON.stringify(next) === JSON.stringify(raw);
  if (!same) {
    clearBody_(sh, HEADERS.dividends.length);
    if (next.length) sh.getRange(2, 1, next.length, HEADERS.dividends.length).setValues(next);
  }
  return {
    ok: true, dividends: rows.map(divOut_), rows: rows.length,
    added: added, updated: updated, removed: removed, kept: kept, failed: failed, skipped: skipped,
    partial: skipped > 0, items: items, wrote: !same
  };
}

/** 배당 행 → 앱이 읽는 모양 */
function divOut_(x) {
  return {
    id: x.id || '', name: x.name, month: x.month, expectedPer: x.expectedPer,
    confirmedPer: (x.confirmedPer === null || x.confirmedPer === undefined || x.confirmedPer === '') ? null : x.confirmedPer,
    qty: x.qty, exDate: x.exDate || '', payDate: x.payDate || '', note: x.note || ''
  };
}

/** 빈칸이면 '', 아니면 숫자 (셀에 쓰는 값) */
function cellNum_(v) {
  if (v === null || v === undefined || v === '') return '';
  return num_(v);
}

/** 빈칸이면 null, 아니면 숫자 (주당확정 처럼 '아직 없음'과 0을 구분해야 하는 값) */
function nullNum_(v) {
  if (v === null || v === undefined || v === '') return null;
  return num_(v);
}

function clampMonth_(m) {
  m = Math.round(num_(m));
  if (!(m >= 1 && m <= 12)) m = 12;
  return m;
}

/** ID가 없던 옛 행에 붙일 고정 ID */
function stableId_(seed) {
  var s = String(seed), h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) & 0x7fffffff;
  return 'u' + h.toString(36);
}

/** 시세 탭 B열(종목코드)에 6자리 문자열로 씁니다. 앞자리 0이 사라지지 않게 셀을 텍스트로 둡니다. */
function setCodeCell_(sh, row, code) {
  code = padCode6_(code);
  if (!code) return;
  var cell = sh.getRange(row, 2);
  try { cell.setNumberFormat('@'); } catch (e) {}
  try { cell.setValue(code); } catch (e) {}
}

/**
 * 시세 탭을 최신으로:
 *  · 매매기록에 있는데 시세 탭에 없는 종목 → 줄 추가
 *  · 코드가 빈 종목 → 종목코드 표(krx-codes.json) → 네이버 검색 순서로 채움
 *  · 숫자로 읽혀 앞자리 0이 사라진 코드(3570) → 003570 으로 되살려 기록
 *  · 코드가 있는 종목 → 야후 파이낸스 현재가(실패하면 네이버)로 C열 갱신(수식이 있는 칸은 건드리지 않음)
 */
function refreshPrices_(ss, opt) {
  ss = ss || ss_();
  opt = opt || {};
  var deadline = opt.deadline || (Date.now() + PRICE_BUDGET_MS);
  var sh = ensureHeader_(tab_(ss, TABS.prices, HEADERS.prices), HEADERS.prices);
  var last = sh.getLastRow();
  var values = last > 1 ? sh.getRange(2, 1, last - 1, 4).getValues() : [];
  /* C열 수식은 한 번에 읽습니다(줄마다 부르면 느림) */
  var formulas = last > 1 ? sh.getRange(2, 3, last - 1, 1).getFormulas() : [];
  var entries = [], byName = {};
  values.forEach(function(r, i){
    var name = String(r[0] || '').trim();
    if (!name) return;
    var raw = String(r[1] === null || r[1] === undefined ? '' : r[1]).trim();
    var e = {
      row: i + 2, name: name,
      code: padCode6_(raw), rawCode: raw,
      value: num_(r[2]),
      formula: String((formulas[i] || [''])[0] || '')
    };
    entries.push(e); byName[name] = e;
  });

  /* ⓪ 앞자리 0이 사라진 코드 되살리기 (3570 → 003570) */
  entries.forEach(function(e){
    if (e.code && e.rawCode !== e.code) setCodeCell_(sh, e.row, e.code);
  });

  /* ① 매매기록 종목 중 빠진 줄 추가 */
  var added = 0;
  tradeNames_(ss).forEach(function(n){
    if (byName[n] || entries.length >= 80) return;
    var row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, 4).setValues([[n, '', '', '']]);
    var e = { row: row, name: n, code: '', rawCode: '', value: 0, formula: '' };
    entries.push(e); byName[n] = e; added += 1;
  });

  /* ② 종목코드 채우기 */
  var codes = {}, coded = 0, skipped = 0;
  entries.forEach(function(e){
    if (!e.code) {
      if (Date.now() > deadline) { skipped += 1; }
      else {
        var found = lookupStock_(e.name);
        if (found.code) { e.code = found.code; setCodeCell_(sh, e.row, e.code); coded += 1; }
      }
    }
    if (e.code) codes[e.name] = e.code;
  });

  /* ③ 현재가 (60초 캐시) — 야후 파이낸스 우선, 네이버는 보조 */
  var cached = cacheGet_('prices');
  var prices = {}, got = 0, failed = 0;
  var sources = { yahoo: 0, 'naver-poll': 0, naver: 0, cached: 0 };
  entries.forEach(function(e){
    if (!e.code) {
      /* 코드를 못 찾았어도 시세 탭에 숫자가 있으면 그 값을 그대로 전달합니다. */
      if (e.value > 0) prices[e.name] = e.value;
      return;
    }
    var p = num_(cached[e.name]);
    var src = 'cached';
    if (!(p > 0)) {
      if (Date.now() > deadline) { skipped += 1; }
      else {
        var q = quotePrice_(e.code, symFor_(e.code));
        p = q.price; src = q.source;
      }
    }
    if (p > 0) {
      prices[e.name] = p; got += 1;
      if (sources[src] !== undefined) sources[src] += 1;
      if (!e.formula) sh.getRange(e.row, 3).setValue(p);    /* GOOGLEFINANCE 수식은 보존 */
    } else {
      failed += 1;
      if (e.value > 0) prices[e.name] = e.value;            /* 실패 시 기존 숫자 폴백 */
    }
  });
  if (got) cachePut_('prices', prices);

  var now = new Date();
  if (entries.length) sh.getRange(2, 4).setValue(now);
  return {
    ok: true, prices: prices, codes: codes,
    updated: now.toISOString(), refreshed: got, added: added, coded: coded, failed: failed,
    partial: skipped > 0, source: 'yahoo', sources: sources
  };
}

function cacheGet_(k) {
  try {
    var v = CacheService.getScriptCache().get('sn:' + k);
    return v ? JSON.parse(v) : {};
  } catch (e) { return {}; }
}
function cachePut_(k, o) {
  try { CacheService.getScriptCache().put('sn:' + k, JSON.stringify(o), PRICE_CACHE_SEC); } catch (e) {}
}

/* ------------------------------------------------------------------ 자가 진단 */

/**
 * 이 시트의 탭별 열 상태 — 새 열(v1.6.0)이 붙었는지 확인하는 용도입니다.
 *   { trades:{tab:'매매기록', cols:16, have:16, missing:[]}, ... }
 * have < cols 이면 아직 저장을 한 번 하지 않아 머리글이 덧붙지 않은 상태입니다.
 */
function schema_() {
  var ss = ss_();
  var out = {};
  Object.keys(TABS).forEach(function (k) {
    var sh = ss.getSheetByName(TABS[k]);
    if (!sh) { out[k] = null; return; }
    var row = sh.getRange(1, 1, 1, HEADERS[k].length).getValues()[0];
    var have = 0, missing = [];
    for (var i = 0; i < HEADERS[k].length; i++) {
      if (String(row[i] || '').trim() === HEADERS[k][i]) have += 1;
      else missing.push(HEADERS[k][i]);
    }
    out[k] = { tab: TABS[k], cols: HEADERS[k].length, have: have, missing: missing };
  });
  return out;
}

/**
 * 외부 소스가 이 스크립트에서 실제로 열리는지 확인합니다.
 *   .../exec?action=diag
 * 시세 탭 종목 3개로 종목코드 표·야후·네이버를 차례로 시험하고 결과만 돌려 줍니다.
 */
function probeUrl_(url) {
  var t0 = Date.now();
  try {
    var res = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      headers: { 'User-Agent': BROWSER_UA }
    });
    return { code: res.getResponseCode(), len: (res.getContentText() || '').length, ms: Date.now() - t0 };
  } catch (e) {
    return { err: String(e), ms: Date.now() - t0 };
  }
}

function diag_() {
  var ss = ss_();
  var names = tradeNames_(ss).slice(0, 3);
  var out = { ok: true, app: 'stocknote', version: BACKEND_VERSION, now: new Date().toISOString(), sources: {}, rawProbe: {}, sample: [], schema: schema_() };
  out.rawProbe.krx = probeUrl_(KRX_CODES_URL);
  out.rawProbe.yahoo = probeUrl_(YAHOO_HOSTS[0] + '/v8/finance/chart/005930.KS?range=1d&interval=1d');
  var t0 = Date.now();
  var idx = krxIndex_();
  out.sources.krx = { ok: idx.count > 0, count: idx.count, at: idx.at, ms: Date.now() - t0 };
  t0 = Date.now();
  out.sources.yahooPrice = { ok: yahooPrice_('005930.KS') > 0, ms: Date.now() - t0 };
  t0 = Date.now();
  out.sources.yahooDiv = { ok: yahooDividendMonths_('005930.KS') !== null, ms: Date.now() - t0 };
  t0 = Date.now();
  out.sources.naverPoll = { ok: naverPollPrice_('005930') > 0, ms: Date.now() - t0 };
  t0 = Date.now();
  out.sources.naverBasic = { ok: naverPrice_('005930') > 0, ms: Date.now() - t0 };
  t0 = Date.now();
  out.sources.naverDisclosure = { ok: naverDisclosureList_('005930') !== null, ms: Date.now() - t0 };
  names.forEach(function (n) {
    var s = lookupStock_(n);
    var rec = { name: n, code: s.code, market: s.market };
    if (s.code) {
      var sym = symFor_(s.code);
      rec.sym = sym;
      rec.price = sym ? yahooPrice_(sym) : 0;
      var months = sym ? yahooDividendMonths_(sym) : null;
      rec.divMonths = months ? Object.keys(months).map(Number).sort(function (a, b) { return a - b; }) : null;
      /* v1.5.0 — 배당락월(divMonths) → 실제 수령월(payMonths) 변환 결과를 함께 보여 줍니다. */
      var disc = naverDividendPayMap_(s.code);
      var pm = months ? payMonthMap_(months, disc) : null;
      rec.payMonths = (pm && Object.keys(pm.pay).length) ? Object.keys(pm.pay).map(Number).sort(function (a, b) { return a - b; }) : null;
      rec.divSource = pm ? (pm.used ? 'disclosure' : 'fallback') : '';
    }
    out.sample.push(rec);
  });
  return out;
}

/* ------------------------------------------------------------------ 쓰기 */

function saveAll_(req) {
  var data = (req && req.data) || {};
  var clear = !!(req && req.clear);
  var ss = ss_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { ok: false, error: '다른 기기가 저장 중입니다. 잠시 뒤 다시 시도해 주세요.' };
  }
  try {
    var trades = Array.isArray(data.trades) ? data.trades : [];
    var divs = Array.isArray(data.dividends) ? data.dividends : [];
    var settings = data.settings || {};

    if (!clear && trades.length === 0 && divs.length === 0 && num_(settings.principal) <= 0 &&
        !(Array.isArray(data.cashflows) && data.cashflows.length)) {
      return { ok: false, error: '빈 데이터라 기존 시트를 지우지 않았습니다. (정말 비울 때만 clear:true)' };
    }

    writeTrades_(ss, trades);
    writeDividends_(ss, divs);
    writeGurus_(ss, Array.isArray(data.gurus) ? data.gurus : []);
    writeCurve_(ss, Array.isArray(data.curve) ? data.curve : []);
    writeSettings_(ss, settings, data.prices || {}, data.sectors || {}, data.customReasons || {},
      Array.isArray(data.cashflows) ? data.cashflows : []);
    writePrices_(ss, data.prices || {});

    /* v1.3.0 — 저장 직후 시세·배당도 같이 맞춰 둡니다. 실패해도 저장 결과는 그대로 돌려 줍니다. */
    var fresh = null;
    try { fresh = refreshMarket_(ss); } catch (e) { fresh = null; }
    var out = { ok: true, app: 'stocknote', version: BACKEND_VERSION, savedAt: new Date().toISOString() };
    if (fresh && fresh.ok) {
      out.prices = fresh.prices;
      out.codes = fresh.codes;
      out.dividends = fresh.dividends;
      out.updated = fresh.updated;
      out.refreshed = fresh.refreshed;
      out.divAdded = fresh.divAdded;
      out.divUpdated = fresh.divUpdated;
      out.divRemoved = fresh.divRemoved;
      out.divFailed = fresh.divFailed;
    }
    return out;
  } finally {
    lock.releaseLock();
  }
}

function clearBody_(sh, width) {
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, width).clearContent();
}

function writeTrades_(ss, list) {
  var sh = ensureHeader_(tab_(ss, TABS.trades, HEADERS.trades), HEADERS.trades);
  clearBody_(sh, HEADERS.trades.length);
  if (!list.length) return;
  var rows = list.map(function(t){
    var qty = num_(t.qty), price = num_(t.price);
    return [
      t.date || '', String(t.name || ''), SIDE_TO_KR[t.side] || '매수',
      qty, price, qty * price,
      FUND_TO_KR[t.funding] || '현금',
      (t.reasons || []).join(', '),
      t.mood || '보통', t.horizon || '중기',
      t.rule || '', t.memo || '', t.id || '',
      /* v1.6.0 — 확신도·자가점검·규율점수. 값이 없으면 빈칸으로 두고 옛 시트와 같은 모양을 유지합니다. */
      cellNum_(t.confidence), checksCell_(t.checks), cellNum_(t.disciplineScore)
    ];
  });
  sh.getRange(2, 1, rows.length, HEADERS.trades.length).setValues(rows);
  sh.getRange(2, 1, rows.length, HEADERS.trades.length).setVerticalAlignment('middle');
}

function writeDividends_(ss, list) {
  var sh = ensureHeader_(tab_(ss, TABS.dividends, HEADERS.dividends), HEADERS.dividends);
  var last = sh.getLastRow();
  var old = last > 1 ? sh.getRange(2, 1, last - 1, HEADERS.dividends.length).getValues() : [];
  var oldAuto = {};
  old.forEach(function(r){
    var id = String(r[8] || '').trim();
    if (/^auto-/.test(id)) oldAuto[id] = r;
  });
  var incomingIds = {};
  var rows = list.map(function(x){
    var id = String(x.id || '');
    if (id) incomingIds[id] = 1;
    var conf = cellNum_(x.confirmedPer), ex = x.exDate || '', pay = x.payDate || '', note = x.note || '';
    /* 자동 행은 서버가 관리하는 행 — 기기에 남은 예전 사본이 사용자가 채운 값을 지우지 않도록
       빈 칸은 시트에 있던 값으로 채워 씽니다. */
    if (/^auto-/.test(id) && oldAuto[id]) {
      var o = oldAuto[id];
      if (conf === '') conf = cellNum_(o[3]);
      if (!ex) ex = dateStr_(o[5]);
      if (!pay) pay = dateStr_(o[6]);
      if (!note) note = String(o[7] || '');
    }
    return [String(x.name || ''), num_(x.month) || 1, num_(x.expectedPer), conf, num_(x.qty), ex, pay, note, id];
  });
  /* 앱이 아직 모르는 자동 행(auto-)은 지우지 않고 뒤에 붙여 둡니다.
     예전 앱이 저장해도 자동으로 채운 배당 행이 사라지지 않습니다. */
  old.forEach(function(r){
    var nm = String(r[0] || '').trim();
    var id = String(r[8] || '').trim();
    if (!nm || !/^auto-/.test(id) || incomingIds[id]) return;
    rows.push(r);
  });
  clearBody_(sh, HEADERS.dividends.length);
  if (!rows.length) return;
  sh.getRange(2, 1, rows.length, HEADERS.dividends.length).setValues(rows);
}

function writeGurus_(ss, list) {
  var sh = ensureHeader_(tab_(ss, TABS.gurus, HEADERS.gurus), HEADERS.gurus);
  clearBody_(sh, HEADERS.gurus.length);
  if (!list.length) return;
  var rows = list.map(function(g){
    return [
      g.author || '', g.title || '', (g.tags || []).join(', '),
      (g.points || []).join(' / '), g.src || '', g.id || '',
      /* v1.6.0 — 트리거·발췌·링크 */
      (g.triggers || []).join(', '), g.excerpt || '', g.url || ''
    ];
  });
  sh.getRange(2, 1, rows.length, HEADERS.gurus.length).setValues(rows);
}

function writeCurve_(ss, list) {
  var sh = ensureHeader_(tab_(ss, TABS.curve, HEADERS.curve), HEADERS.curve);
  clearBody_(sh, HEADERS.curve.length);
  if (!list.length) return;
  var rows = list.map(function(p){ return [p.date || '', num_(p.total), num_(p.principal), p.memo || '']; });
  sh.getRange(2, 1, rows.length, HEADERS.curve.length).setValues(rows);
}

function writeSettings_(ss, s, prices, sectors, customReasons, cashflows) {
  var sh = ensureHeader_(tab_(ss, TABS.settings, HEADERS.settings), HEADERS.settings);
  clearBody_(sh, HEADERS.settings.length);
  var rows = SETTING_KEYS.map(function(pair){ return [pair[1], num_(s[pair[0]]), pair[2]]; });
  rows.push([SETTING_JSON.prices, JSON.stringify(prices || {}), '앱이 저장한 현재가(JSON)']);
  rows.push([SETTING_JSON.sectors, JSON.stringify(sectors || {}), '앱에서 직접 고른 종목별 섹터(JSON)']);
  rows.push([SETTING_JSON.customReasons, JSON.stringify(customReasons || {}), '앱에서 +직접 입력으로 넣은 이유 태그(JSON)']);
  /* v1.6.0 — 입출금 원장. 날짜·구분(in/out)·금액·메모만 JSON 으로 담습니다. */
  rows.push([SETTING_JSON.cashflows, JSON.stringify((Array.isArray(cashflows) ? cashflows : []).map(function(x){
    return { id: String((x && x.id) || ''), date: (x && x.date) || '', type: (x && x.type) === 'out' ? 'out' : 'in',
             amount: num_(x && x.amount), memo: String((x && x.memo) || '') };
  })), '앱의 입출금 원장(JSON) — 날짜·구분·금액·메모']);
  rows.push(['앱연결시각', new Date().toISOString(), '앱이 마지막으로 저장한 시각']);
  sh.getRange(2, 1, rows.length, 3).setValues(rows);
}

/**
 * 시세 탭에 현재가를 숫자로 남깁니다.
 * 이미 GOOGLEFINANCE 수식이 들어 있는 C열 셀은 덮어쓰지 않습니다.
 */
function writePrices_(ss, prices) {
  var sh = tab_(ss, TABS.prices, HEADERS.prices);
  if (sh.getLastRow() === 1 && Object.keys(prices).length){
    sh.setColumnWidth(1, 140);
  }
  var names = Object.keys(prices || {});
  if (!names.length) return;
  var existing = {};
  if (sh.getLastRow() > 1){
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
    rows.forEach(function(r, i){
      var nm = String(r[0] || '').trim();
      var raw = String(r[1] === null || r[1] === undefined ? '' : r[1]).trim();
      var code = padCode6_(raw);
      if (nm) existing[nm] = { row: i + 2, code: r[1], formula: sh.getRange(i + 2, 3).getFormula() };
      /* 숫자로 읽어 앞자리 0이 사라진 코드(3570)를 003570 으로 되살려 적습니다. */
      if (nm && code && raw !== code) setCodeCell_(sh, i + 2, code);
    });
  }
  var nextRow = sh.getLastRow() + 1;
  names.forEach(function(nm){
    var v = num_(prices[nm]);
    if (!(v > 0)) return;
    var e = existing[nm];
    if (e){
      if (!e.formula) sh.getRange(e.row, 3).setValue(v);   // 수식이 없을 때만 숫자로 갱신
    } else {
      sh.getRange(nextRow, 1, 1, 3).setValues([[nm, '', v]]);
      var found = lookupStock_(nm);
      if (found.code) setCodeCell_(sh, nextRow, found.code);
      nextRow += 1;
    }
  });
  sh.getRange(1, 4).setValue('갱신시각');
  sh.getRange(2, 4).setValue(new Date());
}

/* ------------------------------------------------------------------ 작은 도구들 */

function num_(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  /* 유니코드 마이너스(−)·전각 마이너스(－)도 부호로 읽습니다. */
  var n = Number(String(v).replace(/[,\s원₩]/g, '').replace(/[−－]/g, '-'));
  return isFinite(n) ? n : 0;
}

function splitList_(v) {
  return String(v || '').split(/[,，]/).map(function(s){ return s.trim(); }).filter(Boolean);
}

function dateStr_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  var m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return s;
}

/* ------------------------------------------------------------------ 편의(수동 실행) */

/**
 * 편집기에서 한 번 실행하면 필요한 탭을 모두 만들고 시세 탭에 예시 종목 행을 넣습니다.
 * (앱을 연결하기 전에 시트 모양을 보고 싶을 때만 쓰세요. 기존 데이터는 건드리지 않습니다.)
 */
function setupSheets() {
  var ss = ss_();
  Object.keys(TABS).forEach(function(k){
    tab_(ss, TABS[k], HEADERS[k]);
  });
  var sh = ss.getSheetByName(TABS.prices);
  if (sh.getLastRow() === 1){
    sh.getRange(2, 1, 4, 2).setValues([
      ['삼성전자', '005930'],
      ['SK텔레콤', '017670'],
      ['KB금융', '105560'],
      ['맥쿼리인프라', '088980']
    ]);
    sh.getRange(2, 3, 4, 1).setFormula('=IF(B2="","",GOOGLEFINANCE("KRX:" & B2))');
    sh.getRange(2, 4, 4, 1).setValue(new Date());
    sh.setColumnWidth(1, 140);
    sh.setColumnWidth(2, 100);
    sh.setColumnWidth(3, 120);
  }
  return '탭 준비 완료: ' + Object.keys(TABS).map(function(k){ return TABS[k]; }).join(', ');
}

/** 편집기에서 외부 연결 권한 확인·승인용 (실행 로그 확인) */
function testFetch() {
  var r1 = probeUrl_(KRX_CODES_URL);
  var r2 = probeUrl_(YAHOO_HOSTS[0] + '/v8/finance/chart/005930.KS?range=1d&interval=1d');
  var msg = 'krx=' + JSON.stringify(r1) + ' | yahoo=' + JSON.stringify(r2);
  Logger.log(msg);
  return msg;
}
