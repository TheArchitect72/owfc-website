# Old Wilsonians Football Club (OWFC) — Data & Statistics Rules

## 1. Counting Seasons Played
- **Never count raw data rows or team-season partitions:** In `player-stats-data.js` (and PlayCricket API datasets), each record in `stats.bat`, `stats.bowl`, or `stats.fld` is split by team and year `[player_id, team_id, year, ...]`. A player who played for the 2nd XI, 3rd XI, and 4th XI in a single summer has 3 rows for that year.
- **Always count unique calendar years:** To calculate seasons played, deduplicate by the calendar year:
  ```javascript
  const uniqueYears = new Set(playerRecords.map(r => r[2])).size; // index 2 is year
  ```
- **Display format:** Clearly present the distinct seasons and year range where applicable (e.g. `9 seasons (2018–2026)`).

## 2. Player Role / Skill Classification (Fantasy & Profiles)
- **Two-Season Evaluation Window:** To determine a player's role (Batter, Bowler, All-Rounder, Wicketkeeper), evaluate only their recorded stats in the **previous 2 seasons** relative to the target season.
- **Wicketkeeper Criteria:** A player cannot be marked as a Wicketkeeper unless they have kept wicket (recorded dismissals behind the stumps) during those preceding 2 seasons.
- **Early Seasons Exception:** For the earliest seasons in the archive (e.g. 2002–2003) where two preceding seasons of data do not exist, determine player role from what they did in that active season.
