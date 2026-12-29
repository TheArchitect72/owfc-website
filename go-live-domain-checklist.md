# OWFC Go-Live URL, Domain, SEO & GEO Checklist

A single master checklist of every URL, API endpoint, third-party setting, SEO asset, and GEO configuration item to update once the final production domain (`<FINAL_DOMAIN>`, e.g. `https://www.owfc.co.uk`) is confirmed and connected.

> **Note:** The final production domain is not yet finalised. Keep this checklist up to date and complete Section 6 before submitting the site to search engines.

---

## 📋 Master Migration Matrix

| System / Area | Setting Name | Current / Dev Value | Production Target (`<FINAL_DOMAIN>`) | Location to Update |
| :--- | :--- | :--- | :--- | :--- |
| **Supabase Auth** | Site URL | `localhost` or `*.pages.dev` | `<FINAL_DOMAIN>` | Supabase Dashboard > Auth > URL Config |
| **Supabase Auth** | Redirect URLs | `*.pages.dev/**` | `<FINAL_DOMAIN>/**`<br>`https://owfc.co.uk/**` (if applicable)<br>`<FINAL_DOMAIN>/availability`<br>`<FINAL_DOMAIN>/fantasy` | Supabase Dashboard > Auth > URL Config |
| **Supabase Email** | Custom SMTP Sender | `noreply@mail.app.supabase.io` | `noreply@<FINAL_DOMAIN>` | Supabase Dashboard > Auth > Email Settings |
| **Cloudflare Pages** | Custom Domains | `<project>.pages.dev` | Final custom domain (Primary) + apex 301 redirect | Cloudflare Pages > Custom Domains |
| **DNS Registrar** | CNAME Record | None | `www` -> `owcc-website.pages.dev` | Domain DNS Control Panel |
| **DNS Registrar** | Apex 301 Redirect | None | Redirect apex -> canonical `<FINAL_DOMAIN>/$1` | Cloudflare Page / Redirect Rules |
| **Cloudflare Pages** | SSL / TLS Mode | Flexible / Default | **Full (Strict)** + Always Use HTTPS | Cloudflare Dashboard > SSL/TLS |
| **Google Analytics** | GA4 Measurement ID | Installed in dev | `G-7TV3K422XG` (Active) | `<head>` across public pages |
| **Search Console** | Property Verification | Not verified | Domain Property (DNS TXT) + URL Prefix (`<FINAL_DOMAIN>`) | [search.google.com/search-console](https://search.google.com/search-console) |
| **Search Console** | Sitemap Submission | Dev sitemap (`owfc.co.uk`) | `<FINAL_DOMAIN>/sitemap.xml` | Google Search Console > Sitemaps |
| **Privacy & Legal** | Cookie Consent Banner | Disabled in dev | Enabled with "Accept", "Reject", "Customize" + Consent Mode v2 | `cookies.js` / all page footers |
| **ECB Play-Cricket** | Club Profile URL | Old club site or blank | `<FINAL_DOMAIN>` | [Play-Cricket Club Admin](https://oldwilsonians.play-cricket.com/admin) |
| **ECB Play-Cricket** | NV Play / FrogBox Link | Old channel / blank | `<FINAL_DOMAIN>/streaming` | FrogBox Channel / Stream Overlay |
| **Edge Functions** | Play-Cricket User-Agent | `+https://owfc.co.uk` | `+<FINAL_DOMAIN>` | `functions/api/play-cricket.js` |
| **Search Engines** | `sitemap.xml` | Lists 8 pages with `.html` (`owfc.co.uk`) | `<FINAL_DOMAIN>/...` (Extensionless Pretty URLs for all 17+ public pages) | `owcc-website/sitemap.xml` |
| **Search Engines** | `robots.txt` | `Sitemap: https://owfc.co.uk/sitemap.xml` | `Sitemap: <FINAL_DOMAIN>/sitemap.xml` | `owcc-website/robots.txt` |
| **Search Engines** | Canonical, OG & Twitter Tags | Only on `index.html` | `<link rel="canonical">`, `og:*`, `twitter:*`, `geo.*` across all public pages | All public HTML `<head>` tags |
| **Search Engines** | Schema.org JSON-LD | `SportsClub`/`FAQPage` on `index.html`, `EventVenue` on `venue-hire.html` | `<FINAL_DOMAIN>` URLs, self-hosted logo, updated Division, `FAQPage` on `faq.html`, `BreadcrumbList` | `index.html`, `venue-hire.html`, `faq.html`, `about.html` |
| **GEO / AI Search** | `/llms.txt` | Missing | Authoritative markdown club summary (`BR2 7HN` & `BR4 9AE`, teams, joining, hire, links) | `owcc-website/llms.txt` |
| **Private Portals** | Password-Gated Pages | `noindex, nofollow, noarchive` active | Keep `<meta name="robots">` + `_headers` `X-Robots-Tag`; exclude from `sitemap.xml` | `availability.html`, `team-sheets.html`, `submit-match-report.html`, `submit-news.html`, `_headers` |
| **Staging Protection** | Staging Indexing & Banner | `staging.owcc-website.pages.dev` sends Cloudflare `X-Robots-Tag: noindex`; banner shows on prod | Redirect/noindex `owcc-website.pages.dev` after `<FINAL_DOMAIN>` cutover; scope banner to `staging.` / `localhost` | Cloudflare Redirect/Transform Rule + `architect-dialog.js` |
| **OWA Site Links** | Cricket Portal Links | Point to `https://staging.owcc-website.pages.dev/...` | Point to `<FINAL_DOMAIN>/...` | `owcc-website/owa/index.html` |
| **Social Images & Icons** | Favicons & `og:image` | Club crest favicons (`favicon.ico`, `favicon.png`, `apple-touch-icon.png`) live on all 21 OWFC pages; `og:image` points to external `oldwilsonians.com` | Switch `og:image`, `twitter:image` & JSON-LD `logo` to self-hosted `<FINAL_DOMAIN>` image | `index.html` + subpages (`og:*`, Schema.org) |
| **Google Maps** | Business Profile URL | Old link / blank | `<FINAL_DOMAIN>` | Google Business Manager |
| **Social Media** | Bio Links | Old links / blank | `<FINAL_DOMAIN>` | Instagram, Facebook, X, YouTube |

---

## 1. Supabase Authentication (Crucial for Logins & Password Resets)

When players request a **Password Reset** or **Magic Link**, Supabase validates the destination URL against its security whitelist.

### Steps to perform in Supabase:
1. Log in to [supabase.com/dashboard](https://supabase.com/dashboard).
2. Go to **Authentication** -> **URL Configuration**.
3. Under **Site URL**, enter:
   ```
   https://www.owfc.co.uk
   ```
4. Under **Redirect URLs**, add the following whitelisted entries:
   ```
   https://www.owfc.co.uk/**
   https://www.owfc.co.uk/availability.html
   https://www.owfc.co.uk/fantasy.html
   https://owfc.co.uk/**
   http://localhost:8788/**
   ```
5. Click **Save**.
6. *(Optional but highly recommended)*: Under **Authentication** -> **Email Settings**, enable **Custom SMTP** with [Resend.com](https://resend.com) or Google Workspace so emails come from `noreply@owfc.co.uk` rather than the default Supabase rate-limited sender.

---

## 2. Google Analytics 4 (GA4) & Cookie Consent Setup

Google Analytics tag **`G-7TV3K422XG`** is already embedded into the `<head>` of all 10 site pages.

### Steps for Production Go-Live:
1. Under [analytics.google.com](https://analytics.google.com), verify your Web Stream URL is set to `https://www.owfc.co.uk`.
2. Under UK GDPR and PECR, activate the Cookie Consent banner in production so that Google Consent Mode v2 drops tracking cookies only after the visitor clicks **"Accept All"**.
3. If they click **"Reject Non-Essential"**, analytics stays blocked, maintaining 100% legal compliance.

---

## 3. Google Search Console (GSC) Setup & Verification

Google Search Console manages how Google indexes the club site, monitors keywords, and alerts you to any crawl issues.

### Can you set this up before the site is live on the domain?
* **Domain Ownership Verification (YES, can be done anytime):**
  If you have access to your domain's DNS control panel (e.g. Cloudflare or your domain registrar), you can add the **Domain Property (`owfc.co.uk`)** right now via a DNS TXT record without waiting for the website migration.
* **Sitemap Submission & Crawling (MUST wait until site is live on domain):**
  Google cannot crawl `https://www.owfc.co.uk/sitemap.xml` or index pages until the domain actually resolves to the live website.

### Recommended Step-by-Step Setup:

#### Option A: Domain Property (DNS Record — Recommended)
1. Go to [search.google.com/search-console](https://search.google.com/search-console) using the same Google account as GA4.
2. Select **Add property** -> choose **Domain** (left box) -> enter:
   ```
   owfc.co.uk
   ```
3. Google will provide a TXT record (e.g., `google-site-verification=abc123xyz...`).
4. In your DNS manager (e.g. Cloudflare DNS):
   - Type: `TXT`
   - Name: `@` (or `owfc.co.uk`)
   - Content: *Paste the verification string*
5. Click **Verify** in Search Console.

#### Option B: URL Prefix (Instant Auto-Verification via GA4)
Once the domain `www.owfc.co.uk` is live:
1. Select **URL prefix** (right box) -> enter `https://www.owfc.co.uk`.
2. Because **`G-7TV3K422XG`** is already embedded in the HTML under the same Google account, Google will **instantly and automatically verify ownership** with zero DNS edits!

#### Post-Launch Task (Day 1 of Go-Live):
1. In Search Console, click **Sitemaps** in the left sidebar.
2. Under "Add a new sitemap", enter:
   ```
   sitemap.xml
   ```
3. Click **Submit**. Google will read all 10 pages and begin indexing.
4. Use the top URL inspection search bar to inspect `https://www.owfc.co.uk` and click **"Request Indexing"** for the homepage.

---

## 4. Cloudflare Pages & DNS Records

### Steps to perform in Cloudflare:
1. Go to **Workers & Pages** -> select `owcc-website`.
2. Click **Custom domains** tab -> click **Set up a custom domain**.
3. Add `www.owfc.co.uk` and verify the CNAME points to your Cloudflare project.
4. Add `owfc.co.uk` (apex).
5. Ensure **SSL/TLS** is set to **Full (Strict)** and **Always Use HTTPS** is enabled.
6. Set a 301 Redirect Rule to forward any naked domain visits (`https://owfc.co.uk/*`) to `https://www.owfc.co.uk/$1`.

---

## 5. Play-Cricket & Live Streaming

1. **Play-Cricket Admin**:
   - Log into [oldwilsonians.play-cricket.com/admin](https://oldwilsonians.play-cricket.com/admin).
   - Under **Club Details**, update the official website address to `https://www.owfc.co.uk`.
2. **FrogBox / NV Play Broadcasts**:
   - In FrogBox stream descriptions and automated score overlay links, point viewers to `https://www.owfc.co.uk/streaming.html`.
3. **Cloudflare Serverless Function**:
   - In `functions/api/play-cricket.js`, update the User-Agent header to `+https://www.owfc.co.uk`.

---

## 6. Pre-Go-Live SEO, GEO & Final Domain Updates

> Complete every item below once the final production domain (`<FINAL_DOMAIN>`) is confirmed.

- [ ] **Finalise canonical domain & redirect**: Confirm `<FINAL_DOMAIN>` (and apex/www `301` redirect rule) so search engines and AI crawlers index one authoritative hostname.
- [ ] **Rebuild `sitemap.xml` (`owcc-website/sitemap.xml`)**:
  - Replace hardcoded `https://owfc.co.uk/*.html` URLs with `<FINAL_DOMAIN>` using extensionless Cloudflare Pretty URLs (avoiding `.html` `308` redirects).
  - Include all public pages: `/`, `/matches`, `/stats`, `/streaming`, `/venue-hire`, `/join`, `/news`, `/about`, `/sponsorship`, `/men-of-the-hill`, `/game`, `/fantasy`, `/fantasy-winter`, `/fantasy-junior`, `/fixtures`, `/faq`, `/social`, `/owa/`.
  - Keep password-protected portals (`/availability`, `/team-sheets`, `/submit-match-report`, `/submit-news`) and internal email templates excluded.
- [ ] **Update `robots.txt` (`owcc-website/robots.txt`)**: Set `Sitemap: <FINAL_DOMAIN>/sitemap.xml` (do **not** `Disallow:` password-gated pages so crawlers can read their `noindex` tags and `X-Robots-Tag` headers).
- [ ] **Create `/llms.txt` (`owcc-website/llms.txt`) for GEO / AI search engines**: Provide a structured Markdown summary of OWFC (founded 1886, Hayes Hill `BR2 7HN` & Hawes Down `BR4 9AE`, 5 Saturday senior teams, Sunday & Colts sides, joining process, clubhouse hire up to 120 guests, and `<FINAL_DOMAIN>` links).
- [ ] **Add `<link rel="canonical">`, Open Graph (`og:*`), Twitter/X (`twitter:*`), and UK `geo.*` meta tags across public subpages**:
  - Currently only `index.html` has full canonical/OG/Twitter/geo tags; replicate `<FINAL_DOMAIN>` canonicals, social tags, and local Bromley/Kent geo tags across all public subpages (`matches.html`, `stats.html`, `streaming.html`, `venue-hire.html`, `join.html`, `news.html`, `about.html`, `sponsorship.html`, `men-of-the-hill.html`, `game.html`, `fantasy.html`, `fantasy-winter.html`, `fantasy-junior.html`, `fixtures.html`, `faq.html`, `social.html`, `owa/index.html`).
- [x] **Install club crest favicons across all OWFC pages**: Generated `favicon.ico`, `favicon-32x32.png`, `favicon.png`, and `apple-touch-icon.png` from `logo.png` and added `<link rel="icon">` / `apple-touch-icon` tags to all 21 OWFC HTML pages (`owa/index.html` uses `owa/logo.png`).
- [ ] **Update & expand Schema.org JSON-LD**:
  - In `index.html`: update `"url"`, `"@id"`, and `FAQPage` division details (`Division 1` vs `Division 2`), and switch `og:image`, `twitter:image`, and JSON-LD `logo` / `image` from external `oldwilsonians.com` URLs to self-hosted images under `<FINAL_DOMAIN>`.
  - In `venue-hire.html`: update `EventVenue` `"url"` to `<FINAL_DOMAIN>/venue-hire`.
  - Add `FAQPage` structured data on `faq.html` and `BreadcrumbList` / `WebPage` schema across key public subpages.
- [ ] **Block indexing of non-canonical domains & internal email templates**:
  - `staging.owcc-website.pages.dev` already returns `X-Robots-Tag: noindex` natively from Cloudflare Pages (only add an explicit Cloudflare Transform Rule if a custom staging domain is attached). Once `<FINAL_DOMAIN>` is live, set a `301` redirect or `X-Robots-Tag: noindex, nofollow` rule on `owcc-website.pages.dev` so search engines do not index both `.pages.dev` and `<FINAL_DOMAIN>`.
  - Add `<meta name="robots" content="noindex, nofollow, noarchive">` (and `_headers` `X-Robots-Tag`) to internal email HTML templates (`resend-broadcast-sponsorship-email.html`, `supabase-email-reset-password.html`).
- [ ] **Hide the purple staging banner on production**: Scope `renderStagingIndicator()` in `owcc-website/architect-dialog.js` to run only on `staging.` or `localhost` / `127.0.0.1` hostnames so live production visitors and crawlers do not see `"🧪 Test Site — STAGING ENVIRONMENT"`.
- [ ] **Repoint `owa/index.html` cricket links**: Replace `https://staging.owcc-website.pages.dev/...` links in `owcc-website/owa/index.html` with `<FINAL_DOMAIN>/...`.
- [x] **Block search/AI indexing of password-protected portals**: `<meta name="robots" content="noindex, nofollow, noarchive">` and Cloudflare `_headers` `X-Robots-Tag: noindex, nofollow, noarchive` applied to `availability.html`, `team-sheets.html`, `submit-match-report.html`, and `submit-news.html` (excluded from `sitemap.xml`).

---

## 7. Verification Run-Sheet (5-Minute Smoke Test)

Once DNS has propagated:
- [ ] Visit apex / naked domain -> confirm automatic 301 redirect to `<FINAL_DOMAIN>` with green padlock (SSL).
- [ ] Go to `/availability` -> click "Forgot password?" -> enter email -> verify reset link in inbox opens the password change modal on `<FINAL_DOMAIN>`.
- [ ] Go to `/availability` -> test Magic Link sign-in.
- [ ] Open Google Analytics Real-Time view -> confirm visits are tracked via `G-7TV3K422XG`.
- [ ] Verify Google Search Console property is connected (via DNS TXT or GA4 auto-verify).
- [ ] In Google Search Console, submit `<FINAL_DOMAIN>/sitemap.xml` and click "Request Indexing" for homepage.
- [ ] Verify `<FINAL_DOMAIN>/sitemap.xml` and `<FINAL_DOMAIN>/llms.txt` return HTTP 200 with zero `.html` 308 redirect URLs or password-gated portals listed.
- [ ] Verify HTTP response header `X-Robots-Tag: noindex, nofollow, noarchive` and `<meta name="robots" content="noindex, nofollow, noarchive">` on `/availability`, `/team-sheets`, `/submit-match-report`, and `/submit-news`.
- [ ] Confirm production homepage has zero `"STAGING ENVIRONMENT"` banner and `staging.owcc-website.pages.dev` sends `X-Robots-Tag: noindex`.
- [ ] Go to `/api/play-cricket?type=recent_results` -> confirm live JSON is delivered with status 200.
