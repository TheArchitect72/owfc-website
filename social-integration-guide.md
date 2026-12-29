# Old Wilsonians Football Club (OWFC) — Social Media & Feed Integration Feasibility Guide

This guide establishes exactly what social media feeds (Instagram, Facebook, X/Twitter, YouTube) and ECB Play-Cricket data can be pulled into the OWFC website (`owfc.co.uk`), comparing official free methods, API limitations, and recommended aggregator approaches.

---

## 1. Executive Summary: What Can Actually Be Pulled In?

| Platform | Direct Official API | Official Free Widget | Recommended Practical Method | Cost | Effort |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Instagram** (`@oldwilsonianscc`) | Requires Meta Graph API (Business/Creator Account) | oEmbed (requires Meta App verification) | **Social Aggregator Widget (Curator.io / Juicer) OR Meta Graph Token** | Free tier available / £0-£15/mo | Low / 15 mins setup |
| **Facebook** (OWFC Club Page) | Meta Graph API (requires app review & page token) | **Official Facebook Page Plugin (Iframe)** | **Official Page Plugin or Aggregator** | **100% Free** | 5 mins |
| **X / Twitter** (`@OldWilsoniansCC`) | Restricted (v2 Basic API costs $100/mo) | **Official Twitter Timeline Widget (`widgets.js`)** | **Official Free Embedded Timeline Widget** | **100% Free** | 5 mins |
| **YouTube** (OWFC Channel) | YouTube Data API v3 (10,000 free quota units/day) | **YouTube Iframe Embed / Playlist Embed** | **Direct Iframe Player + Optional API for Live auto-switch** | **100% Free** | 10 mins |
| **Play-Cricket** (`results/6670276`) | Official ECB Play-Cricket API v2 (free for club webmaster) | Standard Play-Cricket iframe widget | **Play-Cricket API JSON feed OR ECB Widget** | **100% Free** | Low-Medium |

---

## 2. Platform-by-Platform Deep Dive

### A. Instagram (@oldwilsonianscc)
* **The Challenge:** In December 2024, Meta completely deprecated the old *Instagram Basic Display API*. Today, programmatic access requires an Instagram Professional/Creator account connected to a Facebook Page via the **Instagram Graph API**. Tokens must be refreshed every 60 days unless managed by a backend server.
* **Option 1: Social Aggregator (Recommended - Gold Standard for Grassroots Clubs)**
  * Tools like **Curator.io**, **Juicer.io**, **Elfsight**, or **Taggbox**.
  * **How it works:** You log in once with the OWFC Instagram account. The service caches photos/reels, respects rate limits, handles token auto-renewals, and gives you a single `<script>` snippet or clean JSON feed.
  * **Curator.io Free Plan:** 3 feeds, updates every 24 hours (or £10/mo for every 15-minute live updates during matchdays).
* **Option 2: Meta Official oEmbed**
  * Allows displaying specific posts/reels. Requires registering a Meta Developer App, which is free but needs OWFC administrator access.
* **Option 3: Direct Link / Grid Fallback**
  * A branded visual gallery of OWFC Instagram highlights linking directly to `@oldwilsonianscc`.

---

### B. Facebook (Old Wilsonians Football Club)
* **The Reality:** Facebook personal profiles cannot be fed, but the **OWFC Public Facebook Page** can easily be pulled in.
* **Option 1: Official Facebook Page Plugin (Recommended - 100% Free)**
  * Meta provides the official free JavaScript SDK & iframe:
    ```html
    <div class="fb-page" 
      data-href="https://www.facebook.com/OldWilsoniansCC" 
      data-tabs="timeline,events" 
      data-width="400" 
      data-height="600" 
      data-small-header="false" 
      data-adapt-container-width="true" 
      data-hide-cover="false">
    </div>
    <script async defer crossorigin="anonymous" src="https://connect.facebook.net/en_GB/sdk.js#xfbml=1&version=v19.0"></script>
    ```
  * Displays recent posts, photos, match notifications, and upcoming social events directly without any monthly subscriptions.
* **Option 2: Unified Social Feed (via Curator.io / Juicer)**
  * Blends Facebook posts into the same unified masonry grid as Instagram and Twitter.

---

### C. X / Twitter (@OldWilsoniansCC)
* **The Reality:** In 2023, X restricted API access to $100/month minimum for backend scrapers/bots. However, **website embedded timelines remain 100% free and officially supported**.
* **Recommended Method: Embedded Timeline Widget**
  ```html
  <a class="twitter-timeline" 
     data-height="600" 
     data-theme="light" 
     href="https://twitter.com/OldWilsoniansCC?ref_src=twsrc%5Etfw">
     Tweets by OldWilsoniansCC
  </a>
  <script async src="https://platform.twitter.com/widgets.js" charset="utf-8"></script>
  ```
  * Ideal for rapid Saturday matchday alerts (toss results, tea scores, weather updates, rain delays).

---

### D. YouTube (Match Day Live Streaming & Historic Archive)
* **Live Streaming:**
  * Clubs use systems like **FrogBox** (NV Play / ECB integrated) or a club camcorder with OBS Studio linked to YouTube Live.
  * When streaming live, the YouTube stream ID can be embedded in the hero player:
    ```html
    <iframe src="https://www.youtube.com/embed/LIVE_STREAM_ID?autoplay=1" allowfullscreen></iframe>
    ```
* **Historic Archive & Highlights:**
  * During the week and winter off-season, the same video container dynamically switches to a playlist of memorable OWFC matches, cup finals, award videos, and colts coaching tips.

---

### E. ECB Play-Cricket Integration (Active Credentials Configured)
* **Official Credentials & Status:**
  * **Status:** ✅ **Active & Connected**
  * **ECB API Token:** `<PLAY_CRICKET_API_TOKEN>` (stored in Cloudflare Pages environment secrets)
  * **Site ID:** `4870` (Old Wilsonians FC)
  * **Kent Cricket League Division 2 (1st XI) ID:** `134891`
  * **Kent Cricket League Division 6 Spitfire (2nd XI) ID:** `134912`
  * **Kent Cricket League Division 12 Underwood (3rd XI) ID:** `135037`
  * **Kent Cricket League Division 14 Underwood (4th XI) ID:** `135044`
* **Verified Working Endpoints:**
  * **League Table:**
    `https://play-cricket.com/api/v2/league_table.json?division_id=134891&api_token=<PLAY_CRICKET_API_TOKEN>`
  * **Match Detail & Scorecard:**
    `https://play-cricket.com/api/v2/match_detail.json?match_id=7301926&api_token=<PLAY_CRICKET_API_TOKEN>`
  * **Upcoming Season Fixtures:**
    `https://play-cricket.com/api/v2/matches.json?site_id=4870&season=2026&api_token=<PLAY_CRICKET_API_TOKEN>`
* **Features Implemented:**
  * Live scorecard updates on matchday and verified match results (Match #6182132 vs OD CUACO).
  * 1st to 5th XI Kent League tables automatically synced.
  * Direct browser CORS compatibility (`Access-Control-Allow-Origin: *`) + Cloudflare serverless edge proxy (`/functions/api/play-cricket.js`).

---

## 3. Recommended Club Architecture

```
                    +------------------------------------+
                    |       OWFC Modern Web App          |
                    |           (owfc.co.uk)             |
                    +-----------------+------------------+
                                      |
       +------------------------------+-------------------------------+
       |                              |                               |
       v                              v                               v
[ Social Feeds ]             [ ECB Play-Cricket ]            [ YouTube Media Hub ]
- Curator.io / Juicer        - Play-Cricket API v2           - Live Match Stream (FrogBox)
  (Instagram + FB + X)       - Live Scorecard 6670276        - Classic Games Archive
- Fallback Official Embeds   - League Tables & Top Scorers   - Season Highlights Playlist
```
