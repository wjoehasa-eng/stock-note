# 주식노트 (stock-note) v4.0.0

매매·배당을 기록하고, 5년 투자 기록으로 나의 매매 습관을 비춰 보는 설치형 웹앱(PWA).
**공개 저장소에는 실제 계좌 금액·종목·거래내역이 전혀 없다.** 기본 상태는 익명 데모 데이터이고,
내 기록은 이 기기의 `localStorage` 와 본인의 비공개 구글 시트에만 저장된다.

- 라이브: <https://wjoehasa-eng.github.io/stock-note/> (데모 `?demo=1`)
- 소스: `index.html`(단일 파일: HTML+CSS+JS) · `sw.js` · `manifest.webmanifest` · 아이콘 · `krx-codes.json`
- 백엔드(비공개 시트에 붙이는 Apps Script): `apps-script/Code.gs` **v1.6.0**

## v4.0.0 — 4탭 통합 개편

| 탭 | 내용 |
|---|---|
| **1 성적표(홈)** | `앱 표시 그대로` ↔ `실측 보정(나무·세후)` 토글 · 평가·실현·배당 3단 구조 · 원금 대비 평가 게이지 & 본전 필요 상승률 · **원금 vs 자산 추이**(일별 순투입 원금 계단선 + 시트 자산추이 스냅샷 자산선 + 기간 칩·터치 툴팁) · 연도별 회전액·배당 SVG 차트 · 나무증권 실측 교차검증 |
| **2 매매·배당 기록** | ＋ 새 매매 입력(날짜·종목·매수/매도·수량·단가·이유/메모) · ＋ 배당 입력 · 배당공시 자동조회 · 내 기록 목록 · 종목별 타임라인(YY.MM.DD + 연도 구분 헤더, 가격대별 매수 집중도, 나무증권 실측 대조) |
| **3 메타인지 거울** | **종합 투자 메타인지 브리핑**(유형 배지 4개 · 4대 게이지: 분산도/추격매수/회전효율/배당방어 · 잘한 판단 vs 아픈 패턴) · 쏠림도 · 4대 패턴 진단 · 종목별 실현손익 TOP/BOTTOM/전체 검색(실측 보정 모드 연동) |
| **4 시뮬레이터** | 추가 매수(물타기) 슬라이더 · 목표가 & 계좌 회복 계산기(추가 매수 실시간 연동, 프리셋) · 배당 현금흐름 전망 |

### v4.0.0에서 바뀐 점
- **제거**: 고수매칭(현인 지혜) 탭과 매칭 UI, 4문항 규율 자가점검·확신도·위기 신호등 UI.
  시트의 기존 `고수매칭` 탭·매매기록 14~16열 데이터는 **지우지 않고 그대로 보존**한다(화면에서만 숨김).
- **5년 데이터 번들(.json)**: 상단 배너 또는 ⚙ 설정 → `불러오기` 로 한 번 불러오면 `localStorage('stocknote.mirror.v1')` 에 저장.
  시트에 새로 기록한 매매(매수/매도)·확정 배당은 번들에 **자동 합산**된다(초기보유 `init` 행은 기준선이라 합산하지 않음).
- **실시간 시세**: 시트의 `prices`(Code.gs `action=prices`)를 보유 종목 평가·평가금액에 자동 반영. 없으면 번들 기준일 값.
- **보안**: 저장소에는 익명 데모 번들(가상 종목)만 내장. 실제 번들은 절대 커밋하지 않는다.
- 서비스 워커 캐시 `stock-note-v15`.

### 5년 번들(.json) 형식 (투자 거울)
`meta / portfolio(app·adjusted·detail·implied) / discrepancies / namu_verified / yearly / dividends(by_year·recent3) / stocks / patterns(concentration·turnover·stop_loss_reentry·high_price_chasing·etf_vs_single) / realized_by_stock`
— `isValidBundle()` 이 위 필수 하위 객체와 `namu_verified` 없음을 모두 검사한다(구 스키마는 받지 않음).
번들 데이터의 출처 표기·투자 조언 아님 고지는 화면 하단에 있다.

## 구글 시트 (Code.gs v1.6.0) 호환
탭: `매매기록`(16열) · `배당공시`(9열) · `고수매칭`(9열, 숨김 유지) · `자산추이`(4열) · `설정`(3열) · `시세`(4열)
- GET JSONP: `ping` · `load` · `prices`/`refresh` · `diag`
- POST: `{ action:'save', data, app:'stocknote', version }`
- `#s=<base64url(/exec URL)>` 연결 링크, `localStorage('stocknote.url')`, `sessionStorage('stocknote.view')` 탭 유지
- 시트 쓰기는 앱에서 기록할 때만 일어난다(연결한 본인 계정).

## 개발 · 배포
```
sh work/stock-note/deploy.sh      # main → gh-pages 배포 (gh api pages)
python3 test/privacy_check.py     # 개인정보 0% 검사 (커밋 전 필수)
python3 test/v4_smoke_check.py    # v4 구조·추이·브리핑·시뮬레이터 점검(Playwright, 익명 데모)
python3 test/v4_sync_check.py     # 시트 동기화 시험(Playwright + Code.gs 목업)
# test/sync_v32_check.py 등 v3.x 시험은 v3.2 화면 기준의 역사 기록입니다.
```
- git `user.name` / `user.email` 은 `wjoehasa-eng` / `wjoehasa-eng@users.noreply.github.com` (noreply).
- 데이터는 `localStorage` (`stocknote.data.v1`, `stocknote.mirror.v1`, `stocknote.url`, `stocknote.theme`, `stocknote.demo`, `stocknote.backup`)에만 저장된다.

## 버전 이력
- v1.0(11-24) 토스 스타일 단일 HTML → v1.1 PWA → v1.2 초기보유 → v2.0 매매 복기 → v2.1~2.3 시세·배당 자동 → v3.1~3.2 규율·동기화(Code.gs v1.6.0)
- **v4.0.0** 고수매칭·자가점검 제거, 투자 거울 통합(성적표·매매·배당 기록·메타인지 거울·시뮬레이터), 원금 vs 자산 추이, 종합 메타인지 브리핑
