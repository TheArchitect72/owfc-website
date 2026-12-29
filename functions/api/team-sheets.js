import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Central OWCC Team Sheets & Matchday Notifications
// Stores active match-week team sheets in Supabase so Players, Captains, Admins, and Matchday Centre stay in sync.
// Team sheets automatically expire once their match week (Monday-Sunday, Europe/London) has passed.

import { sendClubPushBroadcast } from '../_shared/web-push.js';

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || 'https://wszkaxqvqmatekycznga.supabase.co';
  const supa = getSupaConfig(env);
  const SUPABASE_ANON_KEY = supa.dbKey;
  const CONFIG_HEADING = '__owcc_team_sheets__';
  const STAGED_HEADING = '__owcc_staged_team_sheets__';
  const ALLOWED_VENUES = new Set(['Home - Main Pitch', 'Home - Hawesdown Pitch', 'Away']);

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': getCorsOrigin(request),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  /**
   * Current UK calendar date in YYYY-MM-DD (Europe/London).
   */
  function getTodayLondonIso() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  }

  /**
   * Compute the ending Sunday (YYYY-MM-DD) of the Monday-Sunday match week containing matchDateIso.
   */
  function getMatchWeekEndSundayIso(matchDateIso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(matchDateIso || ''))) return null;
    const [y, m, d] = String(matchDateIso).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    const dow = dt.getUTCDay(); // 0 = Sunday .. 6 = Saturday
    const daysToSunday = dow === 0 ? 0 : 7 - dow;
    const sunday = new Date(Date.UTC(y, m - 1, d + daysToSunday));
    return sunday.toISOString().slice(0, 10);
  }

  /**
   * A team sheet stays visible through the end of its match week (Sunday 23:59 London time).
   */
  function isTeamSheetActive(sheet, todayIso) {
    if (!sheet || !sheet.matchDate) return false;
    const weekEnd = getMatchWeekEndSundayIso(sheet.matchDate);
    if (!weekEnd) return false;
    return todayIso <= weekEnd;
  }

  /**
   * Verify caller is either a Captain or Club Admin via shared verifyRoleRequest.
   */
  async function verifyCaptainOrAdminRequest(req) {
    const res = await verifyRoleRequest(req, env, 'captain');
    if (!res.authorized) {
      return {
        authorized: false,
        status: res.status || 401,
        error: res.error || 'Unauthorized: Captain or Admin login required.'
      };
    }
    const metaName = String(res.user?.user_metadata?.full_name || '').trim();
    const email = String(res.user?.email || '').trim();
    return {
      authorized: true,
      role: res.role || 'admin',
      userName: metaName || email || 'Club Captain',
      userId: res.user?.id || null
    };
  }

  /**
   * Fetch singleton config row from match_reports by heading.
   */
  async function fetchConfigRow(heading = CONFIG_HEADING) {
    const resp = await fetch(
      `${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${encodeURIComponent(heading)}&order=created_at.asc&limit=1&select=id,commentary,status,updated_at`,
      {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
        }
      }
    );
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Supabase fetch failed (${resp.status}): ${errText}`);
    }
    const rows = await resp.json();
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  }

  /**
   * Parse published team sheets array safely from commentary JSON.
   */
  function parseTeamSheets(row) {
    if (!row || !row.commentary) return [];
    try {
      const parsed = JSON.parse(row.commentary);
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {}
    return [];
  }

  /**
   * Parse staged workspace JSON safely from commentary JSON.
   */
  function parseStagedWorkspace(row) {
    const empty = { version: 1, matchDays: {}, sheets: [] };
    if (!row || !row.commentary) return empty;
    try {
      const parsed = JSON.parse(row.commentary);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const matchDays = (parsed.matchDays && typeof parsed.matchDays === 'object' && !Array.isArray(parsed.matchDays))
          ? parsed.matchDays
          : {};
        const sheets = Array.isArray(parsed.sheets) ? parsed.sheets : [];
        return { version: 1, matchDays, sheets };
      }
    } catch (e) {}
    return empty;
  }

  /**
   * Remove expired match-week entries from staged sheets and matchDays.
   */
  function pruneStagedWorkspace(workspace, todayIso) {
    const matchDays = {};
    for (const [dateKey, dayObj] of Object.entries(workspace?.matchDays || {})) {
      const weekEnd = getMatchWeekEndSundayIso(dateKey);
      if (!weekEnd || todayIso > weekEnd) continue;
      const rawTeams = Array.isArray(dayObj?.expectedTeams) ? dayObj.expectedTeams : [];
      const seen = new Set();
      const expectedTeams = [];
      for (const t of rawTeams) {
        const clean = String(t || '').trim().slice(0, 60);
        const key = clean.toLowerCase();
        if (clean && !seen.has(key)) {
          seen.add(key);
          expectedTeams.push(clean);
        }
      }
      matchDays[dateKey] = {
        matchDate: dateKey,
        expectedTeams,
        updatedBy: dayObj?.updatedBy || null,
        updatedAt: dayObj?.updatedAt || null
      };
    }

    const sheets = (Array.isArray(workspace?.sheets) ? workspace.sheets : []).filter(s => isTeamSheetActive(s, todayIso));
    return { version: 1, matchDays, sheets };
  }

  function normalizePlayerKey(name) {
    return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function findWithinSheetDuplicates(players) {
    const seen = new Map();
    const dupes = [];
    for (const p of (players || [])) {
      const raw = String(p?.name || '').trim();
      const key = normalizePlayerKey(raw);
      if (!key) continue;
      if (seen.has(key)) {
        dupes.push(raw);
      } else {
        seen.set(key, raw);
      }
    }
    return [...new Set(dupes)];
  }

  function findCrossTeamDuplicates(sheets, matchDate, expectedTeamsSet = null) {
    const byPlayer = new Map();
    for (const s of (sheets || [])) {
      if (String(s?.matchDate || '') !== String(matchDate || '')) continue;
      const teamName = String(s?.team || '').trim();
      if (expectedTeamsSet && expectedTeamsSet.size > 0 && !expectedTeamsSet.has(teamName.toLowerCase())) {
        continue;
      }
      const seenInSheet = new Set();
      for (const p of (s?.players || [])) {
        const raw = String(p?.name || '').trim();
        const key = normalizePlayerKey(raw);
        if (!key || seenInSheet.has(key)) continue;
        seenInSheet.add(key);
        if (!byPlayer.has(key)) {
          byPlayer.set(key, { playerName: raw, teams: [] });
        }
        byPlayer.get(key).teams.push(teamName);
      }
    }
    const conflicts = [];
    for (const entry of byPlayer.values()) {
      if (entry.teams.length > 1) {
        conflicts.push(entry);
      }
    }
    return conflicts;
  }

  function clearApproval(sheet) {
    if (!sheet || typeof sheet !== 'object') return sheet;
    return {
      ...sheet,
      captainApproved: false,
      approvedBy: null,
      approvedByRole: null,
      approvedByUserId: null,
      approvedAt: null
    };
  }

  async function findSelectedSocialMember(playersList) {
    const names = (Array.isArray(playersList) ? playersList : [])
      .map(p => String(p?.name || '').trim().toLowerCase())
      .filter(Boolean);
    if (names.length === 0) return null;
    try {
      const resp = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?role=eq.social&select=full_name`,
        {
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
          }
        }
      );
      if (!resp.ok) return null;
      const rows = await resp.json();
      const socialByName = new Map();
      (Array.isArray(rows) ? rows : []).forEach(r => {
        const n = String(r?.full_name || '').trim();
        if (n) socialByName.set(n.toLowerCase(), n);
      });
      for (const n of names) {
        if (socialByName.has(n)) return socialByName.get(n);
      }
    } catch (e) {}
    return null;
  }

  function normalizePlayersArray(rawPlayers, { requireAll11 = true, requireCaptainAndWk = false } = {}) {
    if (!Array.isArray(rawPlayers)) {
      return { error: 'Players list must be an array.' };
    }
    if (requireAll11 && rawPlayers.length !== 11) {
      return { error: 'Exactly 11 players are required to publish a team sheet.' };
    }

    let captainCount = 0;
    let wkCount = 0;
    const normalizedPlayers = [];

    for (let i = 0; i < 11; i++) {
      const item = rawPlayers[i] || {};
      const playerName = String(item?.name || '').trim();
      if (playerName.length > 80) {
        return { error: `Player slot ${i + 1} name exceeds 80 characters.` };
      }
      if (requireAll11 && !playerName) {
        return { error: `Player slot ${i + 1} requires a valid name (max 80 characters).` };
      }
      const isCaptain = Boolean(playerName && item?.isCaptain);
      const isWicketKeeper = Boolean(playerName && item?.isWicketKeeper);
      if (isCaptain) captainCount++;
      if (isWicketKeeper) wkCount++;

      normalizedPlayers.push({
        slot: i + 1,
        name: playerName,
        isCaptain,
        isWicketKeeper
      });
    }

    if (captainCount > 1) {
      return { error: 'At most one Captain can be marked on a team sheet.' };
    }
    if (wkCount > 1) {
      return { error: 'At most one Wicket Keeper can be marked on a team sheet.' };
    }
    if (requireCaptainAndWk) {
      if (captainCount !== 1 && wkCount !== 1) {
        return { error: 'Please select both a Captain and a Wicket Keeper on named player slots before saving.' };
      }
      if (captainCount !== 1) {
        return { error: 'Please select a Captain on a named player slot before saving.' };
      }
      if (wkCount !== 1) {
        return { error: 'Please select a Wicket Keeper on a named player slot before saving.' };
      }
    }

    return { players: normalizedPlayers };
  }

  /**
   * Save serialized config payload to Supabase (PATCH existing row, or POST pending then PATCH config).
   */
  async function saveConfigRow(serialized, countStr, existingRow, meta = {}) {
    const heading = meta.heading || CONFIG_HEADING;
    const oppositionLabel = meta.opposition || 'Team Sheets';
    const scoresSummary = meta.scores_summary || 'Published Team Sheets Sync';
    const nowIso = new Date().toISOString();

    if (existingRow && existingRow.id) {
      const casFilter = existingRow.updated_at
        ? `&updated_at=eq.${encodeURIComponent(existingRow.updated_at)}`
        : '';
      const patchResp = await fetch(
        `${SUPABASE_URL}/rest/v1/match_reports?id=eq.${encodeURIComponent(existingRow.id)}${casFilter}`,
        {
          method: 'PATCH',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify({
            commentary: serialized,
            result: String(countStr),
            status: 'config',
            updated_at: nowIso
          })
        }
      );
      if (!patchResp.ok) {
        const errText = await patchResp.text();
        throw new Error(`Supabase patch failed (${patchResp.status}): ${errText}`);
      }
      const updated = await patchResp.json();
      if (existingRow.updated_at && (!Array.isArray(updated) || updated.length === 0)) {
        const conflictErr = new Error('Concurrent save conflict');
        conflictErr.isConflict = true;
        throw conflictErr;
      }
      return Array.isArray(updated) && updated[0] ? updated[0] : { updated_at: nowIso };
    }

    const postResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({
        heading,
        team: 'All Teams',
        opposition: oppositionLabel,
        match_date: '2026-01-01',
        season: 2027,
        venue: 'Hayes Hill',
        result: String(countStr),
        scores_summary: scoresSummary,
        commentary: serialized,
        author_name: 'OWCC System',
        author_email: 'system@owcc.co.uk',
        status: 'pending'
      })
    });
    if (!postResp.ok) {
      const errText = await postResp.text();
      throw new Error(`Supabase insert failed (${postResp.status}): ${errText}`);
    }

    const createdRows = await postResp.json();
    const created = Array.isArray(createdRows) ? createdRows[0] : null;

    if (created && created.id) {
      const statusPatchResp = await fetch(
        `${SUPABASE_URL}/rest/v1/match_reports?id=eq.${encodeURIComponent(created.id)}`,
        {
          method: 'PATCH',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify({ status: 'config', updated_at: nowIso })
        }
      );
      if (statusPatchResp.ok) {
        const patched = await statusPatchResp.json();
        if (Array.isArray(patched) && patched[0]) return patched[0];
      }
    }

    return created || { updated_at: nowIso };
  }

  async function savePublishedConfigRow(sheets, existingRow) {
    return saveConfigRow(JSON.stringify(sheets), String(sheets.length), existingRow, {
      heading: CONFIG_HEADING,
      opposition: 'Team Sheets',
      scores_summary: 'Published Team Sheets Sync'
    });
  }

  async function saveStagedConfigRow(workspace, existingRow) {
    const clean = {
      version: 1,
      matchDays: workspace?.matchDays || {},
      sheets: Array.isArray(workspace?.sheets) ? workspace.sheets : []
    };
    return saveConfigRow(JSON.stringify(clean), String(clean.sheets.length), existingRow, {
      heading: STAGED_HEADING,
      opposition: 'Staged Team Sheets',
      scores_summary: 'Captain Staging Area Sync'
    });
  }

  function sortNewestFirst(sheets) {
    return [...sheets].sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  }

  // GET: Return only active match-week team sheets (authenticated members only)
  if (request.method === 'GET') {
    const auth = await verifyRoleRequest(request, env, 'member');
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: auth.error || 'Authentication required.' }), {
        status: auth.status || 401,
        headers
      });
    }
    const MAX_RETRIES = 5;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const todayIso = getTodayLondonIso();
      const row = await fetchConfigRow();
      const allSheets = parseTeamSheets(row);
      const activeSheets = sortNewestFirst(allSheets.filter(s => isTeamSheetActive(s, todayIso)));

      return new Response(
        JSON.stringify({
          status: 'ok',
          teamSheets: activeSheets,
          latestNotification: activeSheets[0] || null,
          serverDate: todayIso,
          updated_at: row ? row.updated_at : null
        }),
        { headers }
      );
    } catch (err) {
      if (err && err.isConflict && attempt < MAX_RETRIES - 1) {
        await new Promise(r => setTimeout(r, 40 + Math.floor(Math.random() * 80) * (attempt + 1)));
        continue;
      }
      if (err && err.isConflict) {
        return new Response(
          JSON.stringify({ error: 'Not saved — someone else updated team sheets at the same moment. Please try again.' }),
          { status: 409, headers }
        );
      }
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
    } // end retry loop
  }

  // POST: Captain & Admin mutations (published sheets + private staging workflow)
  if (request.method === 'POST') {
    const auth = await verifyCaptainOrAdminRequest(request);
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: auth.error }), {
        status: auth.status || 401,
        headers
      });
    }

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), { status: 400, headers });
    }

    const ALLOWED_ACTIONS = [
      'publish_team',
      'notify_team',
      'delete_team',
      'list_staged',
      'set_match_day_teams',
      'save_staged',
      'move_staged_player',
      'remove_staged_player',
      'set_staged_approval',
      'delete_staged',
      'publish_day'
    ];
    const action = body?.action;
    if (!action || !ALLOWED_ACTIONS.includes(action)) {
      return new Response(JSON.stringify({ error: 'Invalid or missing action.' }), { status: 400, headers });
    }

    const reqHost = (() => {
      try {
        return new URL(request.url).hostname;
      } catch (e) {
        return '';
      }
    })();

    async function sendBroadcastAndSummarize(pushOpts) {
      const sentAt = new Date().toISOString();
      try {
        const summary = await sendClubPushBroadcast(env, {
          source: 'team_sheet',
          topic: 'teamSheets',
          ...pushOpts
        });
        return {
          sentAt,
          host: reqHost,
          configured: summary?.configured !== false,
          targeted: Number(summary?.targeted) || 0,
          delivered: Number(summary?.delivered) || 0,
          failed: Number(summary?.failed) || 0,
          pruned: Number(summary?.pruned) || 0,
          reason: summary?.reason || null,
          error: summary?.error || null
        };
      } catch (pushErr) {
        return {
          sentAt,
          host: reqHost,
          configured: true,
          targeted: 0,
          delivered: 0,
          failed: 0,
          pruned: 0,
          reason: 'exception',
          error: pushErr?.message || 'Push dispatch failed'
        };
      }
    }

    async function dispatchTeamSheetPush(sheet) {
      return sendBroadcastAndSummarize({
        title: `🏏 ${sheet.team} Team Sheet Published`,
        body: `vs ${sheet.opposition} (${sheet.matchDate}) • ${sheet.venueType}. Tap to view the Playing XI.`,
        url: '/team-sheets.html',
        tag: `owcc-ts-${sheet.id}`
      });
    }

    async function dispatchMatchDayPush(publishedSheets, matchDate) {
      if (!Array.isArray(publishedSheets) || publishedSheets.length === 0) return null;
      if (publishedSheets.length === 1) {
        return dispatchTeamSheetPush(publishedSheets[0]);
      }
      const teamNamesJoined = publishedSheets.map(s => s.team).join(', ');
      return sendBroadcastAndSummarize({
        title: `🏏 ${publishedSheets.length} OWCC Team Sheets Published`,
        body: `${teamNamesJoined} (${matchDate}). Tap to view the Playing XIs.`,
        url: '/team-sheets.html',
        tag: `owcc-ts-day-${matchDate}`
      });
    }

    const MAX_RETRIES = 5;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const todayIso = getTodayLondonIso();

      // --------------------------------------------------
      // STAGING AREA ACTIONS (Private to Captains & Admins)
      // --------------------------------------------------
      if (
        action === 'list_staged' ||
        action === 'set_match_day_teams' ||
        action === 'save_staged' ||
        action === 'move_staged_player' ||
        action === 'remove_staged_player' ||
        action === 'set_staged_approval' ||
        action === 'delete_staged'
      ) {
        const stagedRow = await fetchConfigRow(STAGED_HEADING);
        const staged = pruneStagedWorkspace(parseStagedWorkspace(stagedRow), todayIso);
        const nowIso = new Date().toISOString();

        if (action === 'list_staged') {
          return new Response(
            JSON.stringify({
              status: 'ok',
              staged,
              serverDate: todayIso,
              updated_at: stagedRow ? stagedRow.updated_at : null
            }),
            { headers }
          );
        }

        if (action === 'set_match_day_teams') {
          const matchDate = String(body.matchDate || '').trim();
          const matchWeekEnd = getMatchWeekEndSundayIso(matchDate);
          if (!matchWeekEnd) {
            return new Response(JSON.stringify({ error: 'Valid matchDate (YYYY-MM-DD) is required.' }), { status: 400, headers });
          }
          if (todayIso > matchWeekEnd) {
            return new Response(JSON.stringify({ error: 'Match date is in a past match week.' }), { status: 400, headers });
          }

          const rawTeams = Array.isArray(body.expectedTeams) ? body.expectedTeams : [];
          const seen = new Set();
          const expectedTeams = [];
          for (const t of rawTeams) {
            const clean = String(t || '').trim().slice(0, 60);
            const key = clean.toLowerCase();
            if (clean && !seen.has(key)) {
              seen.add(key);
              expectedTeams.push(clean);
            }
          }

          const hasSheetsForDate = staged.sheets.some(s => String(s.matchDate) === matchDate);
          if (expectedTeams.length === 0 && !hasSheetsForDate) {
            delete staged.matchDays[matchDate];
          } else {
            staged.matchDays[matchDate] = {
              matchDate,
              expectedTeams,
              updatedBy: auth.userName,
              updatedAt: nowIso
            };
          }

          // Clear captain approval on any sheet for this date no longer ticked as playing
          staged.sheets = staged.sheets.map(s => {
            if (String(s.matchDate) === matchDate && !seen.has(String(s.team || '').trim().toLowerCase())) {
              return clearApproval(s);
            }
            return s;
          });

          const savedStagedRow = await saveStagedConfigRow(staged, stagedRow);
          return new Response(
            JSON.stringify({
              status: 'updated',
              staged,
              updated_at: savedStagedRow?.updated_at || nowIso
            }),
            { headers }
          );
        }

        if (action === 'save_staged') {
          const ts = body.teamSheet;
          if (!ts || typeof ts !== 'object') {
            return new Response(JSON.stringify({ error: 'Missing teamSheet payload.' }), { status: 400, headers });
          }

          const team = String(ts.team || '').trim();
          const opposition = String(ts.opposition || '').trim().slice(0, 120);
          const matchDate = String(ts.matchDate || '').trim();
          const venueType = String(ts.venueType || 'Home - Main Pitch').trim() || 'Home - Main Pitch';
          const awayAddress = venueType === 'Away' ? String(ts.awayAddress || '').trim().slice(0, 300) : '';

          if (!team || team.length > 60) {
            return new Response(JSON.stringify({ error: 'Team name is required (max 60 characters).' }), { status: 400, headers });
          }
          const matchWeekEnd = getMatchWeekEndSundayIso(matchDate);
          if (!matchWeekEnd) {
            return new Response(JSON.stringify({ error: 'Valid matchDate (YYYY-MM-DD) is required.' }), { status: 400, headers });
          }
          if (todayIso > matchWeekEnd) {
            return new Response(JSON.stringify({ error: 'Match date is in a past match week.' }), { status: 400, headers });
          }
          if (!ALLOWED_VENUES.has(venueType)) {
            return new Response(
              JSON.stringify({ error: 'Venue must be Home - Main Pitch, Home - Hawesdown Pitch, or Away.' }),
              { status: 400, headers }
            );
          }

          const normResult = normalizePlayersArray(ts.players || [], { requireAll11: false, requireCaptainAndWk: false });
          if (normResult.error) {
            return new Response(JSON.stringify({ error: normResult.error }), { status: 400, headers });
          }
          const socialMatch = await findSelectedSocialMember(normResult.players);
          if (socialMatch) {
            return new Response(
              JSON.stringify({ error: `${socialMatch} is registered as a Social member and cannot be selected for matches.` }),
              { status: 400, headers }
            );
          }

          const safeTeamSlug = team.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
          const sheetId = ts.id
            ? String(ts.id).trim().slice(0, 80)
            : `stage_${safeTeamSlug}_${matchDate}`;

          const existingIdx = staged.sheets.findIndex(
            s => s.id === sheetId || (String(s.team || '').toLowerCase() === team.toLowerCase() && s.matchDate === matchDate)
          );
          const existingSheet = existingIdx !== -1 ? staged.sheets[existingIdx] : null;

          // Editing/saving a staged team ALWAYS resets Captain sign-off so changes are freshly agreed
          const stagedSheet = clearApproval({
            id: existingSheet?.id || sheetId,
            team,
            opposition,
            matchDate,
            matchWeekEnd,
            venueType,
            awayAddress,
            players: normResult.players,
            status: 'staged',
            createdBy: existingSheet?.createdBy || auth.userName,
            createdAt: existingSheet?.createdAt || nowIso,
            updatedBy: auth.userName,
            updatedByRole: auth.role,
            updatedAt: nowIso
          });

          if (existingIdx !== -1) {
            staged.sheets[existingIdx] = stagedSheet;
          } else {
            staged.sheets.push(stagedSheet);
          }

          const savedStagedRow = await saveStagedConfigRow(staged, stagedRow);
          return new Response(
            JSON.stringify({
              status: 'updated',
              stagedSheet,
              staged,
              updated_at: savedStagedRow?.updated_at || nowIso
            }),
            { headers }
          );
        }

        if (action === 'move_staged_player') {
          const matchDate = String(body.matchDate || '').trim();
          const fromSheetId = String(body.fromSheetId || '').trim();
          const fromSlot = Number(body.fromSlot);
          const toTeam = String(body.toTeam || '').trim().slice(0, 60);
          const hasToSlot = body.toSlot !== undefined && body.toSlot !== null && body.toSlot !== '';
          const toSlot = hasToSlot ? Number(body.toSlot) : null;

          const matchWeekEnd = getMatchWeekEndSundayIso(matchDate);
          if (!matchWeekEnd || todayIso > matchWeekEnd) {
            return new Response(JSON.stringify({ error: 'Valid active matchDate is required.' }), { status: 400, headers });
          }
          if (!fromSheetId || !Number.isInteger(fromSlot) || fromSlot < 1 || fromSlot > 11) {
            return new Response(JSON.stringify({ error: 'Valid source team sheet and slot (1-11) are required.' }), { status: 400, headers });
          }
          if (!toTeam) {
            return new Response(JSON.stringify({ error: 'Destination team is required.' }), { status: 400, headers });
          }
          if (hasToSlot && (!Number.isInteger(toSlot) || toSlot < 1 || toSlot > 11)) {
            return new Response(JSON.stringify({ error: 'Destination slot must be between 1 and 11.' }), { status: 400, headers });
          }

          const fromIdx = staged.sheets.findIndex(
            s => String(s.id) === fromSheetId && String(s.matchDate) === matchDate
          );
          if (fromIdx === -1) {
            return new Response(JSON.stringify({ error: 'Source staged team sheet not found for this match date.' }), { status: 404, headers });
          }

          const fromSheet = {
            ...staged.sheets[fromIdx],
            players: (staged.sheets[fromIdx].players || []).map(p => ({ ...p }))
          };
          if (fromSheet.team.toLowerCase() === toTeam.toLowerCase()) {
            return new Response(JSON.stringify({ error: 'Destination team must be different from the current team.' }), { status: 400, headers });
          }

          const sourcePlayerObj = fromSheet.players[fromSlot - 1];
          const movedPlayerName = String(sourcePlayerObj?.name || '').trim();
          if (!movedPlayerName) {
            return new Response(JSON.stringify({ error: `Slot ${fromSlot} in ${fromSheet.team} is empty.` }), { status: 400, headers });
          }

          let toIdx = staged.sheets.findIndex(
            s => String(s.team || '').toLowerCase() === toTeam.toLowerCase() && String(s.matchDate) === matchDate
          );

          if (toIdx === -1) {
            const safeSlug = toTeam.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
            const emptyPlayers = Array.from({ length: 11 }, (_, idx) => ({
              slot: idx + 1,
              name: '',
              isCaptain: false,
              isWicketKeeper: false
            }));
            const newShell = clearApproval({
              id: `stage_${safeSlug}_${matchDate}`,
              team: toTeam,
              opposition: '',
              matchDate,
              matchWeekEnd,
              venueType: 'Home - Main Pitch',
              awayAddress: '',
              players: emptyPlayers,
              status: 'staged',
              createdBy: auth.userName,
              createdAt: nowIso,
              updatedBy: auth.userName,
              updatedByRole: auth.role,
              updatedAt: nowIso
            });
            staged.sheets.push(newShell);
            toIdx = staged.sheets.length - 1;
          }

          const toSheet = {
            ...staged.sheets[toIdx],
            players: (staged.sheets[toIdx].players || []).map(p => ({ ...p }))
          };

          let targetSlotIdx = -1;
          let swappedName = null;
          if (hasToSlot) {
            targetSlotIdx = toSlot - 1;
            const existingTargetName = String(toSheet.players[targetSlotIdx]?.name || '').trim();
            if (existingTargetName) {
              swappedName = existingTargetName;
            }
          } else {
            targetSlotIdx = toSheet.players.findIndex(p => !String(p?.name || '').trim());
            if (targetSlotIdx === -1) {
              return new Response(
                JSON.stringify({
                  error: `${toSheet.team} already has 11 players — choose a player to swap with or clear a slot first.`
                }),
                { status: 400, headers }
              );
            }
          }

          if (swappedName) {
            fromSheet.players[fromSlot - 1] = {
              slot: fromSlot,
              name: swappedName,
              isCaptain: false,
              isWicketKeeper: false
            };
          } else {
            fromSheet.players[fromSlot - 1] = {
              slot: fromSlot,
              name: '',
              isCaptain: false,
              isWicketKeeper: false
            };
          }

          toSheet.players[targetSlotIdx] = {
            slot: targetSlotIdx + 1,
            name: movedPlayerName,
            isCaptain: false,
            isWicketKeeper: false
          };

          staged.sheets[fromIdx] = clearApproval({
            ...fromSheet,
            updatedBy: auth.userName,
            updatedByRole: auth.role,
            updatedAt: nowIso
          });
          staged.sheets[toIdx] = clearApproval({
            ...toSheet,
            updatedBy: auth.userName,
            updatedByRole: auth.role,
            updatedAt: nowIso
          });

          const savedStagedRow = await saveStagedConfigRow(staged, stagedRow);
          return new Response(
            JSON.stringify({
              status: 'updated',
              staged,
              movedPlayer: movedPlayerName,
              fromTeam: fromSheet.team,
              toTeam: toSheet.team,
              swappedWith: swappedName,
              updated_at: savedStagedRow?.updated_at || nowIso
            }),
            { headers }
          );
        }

        if (action === 'set_staged_approval') {
          const targetId = String(body.id || '').trim();
          const approved = Boolean(body.approved);
          if (!targetId) {
            return new Response(JSON.stringify({ error: 'Missing staged team sheet id.' }), { status: 400, headers });
          }

          const idx = staged.sheets.findIndex(s => String(s.id) === targetId);
          if (idx === -1) {
            return new Response(JSON.stringify({ error: 'Staged team sheet not found.' }), { status: 404, headers });
          }

          let targetSheet = { ...staged.sheets[idx] };

          if (approved) {
            const expectedTeams = staged.matchDays?.[targetSheet.matchDate]?.expectedTeams || [];
            const expectedSet = new Set(expectedTeams.map(t => String(t || '').trim().toLowerCase()));
            if (expectedSet.size === 0 || !expectedSet.has(String(targetSheet.team || '').trim().toLowerCase())) {
              return new Response(
                JSON.stringify({
                  error: `Tick which teams are playing on ${targetSheet.matchDate} (including ${targetSheet.team}) before marking this team agreed.`
                }),
                { status: 400, headers }
              );
            }

            if (!String(targetSheet.opposition || '').trim()) {
              return new Response(
                JSON.stringify({ error: `Enter an opposition team name for ${targetSheet.team} before agreeing.` }),
                { status: 400, headers }
              );
            }

            const filledPlayers = Array.isArray(targetSheet.players)
              ? targetSheet.players.filter(p => String(p?.name || '').trim())
              : [];
            if (filledPlayers.length === 0) {
              return new Response(
                JSON.stringify({ error: `Enter at least one player for ${targetSheet.team} before agreeing.` }),
                { status: 400, headers }
              );
            }

            const hasCaptain = (targetSheet.players || []).some(p => String(p?.name || '').trim() && Boolean(p?.isCaptain));
            const hasWk = (targetSheet.players || []).some(p => String(p?.name || '').trim() && Boolean(p?.isWicketKeeper));
            if (!hasCaptain || !hasWk) {
              const missingRoles = [!hasCaptain ? 'Captain' : '', !hasWk ? 'Wicket Keeper' : ''].filter(Boolean).join(' and ');
              return new Response(
                JSON.stringify({ error: `Select a ${missingRoles} for ${targetSheet.team} before agreeing.` }),
                { status: 400, headers }
              );
            }

            const withinDupes = findWithinSheetDuplicates(targetSheet.players);
            if (withinDupes.length > 0) {
              return new Response(
                JSON.stringify({
                  error: `${targetSheet.team} lists ${withinDupes.join(', ')} more than once.`
                }),
                { status: 400, headers }
              );
            }

            const crossDupes = findCrossTeamDuplicates(staged.sheets, targetSheet.matchDate, expectedSet);
            const myTeamConflicts = crossDupes.filter(c =>
              c.teams.some(t => t.toLowerCase() === targetSheet.team.toLowerCase())
            );
            if (myTeamConflicts.length > 0) {
              const summaryText = myTeamConflicts
                .map(c => `${c.playerName} (${c.teams.join(' & ')})`)
                .join('; ');
              return new Response(
                JSON.stringify({
                  error: `Resolve duplicate player selection on ${targetSheet.matchDate} before agreeing: ${summaryText}.`
                }),
                { status: 400, headers }
              );
            }

            targetSheet = {
              ...targetSheet,
              captainApproved: true,
              approvedBy: auth.userName,
              approvedByRole: auth.role,
              approvedByUserId: auth.userId,
              approvedAt: nowIso
            };
          } else {
            targetSheet = clearApproval(targetSheet);
          }

          staged.sheets[idx] = targetSheet;
          const savedStagedRow = await saveStagedConfigRow(staged, stagedRow);
          return new Response(
            JSON.stringify({
              status: 'updated',
              stagedSheet: targetSheet,
              staged,
              updated_at: savedStagedRow?.updated_at || nowIso
            }),
            { headers }
          );
        }

        if (action === 'remove_staged_player') {
          const sheetId = String(body.id || '').trim();
          const slot = Number(body.slot);
          if (!sheetId || !Number.isInteger(slot) || slot < 1 || slot > 11) {
            return new Response(JSON.stringify({ error: 'Valid staged team sheet id and slot (1-11) are required.' }), { status: 400, headers });
          }

          const idx = staged.sheets.findIndex(s => String(s.id) === sheetId);
          if (idx === -1) {
            return new Response(JSON.stringify({ error: 'Staged team sheet not found.' }), { status: 404, headers });
          }

          const sheet = {
            ...staged.sheets[idx],
            players: Array.from({ length: 11 }, (_, i) => {
              const p = (staged.sheets[idx].players || [])[i] || {};
              return {
                slot: i + 1,
                name: String(p?.name || '').trim(),
                isCaptain: Boolean(p?.isCaptain),
                isWicketKeeper: Boolean(p?.isWicketKeeper)
              };
            })
          };
          const removedPlayer = String(sheet.players[slot - 1]?.name || '').trim();
          sheet.players[slot - 1] = {
            slot,
            name: '',
            isCaptain: false,
            isWicketKeeper: false
          };

          staged.sheets[idx] = clearApproval({
            ...sheet,
            updatedBy: auth.userName,
            updatedByRole: auth.role,
            updatedAt: nowIso
          });

          const savedStagedRow = await saveStagedConfigRow(staged, stagedRow);
          return new Response(
            JSON.stringify({
              status: 'updated',
              removedPlayer,
              team: sheet.team,
              staged,
              updated_at: savedStagedRow?.updated_at || nowIso
            }),
            { headers }
          );
        }

        // delete_staged
        const deleteId = String(body.id || '').trim();
        if (!deleteId) {
          return new Response(JSON.stringify({ error: 'Missing required staged team sheet id.' }), { status: 400, headers });
        }
        staged.sheets = staged.sheets.filter(s => String(s.id) !== deleteId);
        const savedStagedRow = await saveStagedConfigRow(staged, stagedRow);
        return new Response(
          JSON.stringify({
            status: 'updated',
            staged,
            updated_at: savedStagedRow?.updated_at || nowIso
          }),
          { headers }
        );
      }

      if (action === 'publish_day') {
        const matchDate = String(body.matchDate || '').trim();
        const matchWeekEnd = getMatchWeekEndSundayIso(matchDate);
        if (!matchWeekEnd) {
          return new Response(JSON.stringify({ error: 'Valid matchDate (YYYY-MM-DD) is required.' }), { status: 400, headers });
        }
        if (todayIso > matchWeekEnd) {
          return new Response(JSON.stringify({ error: 'Match date is in a past match week.' }), { status: 400, headers });
        }

        const stagedRow = await fetchConfigRow(STAGED_HEADING);
        const staged = pruneStagedWorkspace(parseStagedWorkspace(stagedRow), todayIso);
        const expectedTeams = staged.matchDays?.[matchDate]?.expectedTeams || [];
        if (expectedTeams.length === 0) {
          return new Response(
            JSON.stringify({ error: `No teams have been selected as playing on ${matchDate}.` }),
            { status: 400, headers }
          );
        }

        const daySheets = [];
        const missingTeams = [];
        const incompleteTeams = [];
        const unagreedTeams = [];

        for (const teamName of expectedTeams) {
          const found = staged.sheets.find(
            s => String(s.matchDate) === matchDate && String(s.team || '').trim().toLowerCase() === teamName.toLowerCase()
          );
          if (!found) {
            missingTeams.push(teamName);
            continue;
          }
          const filledCount = (found.players || []).filter(p => String(p?.name || '').trim()).length;
          const hasCaptain = (found.players || []).some(p => String(p?.name || '').trim() && Boolean(p?.isCaptain));
          const hasWk = (found.players || []).some(p => String(p?.name || '').trim() && Boolean(p?.isWicketKeeper));
          if (!String(found.opposition || '').trim() || filledCount < 1 || !hasCaptain || !hasWk) {
            const issues = [];
            if (filledCount < 1) issues.push('no players');
            if (!found.opposition) issues.push('no opposition');
            if (!hasCaptain) issues.push('no C');
            if (!hasWk) issues.push('no WK');
            incompleteTeams.push(`${teamName} (${issues.join(', ')})`);
            continue;
          }
          if (!found.captainApproved) {
            unagreedTeams.push(teamName);
            continue;
          }
          const withinDupes = findWithinSheetDuplicates(found.players);
          if (withinDupes.length > 0) {
            return new Response(
              JSON.stringify({ error: `${found.team} lists ${withinDupes.join(', ')} more than once.` }),
              { status: 400, headers }
            );
          }
          daySheets.push(found);
        }

        if (missingTeams.length > 0) {
          return new Response(
            JSON.stringify({ error: `Cannot publish yet — still missing team sheets for: ${missingTeams.join(', ')}.` }),
            { status: 400, headers }
          );
        }
        if (incompleteTeams.length > 0) {
          return new Response(
            JSON.stringify({ error: `Cannot publish yet — incomplete team sheets: ${incompleteTeams.join(', ')}.` }),
            { status: 400, headers }
          );
        }
        if (unagreedTeams.length > 0) {
          return new Response(
            JSON.stringify({ error: `Cannot publish yet — awaiting Captain/Admin agreement for: ${unagreedTeams.join(', ')}.` }),
            { status: 400, headers }
          );
        }

        const expectedSet = new Set(expectedTeams.map(t => t.toLowerCase()));
        const crossDupes = findCrossTeamDuplicates(daySheets, matchDate, expectedSet);
        if (crossDupes.length > 0) {
          const summaryText = crossDupes.map(c => `${c.playerName} (${c.teams.join(' & ')})`).join('; ');
          return new Response(
            JSON.stringify({ error: `Resolve duplicate player selection before publishing: ${summaryText}.` }),
            { status: 400, headers }
          );
        }
        const daySocialMatch = await findSelectedSocialMember(daySheets.flatMap(s => s.players || []));
        if (daySocialMatch) {
          return new Response(
            JSON.stringify({ error: `${daySocialMatch} is registered as a Social member and cannot be selected for matches.` }),
            { status: 400, headers }
          );
        }

        const pubRow = await fetchConfigRow(CONFIG_HEADING);
        const existingPubAll = parseTeamSheets(pubRow);
        let activeSheets = existingPubAll.filter(s => isTeamSheetActive(s, todayIso));

        const nowIso = new Date().toISOString();
        const publishedBatch = [];

        for (const stagedSheet of daySheets) {
          const safeTeamSlug = String(stagedSheet.team || '').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
          const pubId = `ts_${safeTeamSlug}_${matchDate}`;
          const publishedPlayers = (stagedSheet.players || [])
            .filter(p => String(p?.name || '').trim())
            .map((p, idx) => ({
              slot: idx + 1,
              name: String(p.name).trim(),
              isCaptain: Boolean(p.isCaptain),
              isWicketKeeper: Boolean(p.isWicketKeeper)
            }));
          const pubSheet = {
            id: pubId,
            team: stagedSheet.team,
            opposition: stagedSheet.opposition,
            matchDate,
            matchWeekEnd,
            venueType: stagedSheet.venueType,
            awayAddress: stagedSheet.venueType === 'Away' ? (stagedSheet.awayAddress || '') : '',
            players: publishedPlayers,
            approvedBy: stagedSheet.approvedBy || auth.userName,
            approvedByRole: stagedSheet.approvedByRole || auth.role,
            approvedAt: stagedSheet.approvedAt || nowIso,
            publishedBy: auth.userName,
            publishedByRole: auth.role,
            publishedAt: nowIso,
            updatedAt: nowIso
          };

          const existingPubIdx = activeSheets.findIndex(
            s => s.id === pubId || (String(s.team || '').toLowerCase() === String(pubSheet.team).toLowerCase() && s.matchDate === matchDate)
          );
          if (existingPubIdx !== -1) {
            activeSheets[existingPubIdx] = pubSheet;
          } else {
            activeSheets.push(pubSheet);
          }
          publishedBatch.push(pubSheet);
        }

        activeSheets = sortNewestFirst(activeSheets);
        let savedPubRow = await savePublishedConfigRow(activeSheets, pubRow);

        let pushSummary = null;
        if (body.sendPush !== false) {
          pushSummary = await dispatchMatchDayPush(publishedBatch, matchDate);
          for (const batchSheet of publishedBatch) {
            batchSheet.lastPushSummary = pushSummary;
            const sIdx = activeSheets.findIndex(s => String(s.id) === String(batchSheet.id));
            if (sIdx !== -1) activeSheets[sIdx] = batchSheet;
          }
          try {
            savedPubRow = await savePublishedConfigRow(activeSheets, savedPubRow || pubRow);
          } catch (saveSummaryErr) {
            // Non-fatal
          }
        }

        const publishedIds = new Set(daySheets.map(s => String(s.id)));
        staged.sheets = staged.sheets.filter(
          s => !(String(s.matchDate) === matchDate && (publishedIds.has(String(s.id)) || expectedSet.has(String(s.team || '').trim().toLowerCase())))
        );
        delete staged.matchDays[matchDate];
        await saveStagedConfigRow(staged, stagedRow);

        return new Response(
          JSON.stringify({
            status: 'published_day',
            matchDate,
            publishedSheets: publishedBatch,
            teamSheets: activeSheets,
            latestNotification: activeSheets[0] || null,
            staged,
            pushSummary,
            updated_at: savedPubRow?.updated_at || nowIso
          }),
          { headers }
        );
      }

      // --------------------------------------------------
      // PUBLISHED TEAM SHEETS ACTIONS
      // --------------------------------------------------
      const row = await fetchConfigRow(CONFIG_HEADING);
      const existingAll = parseTeamSheets(row);
      // Prune expired match-week entries automatically on every write
      let activeSheets = existingAll.filter(s => isTeamSheetActive(s, todayIso));

      if (action === 'notify_team') {
        const notifyId = String(body.id || '').trim();
        if (!notifyId) {
          return new Response(JSON.stringify({ error: 'Missing required team sheet id.' }), { status: 400, headers });
        }

        const targetIdx = activeSheets.findIndex(s => String(s.id) === notifyId);
        if (targetIdx === -1) {
          return new Response(JSON.stringify({ error: 'Active team sheet not found for this match week.' }), { status: 404, headers });
        }

        const targetSheet = { ...activeSheets[targetIdx] };
        const pushSummary = await dispatchTeamSheetPush(targetSheet);
        targetSheet.lastPushSummary = pushSummary;
        activeSheets[targetIdx] = targetSheet;
        activeSheets = sortNewestFirst(activeSheets);

        let updatedAt = pushSummary.sentAt;
        try {
          const savedNotifyRow = await savePublishedConfigRow(activeSheets, row);
          if (savedNotifyRow?.updated_at) updatedAt = savedNotifyRow.updated_at;
        } catch (saveErr) {
          // Secondary persistence failure must not hide push result
        }

        return new Response(
          JSON.stringify({
            status: 'notified',
            teamSheet: targetSheet,
            teamSheets: activeSheets,
            latestNotification: activeSheets[0] || null,
            pushSummary,
            updated_at: updatedAt
          }),
          { headers }
        );
      }

      if (action === 'publish_team') {
        const ts = body.teamSheet;
        if (!ts || typeof ts !== 'object') {
          return new Response(JSON.stringify({ error: 'Missing teamSheet payload.' }), { status: 400, headers });
        }

        const team = String(ts.team || '').trim();
        const opposition = String(ts.opposition || '').trim();
        const matchDate = String(ts.matchDate || '').trim();
        const venueType = String(ts.venueType || '').trim();
        const awayAddress = venueType === 'Away' ? String(ts.awayAddress || '').trim().slice(0, 300) : '';

        if (!team || team.length > 60) {
          return new Response(JSON.stringify({ error: 'Team name is required (max 60 characters).' }), {
            status: 400,
            headers
          });
        }
        if (!opposition || opposition.length > 120) {
          return new Response(JSON.stringify({ error: 'Opposition team name is required (max 120 characters).' }), {
            status: 400,
            headers
          });
        }

        const matchWeekEnd = getMatchWeekEndSundayIso(matchDate);
        if (!matchWeekEnd) {
          return new Response(JSON.stringify({ error: 'Valid matchDate (YYYY-MM-DD) is required.' }), {
            status: 400,
            headers
          });
        }
        if (todayIso > matchWeekEnd) {
          return new Response(
            JSON.stringify({ error: 'Match date is in a past match week and would immediately expire.' }),
            { status: 400, headers }
          );
        }

        if (!ALLOWED_VENUES.has(venueType)) {
          return new Response(
            JSON.stringify({ error: 'Venue must be Home - Main Pitch, Home - Hawesdown Pitch, or Away.' }),
            { status: 400, headers }
          );
        }

        const normResult = normalizePlayersArray(ts.players, { requireAll11: false, requireCaptainAndWk: true });
        if (normResult.error) {
          return new Response(JSON.stringify({ error: normResult.error }), { status: 400, headers });
        }
        const socialMatch = await findSelectedSocialMember(normResult.players);
        if (socialMatch) {
          return new Response(
            JSON.stringify({ error: `${socialMatch} is registered as a Social member and cannot be selected for matches.` }),
            { status: 400, headers }
          );
        }

        const compactPublishedPlayers = normResult.players
          .filter(p => String(p?.name || '').trim())
          .map((p, idx) => ({
            slot: idx + 1,
            name: String(p.name).trim(),
            isCaptain: Boolean(p.isCaptain),
            isWicketKeeper: Boolean(p.isWicketKeeper)
          }));

        const nowIso = new Date().toISOString();
        const safeTeamSlug = team.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
        const sheetId = ts.id
          ? String(ts.id).trim().slice(0, 80)
          : `ts_${safeTeamSlug}_${matchDate}`;

        const publishedSheet = {
          id: sheetId,
          team,
          opposition,
          matchDate,
          matchWeekEnd,
          venueType,
          awayAddress,
          players: compactPublishedPlayers,
          publishedBy: String(body.publishedBy || auth.userName || 'Club Captain').trim().slice(0, 120),
          publishedByRole: auth.role,
          publishedAt: nowIso,
          updatedAt: nowIso
        };

        const idx = activeSheets.findIndex(
          s => s.id === sheetId || (String(s.team || '').toLowerCase() === team.toLowerCase() && s.matchDate === matchDate)
        );
        if (idx !== -1) {
          activeSheets[idx] = publishedSheet;
        } else {
          activeSheets.push(publishedSheet);
        }

        activeSheets = sortNewestFirst(activeSheets);
        let savedRow = await savePublishedConfigRow(activeSheets, row);

        let pushSummary = null;
        if (body.sendPush === true) {
          pushSummary = await dispatchTeamSheetPush(publishedSheet);
          publishedSheet.lastPushSummary = pushSummary;
          const savedIdx = activeSheets.findIndex(s => String(s.id) === String(sheetId));
          if (savedIdx !== -1) {
            activeSheets[savedIdx] = publishedSheet;
          }
          try {
            savedRow = await savePublishedConfigRow(activeSheets, savedRow || row);
          } catch (saveSummaryErr) {
            // Non-fatal if secondary summary persistence hiccups
          }
        }

        return new Response(
          JSON.stringify({
            status: 'updated',
            teamSheet: publishedSheet,
            teamSheets: activeSheets,
            latestNotification: activeSheets[0] || null,
            pushSummary,
            updated_at: savedRow?.updated_at || nowIso
          }),
          { headers }
        );
      }

      // delete_team
      const targetId = String(body.id || '').trim();
      if (!targetId) {
        return new Response(JSON.stringify({ error: 'Missing required team sheet id.' }), { status: 400, headers });
      }

      activeSheets = sortNewestFirst(activeSheets.filter(s => String(s.id) !== targetId));
      const savedRow = await savePublishedConfigRow(activeSheets, row);

      return new Response(
        JSON.stringify({
          status: 'updated',
          teamSheets: activeSheets,
          latestNotification: activeSheets[0] || null,
          updated_at: savedRow?.updated_at || new Date().toISOString()
        }),
        { headers }
      );
    } catch (err) {
      if (err && err.isConflict && attempt < MAX_RETRIES - 1) {
        await new Promise(r => setTimeout(r, 40 + Math.floor(Math.random() * 80) * (attempt + 1)));
        continue;
      }
      if (err && err.isConflict) {
        return new Response(
          JSON.stringify({ error: 'Not saved — someone else updated team sheets at the same moment. Please try again.' }),
          { status: 409, headers }
        );
      }
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
    } // end retry loop
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
