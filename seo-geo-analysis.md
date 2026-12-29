# Old Wilsonians Football Club (OWFC) — SEO & GEO Analysis and Optimization Blueprint

This audit evaluates the proposed OWFC multi-page architecture for **Traditional SEO (Search Engine Optimization)**, **GEO (Generative Engine Optimization for AI Search)**, and **Local Geo-Targeting (Bromley/Kent catchment area)**.

---

## 1. The Triad: SEO vs. GEO vs. Local Geotargeting

```
                     +---------------------------------------+
                     |    Digital Discoverability Triad     |
                     +-------------------+-------------------+
                                         |
        +--------------------------------+--------------------------------+
        |                                |                                |
        v                                v                                v
 [ Traditional SEO ]            [ GEO (AI Search) ]             [ Local Geo-Targeting ]
 Google / Bing Rankings         AI Overviews, Gemini,           Google Maps, Local Pack,
 Keywords, Links, PageSpeed,    Perplexity, ChatGPT Search      "Cricket near me", Postcodes,
 Schema.org, Meta Tags          Entity graphs, Q&A, facts       Bromley / Hayes / Kent radius
```

| Dimension | Primary Audience | How It Works | Key Ranking Drivers for OWFC |
| :--- | :--- | :--- | :--- |
| **Traditional SEO** | Google & Bing crawlers | Crawls HTML, indexes keywords, calculates PageRank and internal link equity. | Fast load times, keyword placement ("cricket club in Bromley"), clean URLs, semantic markup, meta descriptions. |
| **GEO (Generative Engine Optimization)** | AI Models (Gemini, Google AI Overviews, SearchGPT, Perplexity, Claude) | Scans for authoritative factual entities, consensus data, clear statistics, and direct question-and-answer snippets to synthesize answers. | Unambiguous entity disambiguation (OWFC founded 1886, ECB affiliated), structured Q&A formats, tabular stats, quotation-friendly sentences. |
| **Local Geo-Targeting** | Local families, players, and schools within 5–8 miles | Maps, local intent algorithms ("near me", "in Hayes Kent", "Bromley South"). | Exact postcodes (`BR2 7HN`, `BR4 9AE`), catchment towns (Hayes, Bromley, West Wickham, Beckenham, Orpington), Google Business Profile sync. |

---

## 2. Current Architecture Audit

### Strengths of the Proposed Layout
1. **Multi-Page Separation:** Splitting the site into dedicated pages (`index.html`, `matches.html`, `game.html`, `fantasy.html`, `venue-hire.html`, `about.html`) is dramatically superior to a single-page scroller for SEO because each page can rank for dedicated search intent:
   - `index.html` ➔ Brand & news queries (`"Old Wilsonians Football Club"`, `"OWFC"`).
   - `matches.html` ➔ League and results queries (`"Kent Cricket League Division 1 results"`, `"Play-Cricket Old Wilsonians"`).
   - `about.html` ➔ Facilities & local queries (`"Hayes Hill cricket ground hire"`, `"cricket club history 1886"`).
   - `fantasy.html` ➔ Fantasy club cricket queries (`"Old Wilsonians fantasy cricket league"`, `"clubhouse fantasy manager"`).
2. **Dynamic In-Season vs Off-Season:** Keeps content continually fresh year-round—a strong ranking signal for Google's freshness algorithm (QDF: Query Deserves Freshness).
3. **High Dwell Time (Engagement Signals):** The interactive Batting Challenge mini-game and YouTube video players significantly increase "Time on Page" and reduce bounce rates, signaling high quality to search algorithms.

### Deficiencies Identified in the Baseline Mockup
1. **Missing JSON-LD Structured Data:** Search engines cannot yet programmatically parse OWFC as a `SportsClub` with physical coordinates, team rosters, and affiliated leagues.
2. **Lack of AI-Friendly Conversational Q&A (GEO Gap):** When a user asks Gemini or ChatGPT *"How do I sign my child up for cricket in Bromley?"* or *"What standard does Old Wilsonians play?"*, the model needs clear, structured question-and-answer blocks to cite.
3. **Local Geo Catchment Omission:** The text mentions "Hayes Hill", but misses high-traffic surrounding towns (Bromley, West Wickham, Beckenham, Keston, Orpington, Croydon, Chislehurst).
4. **Media Embed Performance:** YouTube iframes without `loading="lazy"` drag down Google's Core Web Vitals (specifically Largest Contentful Paint / Total Blocking Time).

---

## 3. GEO Optimization: How to Win AI Search Overviews

When users search conversational queries in AI engines like:
- *"Best family cricket clubs for children in Bromley/Kent"*
- *"Where can adults play Saturday league cricket near Hayes?"*
- *"Can I hire the cricket pavilion at Hayes Hill for an event?"*

AI models look for **authoritative, extractable text blocks**. Here is how to format OWFC content for maximum GEO citations:

### Rule 1: Direct Factual "Definition Sentence"
Always begin key pages with a clear, quotable definition that an AI can copy into a summary card:
> *"Old Wilsonians Football Club (OWFC) is a community amateur sports club founded in 1886, based at Hayes Hill, Bromley, Kent (BR2 7HN). OWFC fields five Saturday senior teams in the Kent Cricket League, a Sunday Development XI, and runs an ECB-accredited Colts Academy for ages 5 to 15."*

### Rule 2: Tabular Data Representation
AI engines prefer extracting numbers from tables over unstructured paragraphs. We should keep match stats, membership fees, training times, and age groups in clean HTML tables.

### Rule 3: Structured FAQ Accordion
Include high-intent FAQs with `schema.org/FAQPage` markup on the homepage and about page.

---

## 4. Local SEO & Geo-Targeting Strategy

### Catchment Towns to Explicitly Target:
- **Bromley** (Postcodes BR1, BR2)
- **Hayes & Coney Hall** (BR2 7HN)
- **West Wickham** (BR4 9AE - Hawes Down ground)
- **Beckenham** (BR3 - Winter nets venue)
- **Keston, Farnborough & Orpington** (BR6)
- **Croydon & Addington** (CR0)

### On-Page Geo Signals:
1. **Full NAP (Name, Address, Phone):** In the global footer on all pages.
2. **Ground Travel Directions:** Mention proximity to Hayes Railway Station (10 min walk) and local bus routes (119, 314, 353).
3. **Geo Meta Tags:**
   ```html
   <meta name="geo.region" content="GB-KEN">
   <meta name="geo.placename" content="Hayes, Bromley">
   <meta name="geo.position" content="51.3785;0.0210">
   <meta name="ICBM" content="51.3785, 0.0210">
   ```

---

## 5. Technical SEO Checklist & Enhancements

- [x] **Canonical URLs:** Prevent duplicate content between `owfc.co.uk` and subpaths.
- [x] **Open Graph & Twitter Cards:** Rich previews when shared on WhatsApp, Facebook, or X.
- [x] **Lazy Loading on Videos (`loading="lazy"`):** Prevents third-party YouTube scripts from delaying initial page rendering.
- [x] **Semantic Heading Hierarchy:** Exactly one `<h1>` per page, followed by logical `<h2>` and `<h3>` tags.
- [x] **Descriptive Image Alt Text:** e.g., `"Old Wilsonians cricket pavilion and match at Hayes Hill ground Bromley Kent"`.
- [x] **Schema.org JSON-LD:** Implemented for `SportsClub`, `SportsTeam`, and `FAQPage`.
