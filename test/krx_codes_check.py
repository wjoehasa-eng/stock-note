"""종목코드 표(krx-codes.json) 검증 — 커밋·배포 전에 한 번 돌립니다.

    python3 test/krx_codes_check.py

확인하는 것
  · JSON 구조: { at, src, KS:[[코드, 이름], ...], KQ:[[코드, 이름], ...] }
  · 코드는 모두 6자리 숫자, 이름은 비어 있지 않음, 이름 중복 없음
  · 코스피·코스닥 대표 종목이 실제 코드로 들어 있음
  · 크기: 앱스 스크립트 캐시(한 키 100KB)에 나눠 담을 수 있는 수준(200KB 이하)
  · 개인정보 없음(종목명·코드·시장만)
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "krx-codes.json")
MAX_BYTES = 200 * 1024

# 누구나 아는 대표 종목 — 이름→코드가 어긋나면 표를 다시 만들어야 합니다.
SAMPLES = {
    "삼성전자": ("005930", "KS"),
    "SK하이닉스": ("000660", "KS"),
    "현대차": ("005380", "KS"),
    "알테오젠": ("196170", "KQ"),
}
# 앞자리에 0이 들어간 코드 — 시트가 숫자로 읽어 잃는 대표 사례
ZERO_CODES = ["003570", "005930", "092460"]


def main():
    problems = []
    if not os.path.exists(PATH):
        print("krx-codes.json 이 없습니다.  python3 tools/gen_krx_codes.py  로 만드세요.")
        return 1
    raw = open(PATH, encoding="utf-8").read()
    size = len(raw.encode("utf-8"))
    if size > MAX_BYTES:
        problems.append(f"파일이 너무 큽니다: {size / 1024:.1f}KB (한도 {MAX_BYTES // 1024}KB)")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        print("JSON 파싱 실패:", e)
        return 1

    if not data.get("at"):
        problems.append("at(만든 날짜)이 없습니다")

    seen_names, counts = {}, {}
    for market in ("KS", "KQ"):
        rows = data.get(market)
        if not isinstance(rows, list) or not rows:
            problems.append(f"{market} 목록이 비었습니다")
            continue
        counts[market] = len(rows)
        for row in rows:
            if not isinstance(row, list) or len(row) != 2:
                problems.append(f"{market} 행 모양이 다릅니다: {row!r}")
                continue
            code, name = row
            if not isinstance(code, str) or not re.fullmatch(r"\d{6}", code):
                problems.append(f"{market} 코드가 6자리 숫자가 아닙니다: {row!r}")
            if not isinstance(name, str) or not name.strip():
                problems.append(f"{market} 이름이 비었습니다: {row!r}")
                continue
            key = name.replace(" ", "")
            if key in seen_names:
                problems.append(f"이름 중복: {name} ({seen_names[key]} / {market})")
            seen_names[key] = (code, market)

    for name, (code, market) in SAMPLES.items():
        got = seen_names.get(name)
        if not got:
            problems.append(f"대표 종목이 없습니다: {name}")
        elif got != (code, market):
            problems.append(f"{name} 코드/시장이 다릅니다: {got} (기대 {code}/{market})")

    codes = {c for c, _ in seen_names.values()}
    for code in ZERO_CODES:
        if code not in codes:
            problems.append(f"앞자리 0 코드가 없습니다: {code}")

    total = sum(counts.values())
    if problems:
        print(f"krx_codes_check: 문제 {len(problems)}건")
        for p in problems[:20]:
            print("  -", p)
        return 1
    print(
        "krx_codes_check: 통과 · %d종목(코스피 %d·코스닥 %d) · %.1fKB · 기준일 %s"
        % (total, counts.get("KS", 0), counts.get("KQ", 0), size / 1024, data.get("at"))
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
