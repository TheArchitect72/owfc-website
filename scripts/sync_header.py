#!/usr/bin/env python3
"""Sync one consistent OWFC header & mobile navigation across all 17 HTML pages."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

UNIFIED_HEADER = """<header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#D6D6D0] shadow-sm">
    <div class="max-w-7xl mx-auto px-4 sm:px-8 py-2 lg:py-3.5 flex items-center justify-between gap-4">
      <a href="/index.html" title="Old Wilsonians FC Home" class="flex items-center gap-2.5 lg:gap-3.5 group shrink-0">
        <img src="/logo.png" alt="Old Wilsonians Football Club Crest" class="h-9 lg:h-12 w-auto object-contain group-hover:scale-105 transition drop-shadow-sm">
        <div>
          <div class="font-heritage font-bold text-base lg:text-xl text-[#111214] tracking-tight leading-tight whitespace-nowrap group-hover:text-[#3A3D44] transition">
            Old Wilsonians FC
          </div>
          <div class="hidden lg:block text-xs text-zinc-500 font-medium">Hayes Hill, Bromley • Est. 1888</div>
        </div>
      </a>

      <nav class="hidden lg:flex items-center gap-1 text-sm font-semibold text-[#111214]">
        <a href="/index.html" class="px-3 py-2 rounded-xl text-[#111214] transition whitespace-nowrap hover:bg-[#EFEFEC]">Home</a>
        <a href="/fixtures.html" class="px-3 py-2 rounded-xl text-[#111214] transition whitespace-nowrap hover:bg-[#EFEFEC]">Fixtures &amp; Tables</a>
        <a href="/stats.html" class="px-3 py-2 rounded-xl text-[#111214] transition whitespace-nowrap hover:bg-[#EFEFEC]">Historic Stats</a>
        <a href="/news.html" class="px-3 py-2 rounded-xl text-[#111214] transition whitespace-nowrap hover:bg-[#EFEFEC]">News</a>

        <div class="relative group">
          <button type="button" class="px-3 py-2 rounded-xl text-[#111214] transition inline-flex items-center gap-1 whitespace-nowrap cursor-pointer hover:bg-[#EFEFEC]">
            <span>About</span>
            <svg class="w-3.5 h-3.5 text-zinc-500 group-hover:rotate-180 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </button>
          <div class="dropdown-menu hidden group-hover:block absolute top-full left-0 w-52 pt-2 z-50">
            <div class="bg-white rounded-2xl shadow-xl border border-[#111214]/15 p-2 space-y-1">
              <a href="/about.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">About OWFC</a>
              <a href="/fees.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Membership &amp; Match Fees</a>
              <a href="/faq.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">FAQ</a>
              <a href="/venue-hire.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Clubhouse &amp; Venue Hire</a>
              <a href="/sponsorship.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Sponsorship</a>
            </div>
          </div>
        </div>

        <div class="relative group">
          <button type="button" class="px-3 py-2 rounded-xl text-[#111214] transition inline-flex items-center gap-1 whitespace-nowrap cursor-pointer hover:bg-[#EFEFEC]">
            <span>Members area</span>
            <svg class="w-3.5 h-3.5 text-zinc-500 group-hover:rotate-180 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </button>
          <div class="dropdown-menu hidden group-hover:block absolute top-full right-0 w-64 pt-2 z-50">
            <div class="bg-white rounded-2xl shadow-xl border border-[#111214]/15 p-2.5 space-y-1">
              <div class="px-1.5 pt-0.5 pb-1.5">
                <div class="text-[11px] text-zinc-500 font-medium mb-2">Playing &amp; non-playing members welcome</div>
                <div class="grid grid-cols-2 gap-1.5">
                  <a href="/availability.html?tab=signin" class="px-3 py-2 rounded-xl bg-[#111214] hover:bg-[#3A3D44] text-white border-2 border-[#F5C518] text-xs font-bold text-center transition">Log in</a>
                  <a href="/availability.html?tab=signup" class="px-3 py-2 rounded-xl bg-[#111214] hover:bg-[#3A3D44] text-white border-2 border-[#F5C518] text-xs font-bold text-center transition">Sign up</a>
                </div>
              </div>
              <div class="border-t border-[#D6D6D0] my-1"></div>
              <a href="/availability.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Availability calendar</a>
              <a href="/team-sheets.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Team sheets</a>
              <a href="/submit-match-report.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Submit match report</a>
              <a href="/submit-news.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Post club article</a>
              <a href="/admin.html" class="flex items-center px-3 py-2 rounded-xl hover:bg-[#EFEFEC] text-xs font-semibold text-[#111214] hover:text-[#9A6E00] transition">Admin hub</a>
            </div>
          </div>
        </div>

        <a href="/join.html" class="ml-1 px-4 py-2 rounded-xl bg-[#F5C518] text-[#111214] hover:bg-[#FDE047] transition whitespace-nowrap">Join OWFC</a>
      </nav>

      <button type="button" aria-label="Open menu" onclick="document.getElementById('owfc-mobile-menu').classList.toggle('hidden')" class="lg:hidden p-2 rounded-xl border border-[#D6D6D0] text-[#111214] hover:bg-[#EFEFEC] cursor-pointer">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
    </div>

    <div id="owfc-mobile-menu" class="hidden lg:hidden border-t border-[#D6D6D0] bg-white px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto shadow-xl">
      <div class="grid grid-cols-2 gap-2 pb-2 border-b border-[#D6D6D0]">
        <a href="/availability.html?tab=signin" class="px-3 py-2 rounded-xl bg-[#111214] text-white border-2 border-[#F5C518] text-xs font-bold text-center">Log in</a>
        <a href="/availability.html?tab=signup" class="px-3 py-2 rounded-xl bg-[#111214] text-white border-2 border-[#F5C518] text-xs font-bold text-center">Sign up</a>
      </div>
      <a href="/index.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">Home</a>
      <a href="/fixtures.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">Fixtures &amp; Tables</a>
      <a href="/stats.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">Historic Stats</a>
      <a href="/news.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">News</a>
      <a href="/availability.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">Player Availability</a>
      <a href="/team-sheets.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">Weekend Team Sheets</a>
      <a href="/about.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">About OWFC</a>
      <a href="/fees.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">Fees</a>
      <a href="/venue-hire.html" class="block px-3 py-2 rounded-xl text-sm font-semibold text-[#111214] hover:bg-[#EFEFEC]">Venue Hire</a>
      <a href="/join.html" class="block px-3 py-2 rounded-xl text-sm font-bold bg-[#F5C518] text-[#111214] text-center">Join OWFC</a>
    </div>
  </header>"""

UNIFIED_FOOTER = """<footer class="bg-[#373A40] text-zinc-200 border-t-[3px] border-[#F5C518] py-12 px-4 sm:px-8 text-xs mt-auto">
    <div class="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
      <div class="flex items-center gap-3.5">
        <img src="/logo.png" alt="Old Wilsonians Football Club Crest" class="h-11 w-auto object-contain shrink-0 drop-shadow-sm">
        <div>
          <div class="font-bold text-white text-sm">Old Wilsonians Football Club</div>
          <div class="text-zinc-300">Hayes Hill, Hayes, Bromley, Kent BR2 7HN • Founded 1888</div>
          <div class="text-[11px] text-zinc-400 mt-1">Southern Amateur League • Amateur Football Alliance • Hayes, Bromley &amp; Beckenham</div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-6 font-medium">
        <a href="/" class="text-white hover:text-[#F5C518] hover:underline transition">Home</a>
        <a href="/news.html" class="text-white hover:text-[#F5C518] hover:underline transition">Newsroom</a>
        <a href="/fixtures.html" class="text-white hover:text-[#F5C518] hover:underline transition">Fixtures &amp; Tables</a>
        <a href="/stats.html" class="text-white hover:text-[#F5C518] hover:underline transition">Historic Stats</a>
        <a href="/venue-hire.html" class="text-white hover:text-[#F5C518] hover:underline transition">Clubhouse Hire</a>
        <a href="/faq.html" class="text-white hover:text-[#F5C518] hover:underline transition">FAQ</a>
        <a href="/social.html" class="text-white hover:text-[#F5C518] hover:underline transition">Social</a>
        <a href="/availability.html" class="text-white hover:text-[#F5C518] hover:underline transition">Availability</a>
        <a href="/team-sheets.html" class="text-white hover:text-[#F5C518] hover:underline transition">Team Sheets</a>
        <a href="/about.html" class="text-white hover:text-[#F5C518] hover:underline transition">About OWFC</a>
        <a href="/privacy.html" class="text-white hover:text-[#F5C518] hover:underline transition">Privacy</a>
        <a href="/legside-websites.html" class="text-white hover:text-[#F5C518] hover:underline transition">LegSide Websites</a>
        <a href="/legside-websites.html#copyright" class="text-white hover:text-[#F5C518] hover:underline transition">Copyright</a>
        <a href="https://www.southernamateurleague.co.uk/old-wilsonians.html" target="_blank" rel="noopener" class="text-[#F5C518] hover:underline transition">SAL ↗</a>
      </div>

      <div class="text-zinc-400">
        &copy; 2026 Old Wilsonians Football Club.
      </div>
    </div>
  </footer>"""


def main():
    updated = 0
    tag = '<meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />'
    for p in sorted(ROOT.glob("*.html")):
        txt = p.read_text(encoding="utf-8", errors="ignore")
        if "<header" not in txt:
            continue
        new_txt = re.sub(r"<header\b[^>]*>.*?</header>", UNIFIED_HEADER, txt, count=1, flags=re.S)
        if "<footer" in new_txt:
            new_txt = re.sub(r"<footer\b[^>]*>.*?</footer>", UNIFIED_FOOTER, new_txt, count=1, flags=re.S)
        if 'name="robots"' not in new_txt and "<head>" in new_txt:
            new_txt = new_txt.replace("<head>", "<head>\n  " + tag, 1)
        if new_txt != txt:
            p.write_text(new_txt, encoding="utf-8")
            updated += 1
            print("Synced header & footer:", p.name)
    print(f"Total updated: {updated}")


if __name__ == "__main__":
    main()
