#!/usr/bin/env python3
"""
Download BSP peso–dollar daily reference rates and write OpenPinas JSON.

Source XLSX: https://www.bsp.gov.ph/statistics/external/pesodollar.xlsx
Requires: pip install openpyxl

Usage (from repo root):
  python3 scripts/fetch-php-usd-bsp-daily.py
  python3 scripts/fetch-php-usd-bsp-daily.py --year 2026 --through 2026-12-09
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from datetime import date, timedelta
from pathlib import Path

try:
    import openpyxl
except ImportError:
    print("Missing dependency: pip install openpyxl", file=sys.stderr)
    sys.exit(1)

BSP_XLSX_URL = "https://www.bsp.gov.ph/statistics/external/pesodollar.xlsx"
REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = REPO_ROOT / "data" / "php-usd-daily-2026.json"

MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]


def download_xlsx(dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(BSP_XLSX_URL, timeout=120) as resp:
        dest.write_bytes(resp.read())


def parse_daily_year(ws, year: int) -> list[dict]:
    rows = list(ws.iter_rows(values_only=True))
    start = next(i for i, row in enumerate(rows) if row and row[0] == year)
    header = rows[start + 1]
    col_by_month = {h: j for j, h in enumerate(header) if h in MONTHS}
    out: list[dict] = []
    for row in rows[start + 2 : start + 34]:
        if not row or row[0] is None:
            continue
        try:
            day = int(row[0])
        except (TypeError, ValueError):
            continue
        for mname, col in col_by_month.items():
            val = row[col] if col < len(row) else None
            if val is None or val == "..":
                continue
            try:
                rate = float(val)
            except (TypeError, ValueError):
                continue
            mi = MONTHS.index(mname) + 1
            try:
                d = date(year, mi, day)
            except ValueError:
                continue
            out.append({"date": d.isoformat(), "rate": round(rate, 3)})
    out.sort(key=lambda x: x["date"])
    return out


def weekdays_between(start: date, end: date) -> list[str]:
    out = []
    d = start
    while d <= end:
        if d.weekday() < 5:
            out.append(d.isoformat())
        d += timedelta(days=1)
    return out


def summarize(series: list[dict]) -> dict:
    rates = [p["rate"] for p in series]
    first = series[0]
    last = series[-1]
    low_pt = min(series, key=lambda x: x["rate"])
    high_pt = max(series, key=lambda x: x["rate"])
    ytd_pct = (last["rate"] - first["rate"]) / first["rate"] * 100.0
    have = {p["date"] for p in series}
    missing_weekdays = [
        d for d in weekdays_between(date.fromisoformat(first["date"]), date.fromisoformat(last["date"]))
        if d not in have
    ]
    return {
        "first_trading_day": first,
        "latest": last,
        "year_low": low_pt,
        "year_high": high_pt,
        "ytd_change_percent": round(ytd_pct, 2),
        "observation_count": len(series),
        "missing_weekdays": missing_weekdays,
        "rate_min": min(rates),
        "rate_max": max(rates),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--year", type=int, default=2026)
    parser.add_argument("--through", type=str, default=None, help="Inclusive end date YYYY-MM-DD")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--cache", type=Path, default=Path("/tmp/bsp/pesodollar.xlsx"))
    args = parser.parse_args()

    if not args.cache.is_file():
        print(f"Downloading {BSP_XLSX_URL} …")
        download_xlsx(args.cache)

    wb = openpyxl.load_workbook(args.cache, read_only=True, data_only=True)
    ws = wb["daily"]
    series = parse_daily_year(ws, args.year)

    if args.through:
        series = [p for p in series if p["date"] <= args.through]

    if not series:
        print("No observations in range.", file=sys.stderr)
        sys.exit(1)

    summary = summarize(series)
    payload = {
        "source": {
            "name": "Bangko Sentral ng Pilipinas (BSP)",
            "series": "Peso–US dollar daily reference rate",
            "url": BSP_XLSX_URL,
            "retrieved_at": date.today().isoformat(),
        },
        "year": args.year,
        "range": {
            "start": series[0]["date"],
            "end": series[-1]["date"],
            "requested_through": args.through or series[-1]["date"],
        },
        "notes": [
            "Rates are BSP-published reference values for each trading day; '..' in the source sheet denotes non-trading days.",
            "Jan 1 is typically a holiday; the first 2026 observation is the first BSP posting after New Year.",
            "Weekday rows with no BSP posting are listed in summary.missing_weekdays (often holidays).",
        ],
        "summary": summary,
        "annotations": [
            {
                "date": "2026-02-19",
                "headline": "BSP cuts policy rate 25 bps",
                "detail": "The Monetary Board reduced the target reverse repurchase rate to 4.25% to support domestic demand while inflation projections stayed manageable.",
                "source_label": "BSP — Summary of Monetary Policy Decisions (Feb 2026)",
                "source_url": "https://www.bsp.gov.ph/Price%20Stability/MonetaryPolicyReport/SummaryofMPDecisions-February2026.pdf",
            },
            {
                "date": "2026-02-27",
                "headline": "Strongest peso level in this window",
                "detail": "The reference rate reached its 2026 low so far (fewer pesos per dollar). BSP’s February monetary policy report linked earlier peso gains in part to expectations of further policy easing.",
                "source_label": "BSP — Monetary Policy Report (February 2026)",
                "source_url": "https://www.bsp.gov.ph/Price%20Stability/MonetaryPolicyReport/FullReport-February2026.pdf",
            },
            {
                "date": "2026-03-16",
                "headline": "Middle East tensions pressure the peso",
                "detail": "Business media reported the peso at a then-record weak level as oil prices and regional conflict risk lifted import costs and dollar demand.",
                "source_label": "Philstar — business desk",
                "source_url": "https://www.philstar.com/business/2026/03/16/2514744/peso-slips-record-low-p59871-amid-middle-east-tensions",
            },
            {
                "date": "2026-03-26",
                "headline": "BSP off-cycle review, rates unchanged",
                "detail": "After the Middle East conflict intensified, the Monetary Board held an off-cycle meeting and kept the policy rate at 4.25%, citing the need to anchor inflation expectations.",
                "source_label": "BSP — Quarterly Report on Economic and Financial Developments (1Q 2026)",
                "source_url": "https://www.bsp.gov.ph/Lists/Quarterly%20Report/Attachments/28/LTP_1qtr2026.pdf",
            },
        ],
        "observations": series,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(series)} observations to {args.out}")
    print(
        f"Latest: {summary['latest']['rate']} on {summary['latest']['date']} | "
        f"YTD {summary['ytd_change_percent']:+.2f}%"
    )


if __name__ == "__main__":
    main()