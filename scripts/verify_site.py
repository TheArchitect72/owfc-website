#!/usr/bin/env python3
"""
OWCC Website Automated Verification & Regression Check
Run from repo root: python3 scripts/verify_site.py
"""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
failures = []
warnings = []


def check(cond: bool, msg: str):
    if not cond:
        failures.append(msg)


def warn(cond: bool, msg: str):
    if not cond:
        warnings.append(msg)


def read(rel: str) -> str:
    p = ROOT / rel
    if not p.exists():
        failures.append(f"Missing expected file: {rel}")
        return ""
    return p.read_text(encoding="utf-8", errors="replace")


def main():
    # 1. News page regression: no artData in publishedReports loop
    news_html = read("news.html")
    if news_html:
        m = re.search(
            r"Build Published Match Reports(.*?)Build Published News Articles",
            news_html,
            re.S,
        )
        check(m is not None, "news.html: could not locate Match Reports / News Articles loops")
        if m:
            check(
                "artData" not in m.group(1),
                "news.html: stray artData reference inside publishedReports loop",
            )
        check(
            "safeImageUrl(artData.image_url)" in news_html,
            "news.html: missing safeImageUrl(artData.image_url) in publishedArticles loop",
        )

    # 2. Signup notification: no Bearer token gate, has dedup & Auth Admin check
    signup_js = read("functions/api/notify-member-signup.js")
    if signup_js:
        check(
            "Authentication required." not in signup_js,
            "notify-member-signup.js: must not require JWT (blocks unconfirmed signups)",
        )
        check(
            "__owcc_signup_notifications__" in signup_js,
            "notify-member-signup.js: missing server-side deduplication",
        )
        check(
            "/auth/v1/admin/users/" in signup_js,
            "notify-member-signup.js: missing Supabase Auth Admin user verification",
        )

    # 3. Member deletion cleanup & error reporting
    admin_js = read("functions/api/member-admin.js")
    if admin_js:
        check(
            "parsedOff.records" in admin_js,
            "member-admin.js: delete_profile must handle { records: [...] } in __owcc_member_offers__",
        )
        check(
            "__owcc_squad_availability__" in admin_js,
            "member-admin.js: delete_profile must clean __owcc_squad_availability__",
        )
        check(
            "cleanupErrors" in admin_js,
            "member-admin.js: delete_profile must surface cleanup errors instead of swallowing them",
        )

    # 4. Availability roster lookup, ASSETS.fetch, and legacy captain owner reclaim
    avail_js = read("functions/api/availability.js")
    if avail_js:
        check(
            "env.ASSETS" in avail_js,
            "availability.js: getServerRosterMap should prefer env.ASSETS.fetch",
        )
        check(
            '(?:"([^"]+)"|(\\d+))' in avail_js,
            "availability.js: getServerRosterMap must support quoted string IDs (e.g. owcc_h_roberts)",
        )
        check(
            "isLegacyCaptainOwner" in avail_js,
            "availability.js: missing isLegacyCaptainOwner check for legacy bulk-updated entries",
        )

    # 5. Fantasy server-side squad & budget validation
    for fname in ("functions/api/fantasy-teams.js", "functions/api/winter-teams.js"):
        fjs = read(fname)
        if fjs:
            check("seenIds.has" in fjs, f"{fname}: missing duplicate player ID check")
            check("p.price < 3.0" in fjs, f"{fname}: missing minimum player price check")

    # 6. Local vendor assets & no leaked hardcoded admin passcodes
    check((ROOT / "vendor/supabase.min.js").exists(), "Missing vendor/supabase.min.js")
    for html_file in ROOT.glob("*.html"):
        if html_file.name in ("resend-broadcast-sponsorship-email.html", "supabase-email-reset-password.html"):
            continue
        txt = html_file.read_text(encoding="utf-8", errors="replace")
        check("owccadmin" not in txt.lower(), f"{html_file.name}: hardcoded owccadmin passcode found")

    # 7. Lockdown SQL invariants
    lockdown_sql = read("supabase-security-lockdown.sql")
    if lockdown_sql:
        for sym in ("is_approved", "guard_profile_identity", "guard_fantasy_points"):
            check(sym in lockdown_sql, f"supabase-security-lockdown.sql: missing {sym}()")

    # 8. Group 1-6 regressions (CAS concurrency, follow sponsor link, fantasy cleanup, match date sync)
    check("isConflict" in avail_js, "availability.js: missing optimistic concurrency CAS check")
    ts_js = read("functions/api/team-sheets.js")
    if ts_js:
        check("isConflict" in ts_js, "team-sheets.js: missing optimistic concurrency CAS check")
    matches_html = read("matches.html")
    if matches_html:
        check('rel="follow' in matches_html, "matches.html: sponsor banner missing rel='follow'")
        check("onDateChange" in matches_html, "matches.html: missing onDateChange season sync")
    # All sponsor links must include UTM tracking and rel="follow" (never noreferrer)
    for html_name in ("index.html", "matches.html"):
        htxt = read(html_name)
        for m_link in re.finditer(r'<a\b[^>]*searchsweep\.co\.uk[^>]*>', htxt, re.I):
            tag = m_link.group(0)
            check("utm_source=owcc" in tag, f"{html_name}: sponsor link missing utm_source=owcc")
            check("follow" in tag, f"{html_name}: sponsor link missing rel='follow'")
            check("noreferrer" not in tag, f"{html_name}: sponsor link must not strip Referer with noreferrer")
    fantasy_html = read("fantasy.html")
    if fantasy_html:
        check("GW 18" not in fantasy_html, "fantasy.html: hardcoded GW 18 still present")
        check("Reset transfer" not in fantasy_html, "fantasy.html: manual Reset transfer button still present")

    # Summary
    for w in warnings:
        print(f"WARN: {w}")
    if failures:
        for f in failures:
            print(f"FAIL: {f}")
        print(f"\nVerification FAILED ({len(failures)} error(s)).")
        sys.exit(1)

    print("ALL CHECKS PASSED.")


if __name__ == "__main__":
    main()
