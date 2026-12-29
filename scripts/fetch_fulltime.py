#!/usr/bin/env python3
"""
FA Full-Time Scraper & Cache Builder for Old Wilsonians FC (owfc.co.uk)

Reads team/division IDs from teams-config.json and fetches fixtures, results,
and league tables from fulltime.thefa.com into matches-data.js.

Note: fulltime.thefa.com may present a Cloudflare bot challenge to headless
HTTP clients. If live fetching is blocked, you can save the division pages
from a browser into a local directory and run:
    python3 scripts/fetch_fulltime.py --from-dir ./fulltime-html
"""

import argparse
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "teams-config.json"
OUTPUT_PATH = ROOT / "matches-data.js"


class TableParser(HTMLParser):
    """Lightweight HTML table extractor (no external dependencies)."""

    def __init__(self):
        super().__init__()
        self.tables = []
        self._in_table = False
        self._in_row = False
        self._in_cell = False
        self._current_table = []
        self._current_row = []
        self._current_cell = []

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self._in_table = True
            self._current_table = []
        elif tag == "tr" and self._in_table:
            self._in_row = True
            self._current_row = []
        elif tag in ("td", "th") and self._in_row:
            self._in_cell = True
            self._current_cell = []

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._in_cell:
            self._in_cell = False
            text = re.sub(r"\s+", " ", "".join(self._current_cell)).strip()
            self._current_row.append(text)
        elif tag == "tr" and self._in_row:
            self._in_row = False
            if self._current_row:
                self._current_table.append(self._current_row)
        elif tag == "table" and self._in_table:
            self._in_table = False
            if self._current_table:
                self.tables.append(self._current_table)

    def handle_data(self, data):
        if self._in_cell:
            self._current_cell.append(data)


def fetch_html(url: str) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-GB,en;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        html = resp.read().decode("utf-8", "ignore")
    if "Attention Required!" in html or "cf-turnstile" in html:
        raise RuntimeError(
            "Blocked by Cloudflare anti-bot challenge on fulltime.thefa.com. "
            "Save HTML pages in a browser and pass --from-dir <folder>."
        )
    return html


def parse_fixtures_and_results(html: str, team_id: str, team_name: str, division: str):
    parser = TableParser()
    parser.feed(html)
    matches = []
    for table in parser.tables:
        for row in table:
            if len(row) < 4:
                continue
            joined = " ".join(row)
            if "Old Wilsonians" not in joined:
                continue
            # Typical FA Full-Time row: [Type, Date/Time, Home, Score/VS, Away, Competition]
            date_str = next((c for c in row if re.search(r"\d{2}/\d{2}/\d{2,4}", c)), "")
            score_cell = next((c for c in row if re.search(r"^\d+\s*-\s*\d+$", c)), "")
            home_idx = next((i for i, c in enumerate(row) if c and c not in (date_str, score_cell)), -1)
            matches.append({
                "teamId": team_id,
                "teamName": team_name,
                "competition": division,
                "date": date_str,
                "raw": row,
                "score": score_cell,
                "status": "result" if score_cell else "fixture",
                "home": home_idx >= 0 and "Old Wilsonians" in row[home_idx],
            })
    return matches


def parse_cup_matches(html: str, cup_id: str, cup_name: str):
    parser = TableParser()
    parser.feed(html)
    matches = []
    for table in parser.tables:
        for row in table:
            cells = [c for c in row if c]
            if len(cells) < 4:
                continue
            date_str = next((c for c in cells if re.search(r"\d{2}/\d{2}/\d{2,4}", c)), "")
            if not date_str:
                continue
            score_or_vs = next((c for c in cells if re.search(r"^\d+\s*-\s*\d+$|^VS$", c, re.I)), "VS")
            # Remaining team names around score_or_vs
            idx = cells.index(score_or_vs) if score_or_vs in cells else -1
            home_team = cells[idx - 1] if idx > 0 else ""
            away_team = cells[idx + 1] if idx >= 0 and idx + 1 < len(cells) else ""
            matches.append({
                "teamId": cup_id,
                "teamName": cup_name,
                "competition": cells[0] if cells[0] != date_str else cup_name,
                "date": date_str,
                "homeTeam": home_team,
                "awayTeam": away_team,
                "score": "" if score_or_vs.upper() == "VS" else score_or_vs,
                "status": "fixture" if score_or_vs.upper() == "VS" else "result",
                "raw": cells,
            })
    return matches


def write_matches_js(config: dict, matches: list, cup_matches: list, tables: dict, source_note: str):
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "club": config["clubName"],
        "league": config["league"],
        "season": config["season"],
        "sourceNote": source_note,
        "teams": config["teams"],
        "cups": config.get("cups", []),
        "matches": matches,
        "cupMatches": cup_matches,
        "tables": tables,
    }
    js = (
        "// Auto-generated by scripts/fetch_fulltime.py\n"
        f"window.OWFC_MATCHES_DATA = {json.dumps(payload, indent=2)};\n"
    )
    OUTPUT_PATH.write_text(js, encoding="utf-8")
    print(f"Wrote {OUTPUT_PATH} ({len(matches)} matches, {len(config['teams'])} teams)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from-dir", help="Directory containing saved FA Full-Time HTML files")
    args = ap.parse_args()

    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    all_matches = []
    cup_matches = []
    tables = {}
    blocked = False

    for team in config["teams"]:
        div_id = team["divisionSeason"]
        html = None
        if args.from_dir:
            candidate = Path(args.from_dir) / f"{div_id}.html"
            if candidate.exists():
                html = candidate.read_text(encoding="utf-8", errors="ignore")
        else:
            try:
                url = f"https://fulltime.thefa.com/displayTeam.html?divisionseason={div_id}"
                html = fetch_html(url)
            except Exception as exc:
                print(f"[{team['name']}] {exc}", file=sys.stderr)
                blocked = True
                break

        if html:
            all_matches.extend(
                parse_fixtures_and_results(html, team["id"], team["name"], team["division"])
            )

    if args.from_dir:
        for cup in config.get("cups", []):
            comp_id = cup.get("selectedCompetition", cup["id"])
            candidate = Path(args.from_dir) / f"{comp_id}.html"
            if candidate.exists():
                cup_html = candidate.read_text(encoding="utf-8", errors="ignore")
                cup_matches.extend(
                    parse_cup_matches(cup_html, cup["id"], cup["name"])
                )

    note = (
        "Live FA Full-Time scrape"
        if not blocked and (all_matches or cup_matches)
        else "Team & lrcode registry populated; run in browser or with --from-dir when FA Full-Time is accessible."
    )
    write_matches_js(config, all_matches, cup_matches, tables, note)


if __name__ == "__main__":
    main()
