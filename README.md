# 주식노트 (stock-note) v4.1.1

매매·배당을 기록하고, 5년 투자 기록으로 나의 매매 습관을 비춰 보는 설치형 웹앱(PWA).
**공개 저장소에는 실제 계좌 금액·종목·거래내역이 전혀 없다.** 기본 상태는 익명 데모 데이터이고,
내 기록은 이 기기의 `localStorage` 와 본인의 비공개 구글 시트에만 저장된다.

- 라이브: <https://wjoehasa-eng.github.io/stock-note/> (데모 `?demo=1`)
- 소스: `index.html`(단일 파일: HTML+CSS+JS) · `sw.js` · `manifest.webmanifest` · 아이콘 · `krx-codes.json`
- 백엔드(비공개 시트에 붙이는 Apps Script): `apps-script/Code.gs` **v1.6.0**

## v4.1.1 — 동기화·이중집계 방지 패치 (제미나이 교차검토 반영)
- **다중 기기 동기화**: 이미 데이터가 있는 기기(`state.demo === false`)도 시작 시 `syncLoad(false)`로 시트 최신본을 반영하고, 시트 연결 성공 시 `autoRefreshPrices()`를 실행.
- **기준일(`basis_date`) 체크**: 실데이터 번들(`mirrorReal`)에 섞여 있을 수 있는 시트 기록을 `basis_date` 이후 것만 합산(배당은 지급일 기준, 없으면 배당기준일) — 기준일 이전·당일 기록의 이중 집계 방지. 기록 탭에 `기준일(YYYY-MM-DD) 이후 … (기준일 이전 N건 중복 제외)` 안내.
- **실측 보정 모드 합산**: 괴리 종목의 `effectiveRealized()` 값에 `_sheetAdd`(기준일 이후 신규 시트 매도 손익)를 더해 탭 1(성적표)과 탭 3(거울) 수치가 일치.
- **동기화 대기 점**: `setDot('wait')`가 `.dot.wait`(노란 점)을 표시.
- **설정 모달 → 번들 불러오기**: 파일을 불러오면 모달을 닫고 화면 갱신.
- **추이 차트 툴팁**: `원금 대비 차이`의 빈 삼항 연산자를 제거하고 양/음 색상 클래스를 적용.
- **서비스 워커**: v4.0에서 깨졌던 헤더 주석 문법을 고치고 캐시를 `stock-note-v17`로 올림.

## v4.1.0 — 뇌동매매 방지 매매기록·복기 복원 + 삭제 잠금 + 과거 5년 파란 자산선

| 탭 | 내용 |
|---|---|
| **1 성적표(홈)** | `앱 표시 그대로` ↔ `실측 보정(나무·세후)` 토글 · 평가·실현·배당 3단 구조 · 원금 대비 평가 게이지 & 본전 필요 상승률 · **원금 vs 자산 추이**(회색 원금 계단선 + **파란 자산선**: 번들 `trend_series` 과거 5년 주가 기반 주별 추정 + 시트 `자산추이` 실측 스냅샷 이어 붙임 · 기간 칩 · 터치 툴팁) · 연도별 회전액·배당 SVG 차트 · 나무증권 실측 교차검증 |
| **2 매매·배당 기록** | **＋ 새 매매 입력 모달(v3.2 복원)**: 산 이유 10칩 / 판 이유 7칩 · 직접 태그 · 시장 분위기 · 목표 기간 · **확신도 ★1~5** · **4문항 규율 자가점검 → 규율점수(0~100) 자동** · 매도 조건 · 메모 · 과거 동일 패턴 경고 · 매도 시 매수 근거 소환 · 위험 신호 3초 심호흡 브레이크(건너뛰기 가능) · ＋ 배당 입력 · 배당공시 자동조회 · **내 기록 카드**(이유 태그·확신도·규율 배지·매도 복기 배지) · **매도 복기 요약** · **산 이유별 성적표**(수익률·승률) · **판 이유별 성적표**(손실 방어 − 기회비용) · **매매 규율 자가점검 요약**(평균 규율 점수·문항별 체크율·원칙 vs 감정 매매) · 종목별 타임라인 |
| **3 메타인지 거울** | **종합 투자 메타인지 브리핑**(유형 배지 4개 · 4대 게이지: 분산도/추격매수/회전효율/배당방어 · 잘한 판단 vs 아픈 패턴) · 쏠림도 · 4대 패턴 진단 · 종목별 실현손익 TOP/BOTTOM/전체 검색(실측 보정 모드 연동) |
| **4 시뮬레이터** | 추가 매수(물타기) 슬라이더 · 목표가 & 계좌 회복 계산기(추가 매수 실시간 연동, 프리셋) · 배당 현금흐름 전망 |

### v4.1.0에서 바뀐 점
- **복원(v3.2)**: 뇌동매매 방지를 위한 매매기록·복기 기능(산 이유 10·판 이유 7·직접 태그, 확신도, 4문항 규율 자가점검과 규율점수, 매도 복기 요약, 이유별 성적표, 규율 요약, 기록 카드). `고수매칭(현인 지혜)` 탭만 계속 숨김 — 시트의 `고수매칭` 탭·14~16열 데이터는 지우지 않고 그대로 보존·저장한다.
- **삭제 잠금(관리자 모드)**: 평소 목록에는 삭제 버튼이 **0개**. ⚙ 설정 또는 탭 2 상단의 **`🔐 관리자 모드 (삭제 잠금 해제)`**를 켰을 때만 작은 `삭제` 버튼이 나타나고, 눌러도 `confirm()` 2단계를 통과해야 지워진다. 관리자 모드는 새로고침하면 자동으로 OFF.
- **시트 기록 반영**: `/exec action=load` 의 `매매기록`·`배당공시`를 목록에 빠짐없이 표시하고 성적표·타임라인·거울에 합산. 탭 2 상단에 동기화 상태·건수 배지(`🟢 시트 동기화 · 매매 N · 배당 M`). 시트 기록이 있으면 5년 번들(실제·데모)과 관계없이 항상 합산한다.
- **파란 자산선**: 번들 `trend_series`(주별 `{date, principal_won, asset_won}`)로 과거 5년 자산선을 그리고, 시트 `자산추이` 실측 스냅샷이 쌓이면 이어 붙인다. 그래프 하단에 `파란선: N종목 과거 주가 기반 추정 추이 (시트 기록 시 실측 자동 연결)` 안내.
- **보안**: 저장소에는 익명 데모 번들(가상 종목·가상 `trend_series`)만 내장. 실제 번들은 절대 커밋하지 않는다.
- 서비스 워커 캐시 `stock-note-v17`.

### 5년 번들(.json) 형식 (투자 거울)
`meta / portfolio(app·adjusted·detail·implied) / discrepancies / namu_verified / yearly / dividends(by_year·recent3) / stocks / patterns(concentration·turnover·stop_loss_reentry·high_price_chasing·etf_vs_single) / realized_by_stock / trend_series(선택) / trend_meta(선택)`
— `isValidBundle()` 이 위 필수 하위 객체와 `namu_verified` 없음을 모두 검사한다(구 스키마는 받지 않음). `trend_series` 는 없어도 되고, 있으면 파란 자산선으로 그린다.
`trend_series` 항목은 `{date:'YYYY-MM-DD', principal_won, asset_won}` — 마지막 점은 번들 기준일의 평가금액(`portfolio.implied.valuation_won`)·순수원금과 정확히 일치하도록 앵커링한다.
번들 데이터의 출처 표기·투자 조언 아님 고지는 화면 하단에 있다.

## 구글 시트 (Code.gs v1.6.0) 호환
탭: `매매기록`(16열: 확신도·자가점검·규율점수 포함) · `배당공시`(9열) · `고수매칭`(9열, 숨김 유지) · `자산추이`(4열) · `설정`(3열) · `시세`(4열)
- GET JSONP: `ping` · `load` · `prices`/`refresh` · `diag`
- POST: `{ action:'save', data, app:'stocknote', version }`
- `#s=<base64url(/exec URL)>` 연결 링크, `localStorage('stocknote.url')`, `sessionStorage('stocknote.view')` 탭 유지
- 시트 쓰기는 앱에서 기록할 때만 일어난다(연결한 본인 계정).

## 개발 · 배포
```
sh work/stock-note/deploy.sh      # main → gh-pages 배포 (gh api pages)
python3 test/privacy_check.py     # 개인정보 0% 검사 (커밋 전 필수)
python3 test/v4_smoke_check.py    # v4.1.1 구조·복원·삭제 잠금·파란 자산선·브리핑·시뮬레이터 점검(Playwright, 익명 데모; --live 포함)
python3 test/v4_sync_check.py     # 시트 동기화 시험(Playwright + Code.gs 목업, 14~16열·관리자 삭제·v4.1.1 동기화/기준일/실측 보정)
# test/sync_v32_check.py 등 v3.x 시험은 v3.2 화면 기준의 역사 기록입니다.
```
- git `user.name` / `user.email` 은 `wjoehasa-eng` / `wjoehasa-eng@users.noreply.github.com` (noreply).
- 데이터는 `localStorage` (`stocknote.data.v1`, `stocknote.mirror.v1`, `stocknote.url`, `stocknote.theme`, `stocknote.demo`, `stocknote.backup`)에만 저장된다.

## 버전 이력
- v1.0(11-24) 토스 스타일 단일 HTML → v1.1 PWA → v1.2 초기보유 → v2.0 매매 복기 → v2.1~2.3 시세·배당 자동 → v3.1~3.2 규율·동기화(Code.gs v1.6.0)
- v4.0.0 고수매칭·자가점검 제거, 투자 거울 통합(성적표·매매·배당 기록·메타인지 거울·시뮬레이터), 원금 vs 자산 추이, 종합 메타인지 브리핑
- **v4.1.0** 뇌동매매 방지 매매기록·복기 복원(고수매칭만 제외), 삭제 잠금(관리자 모드 + confirm 2단계), 시트 기록 반영·동기화 배지, 과거 5년 파란 자산선(`trend_series`)
- **v4.1.1** 다중 기기 동기화(`syncLoad(false)`) · 기준일(`basis_date`) 이후 시트 기록만 합산(이중집계 방지) · 실측 보정 괴리 종목 신규 매도 손익 합산 · `.dot.wait` · 번들 불러오기 후 모달 닫기 · 툴팁 빈 삼항 정리 · sw 헤더 수정 및 `stock-note-v17`
