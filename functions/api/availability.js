// Cloudflare Pages Serverless Function for Central Squad Availability Synchronization
// Stores player availability choices & notes in a dedicated Supabase config row so Captains and Admins see updates across all devices.

import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

export async function onRequest(context) {
  const { request, env } = context;
  const supa = getSupaConfig(env);
  const SUPABASE_URL = supa.url;
  const SUPABASE_ANON_KEY = supa.dbKey;
  const CONFIG_HEADING = '__owcc_squad_availability__';
  const ALLOWED_STATUSES = new Set(['available', 'unavailable', 'maybe', 'unset']);

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': getCorsOrigin(request),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  /**
   * Fetch the singleton system row storing the central squad availability map.
   */
  async function fetchConfigRow() {
    const resp = await fetch(
      `${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}&order=created_at.asc&limit=1&select=id,season,result,commentary,status,updated_at`,
      {
        headers: getDbHeaders(supa)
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
   * Safely parse availability map object from config row commentary JSON.
   */
  function parseAvailability(row) {
    if (!row || !row.commentary) return {};
    try {
      const parsed = JSON.parse(row.commentary);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch (e) {
      // Malformed JSON falls back cleanly to empty map
    }
    return {};
  }

  /**
   * Validate and merge a single availability entry into the map in-place.
   */
  function applyEntryMerge(map, entry, defaultUpdatedBy) {
    const rawPlayerId = entry?.playerId;
    const rawMatchId = entry?.matchId;
    const playerId = rawPlayerId !== undefined && rawPlayerId !== null ? String(rawPlayerId).trim() : '';
    const matchId = rawMatchId !== undefined && rawMatchId !== null ? String(rawMatchId).trim() : '';
    const status = String(entry?.status || '').trim();

    if (!playerId || !matchId || playerId.length > 64 || matchId.length > 64) {
      throw new Error('Invalid or missing playerId or matchId (max 64 chars).');
    }
    if (!ALLOWED_STATUSES.has(status)) {
      throw new Error(`Invalid availability status: ${status}`);
    }

    const note = String(entry?.note || '').slice(0, 500);
    const key = `${playerId}_${matchId}`;

    if (status === 'unset' && !note.trim()) {
      delete map[key];
      return;
    }

    map[key] = {
      status,
      note,
      playerId,
      matchId,
      matchDate: String(entry?.matchDate || '').slice(0, 32),
      updatedAt: new Date().toISOString(),
      updatedBy: String(entry?.updatedBy || defaultUpdatedBy || '').slice(0, 120)
    };
  }

  /**
   * Persist updated availability map to Supabase (PATCH existing row, or POST pending then PATCH to config).
   */
  async function saveConfigRow(availMap, existingRow) {
    const serialized = JSON.stringify(availMap);
    const countStr = String(Object.keys(availMap).length);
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
            result: countStr,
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

    // Create initial row with status='pending' to satisfy INSERT RLS policy, then mark status='config'
    const postResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({
        heading: CONFIG_HEADING,
        team: 'All Teams',
        opposition: 'Availability Calendar',
        match_date: '2026-01-01',
        season: 2027,
        venue: 'Hayes Hill',
        result: countStr,
        scores_summary: 'Squad Availability Sync',
        commentary: serialized,
        author_name: 'OWCC System',
        author_email: 'system@owfc.co.uk',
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
          body: JSON.stringify({
            status: 'config',
            updated_at: nowIso
          })
        }
      );
      if (statusPatchResp.ok) {
        const patched = await statusPatchResp.json();
        if (Array.isArray(patched) && patched[0]) return patched[0];
      }
    }

    return created || { updated_at: nowIso };
  }

  function sanitizeAvailabilityForCaller(map, auth) {
    const isCaptainOrAdmin = auth?.role === 'captain' || auth?.role === 'admin';
    if (isCaptainOrAdmin) return map;
    const callerId = String(auth?.user?.id || '').trim();
    const out = {};
    for (const [k, rec] of Object.entries(map || {})) {
      if (!rec || typeof rec !== 'object') continue;
      const isMine = (callerId && rec.updatedByUserId === callerId) || (callerId && String(rec.playerId || '') === callerId);
      if (isMine) {
        out[k] = rec;
      } else {
        out[k] = {
          status: rec.status,
          playerId: rec.playerId,
          matchId: rec.matchId,
          matchDate: rec.matchDate,
          updatedAt: rec.updatedAt
        };
      }
    }
    return out;
  }

  // GET: Fetch live central squad availability across all devices (authenticated members only)
  if (request.method === 'GET') {
    const auth = await verifyRoleRequest(request, env, 'member');
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: auth.error || 'Authentication required.' }), {
        status: auth.status || 401,
        headers
      });
    }
    try {
      const row = await fetchConfigRow();
      const availability = sanitizeAvailabilityForCaller(parseAvailability(row), auth);
      let signedUpCountsByTeam = null;
      if (auth.role === 'captain' || auth.role === 'admin') {
        try {
          const profResp = await fetch(
            `${SUPABASE_URL}/rest/v1/profiles?approved=eq.true&select=primary_team`,
            { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
          );
          if (profResp.ok) {
            const profRows = await profResp.json();
            signedUpCountsByTeam = {};
            for (const p of (Array.isArray(profRows) ? profRows : [])) {
              const t = String(p?.primary_team || '').trim() || 'Unassigned';
              signedUpCountsByTeam[t] = (signedUpCountsByTeam[t] || 0) + 1;
            }
          }
        } catch (e) {}
      }
      return new Response(
        JSON.stringify({
          status: 'ok',
          availability,
          signedUpCountsByTeam,
          count: Object.keys(availability).length,
          updated_at: row ? row.updated_at : null
        }),
        { headers }
      );
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  // POST: Apply granular merge updates to central squad availability (authenticated members only)
  if (request.method === 'POST') {
    const auth = await verifyRoleRequest(request, env, 'member');
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: auth.error || 'Authentication required.' }), {
        status: auth.status || 401,
        headers
      });
    }
    let body;
    try {
      const rawText = await request.text();
      if (rawText.length > 102400) {
        return new Response(JSON.stringify({ error: 'Payload too large (max 100 KB).' }), { status: 413, headers });
      }
      body = JSON.parse(rawText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), { status: 400, headers });
    }

    const action = body?.action;
    if (!action || !['set_entry', 'bulk_set', 'clear_player'].includes(action)) {
      return new Response(JSON.stringify({ error: 'Invalid or missing action.' }), { status: 400, headers });
    }

    try {
      const isCaptainOrAdmin = auth.role === 'captain' || auth.role === 'admin';
      const callerId = String(auth.user?.id || '').trim();
      const callerEmail = String(auth.user?.email || '').trim().toLowerCase();
      const defaultUpdatedBy = String(callerEmail || callerId).slice(0, 120);

      let callerProfileName = '';
      if (!isCaptainOrAdmin && callerId) {
        try {
          const profResp = await fetch(
            `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(callerId)}&select=full_name`,
            {
              headers: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
              }
            }
          );
          if (profResp.ok) {
            const profRows = await profResp.json();
            callerProfileName = String(profRows?.[0]?.full_name || '').trim().toLowerCase();
          }
        } catch (e) {}
      }

      const MAX_RETRIES = 5;
      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        const row = await fetchConfigRow();
        const currentMap = parseAvailability(row);

      let rosterMapPromise = null;
      async function getServerRosterMap() {
        if (rosterMapPromise) return rosterMapPromise;
        rosterMapPromise = (async () => {
          const map = new Map();
          try {
            const assetUrl = new URL('/availability-data.js', request.url);
            const r = env.ASSETS && typeof env.ASSETS.fetch === 'function'
              ? await env.ASSETS.fetch(assetUrl)
              : await fetch(assetUrl.toString(), { cf: { cacheTtl: 300 } });
            if (r.ok) {
              const js = await r.text();
              const re = /"id"\s*:\s*(?:"([^"]+)"|(\d+))\s*,\s*"name"\s*:\s*"([^"]+)"/g;
              let m;
              while ((m = re.exec(js)) !== null) {
                const idVal = m[1] || m[2];
                const nameVal = m[3];
                if (idVal && nameVal) {
                  map.set(String(idVal), nameVal.trim().toLowerCase());
                }
              }
            }
          } catch (e) {}
          try {
            const sr = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_squad_roster__&order=created_at.asc&limit=1&select=commentary`, {
              headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` }
            });
            if (sr.ok) {
              const rows = await sr.json();
              const parsed = rows?.[0]?.commentary ? JSON.parse(rows[0].commentary) : null;
              for (const p of (parsed?.added || [])) {
                if (p?.id && p?.name) map.set(String(p.id), String(p.name).trim().toLowerCase());
              }
            }
          } catch (e) {}
          return map;
        })();
        return rosterMapPromise;
      }

      const legacyCaptainCache = new Map();
      async function isLegacyCaptainOwner(ownerId) {
        const oid = String(ownerId || '').trim();
        if (!oid) return false;
        if (legacyCaptainCache.has(oid)) return legacyCaptainCache.get(oid);
        let isCap = false;
        try {
          const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(oid)}&limit=1&select=role`,
            { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
          );
          if (resp.ok) {
            const rows = await resp.json();
            const role = String(rows?.[0]?.role || '').toLowerCase();
            isCap = role === 'captain' || role === 'admin';
          }
        } catch (e) {}
        legacyCaptainCache.set(oid, isCap);
        return isCap;
      }

      async function assertCanModifyPlayer(playerId, matchId) {
        if (isCaptainOrAdmin) return;
        const pid = String(playerId || '').trim();
        if (pid === callerId || pid === `member_${callerId}`) return;

        const rosterMap = await getServerRosterMap();
        const serverPlayerName = rosterMap.get(pid) || '';
        const matchesRosterName = Boolean(callerProfileName && serverPlayerName && callerProfileName === serverPlayerName);

        const key = matchId ? `${pid}_${String(matchId).trim()}` : '';
        const existingOwner = key ? currentMap[key]?.updatedByUserId : null;
        if (existingOwner) {
          if (existingOwner !== callerId) {
            if (matchesRosterName && await isLegacyCaptainOwner(existingOwner)) {
              delete currentMap[key].updatedByUserId;
            } else {
              throw new Error('Forbidden: You can only update your own availability.');
            }
          } else {
            return;
          }
        }

        // Check if any existing entry for this playerId is already owned by someone else
        const prefix = `${pid}_`;
        let anyOwnedByCaller = false;
        for (const k of Object.keys(currentMap)) {
          const owner = currentMap[k]?.updatedByUserId;
          if (k.startsWith(prefix) && owner) {
            if (owner !== callerId) {
              if (matchesRosterName && await isLegacyCaptainOwner(owner)) {
                delete currentMap[k].updatedByUserId;
              } else {
                throw new Error('Forbidden: You can only update your own availability.');
              }
            } else {
              anyOwnedByCaller = true;
            }
          }
        }
        if (anyOwnedByCaller) return;

        // First-ever save for an unowned roster ID (or reclaimed legacy captain entry): verify official name from server roster
        if (matchesRosterName) {
          return;
        }
        throw new Error('Forbidden: You can only update your own availability.');
      }

      if (action === 'set_entry') {
        if (!isCaptainOrAdmin && auth.role === 'social') {
          return new Response(
            JSON.stringify({ error: 'Social members cannot mark match availability for selection.' }),
            { status: 403, headers }
          );
        }
        try {
          await assertCanModifyPlayer(body?.playerId, body?.matchId);
          const k = `${String(body?.playerId || '').trim()}_${String(body?.matchId || '').trim()}`;
          const prevOwner = currentMap[k]?.updatedByUserId;
          const safeEntry = isCaptainOrAdmin ? body : { ...body, updatedBy: defaultUpdatedBy };
          applyEntryMerge(currentMap, safeEntry, defaultUpdatedBy);
          if (currentMap[k]) {
            currentMap[k].updatedByUserId = prevOwner || (isCaptainOrAdmin ? undefined : callerId);
          }
        } catch (validationErr) {
          const code = validationErr.message.startsWith('Forbidden:') ? 403 : 400;
          return new Response(JSON.stringify({ error: validationErr.message }), { status: code, headers });
        }
      } else if (action === 'bulk_set') {
        if (!isCaptainOrAdmin && auth.role === 'social') {
          return new Response(
            JSON.stringify({ error: 'Social members cannot mark match availability for selection.' }),
            { status: 403, headers }
          );
        }
        if (!Array.isArray(body.entries) || body.entries.length > 200) {
          return new Response(
            JSON.stringify({ error: 'entries must be an array of at most 200 items.' }),
            { status: 400, headers }
          );
        }
        const distinctPlayers = new Set(body.entries.map(e => String(e?.playerId || '').trim()).filter(Boolean));
        if (!isCaptainOrAdmin && distinctPlayers.size > 1) {
          return new Response(
            JSON.stringify({ error: 'Forbidden: Only captains or admins can bulk-update multiple players.' }),
            { status: 403, headers }
          );
        }
        try {
          for (const entry of body.entries) {
            await assertCanModifyPlayer(entry?.playerId, entry?.matchId);
            const k = `${String(entry?.playerId || '').trim()}_${String(entry?.matchId || '').trim()}`;
            const prevOwner = currentMap[k]?.updatedByUserId;
            const safeEntry = isCaptainOrAdmin ? entry : { ...entry, updatedBy: defaultUpdatedBy };
            applyEntryMerge(currentMap, safeEntry, defaultUpdatedBy);
            if (currentMap[k]) {
              currentMap[k].updatedByUserId = prevOwner || (isCaptainOrAdmin ? undefined : callerId);
            }
          }
        } catch (validationErr) {
          const code = validationErr.message.startsWith('Forbidden:') ? 403 : 400;
          return new Response(JSON.stringify({ error: validationErr.message }), { status: code, headers });
        }
      } else if (action === 'clear_player') {
        const rawPlayerId = body?.playerId;
        const playerId = rawPlayerId !== undefined && rawPlayerId !== null ? String(rawPlayerId).trim() : '';
        if (!playerId) {
          return new Response(JSON.stringify({ error: 'Missing required playerId.' }), { status: 400, headers });
        }
        if (!isCaptainOrAdmin) {
          try {
            await assertCanModifyPlayer(playerId, null);
            const prefix = `${playerId}_`;
            for (const k of Object.keys(currentMap)) {
              if (k.startsWith(prefix) && currentMap[k]?.updatedByUserId && currentMap[k].updatedByUserId !== callerId) {
                throw new Error('Forbidden: You can only clear your own availability.');
              }
            }
          } catch (permErr) {
            return new Response(JSON.stringify({ error: permErr.message }), { status: 403, headers });
          }
        }
        if (Array.isArray(body.matchIds) && body.matchIds.length > 0) {
          for (const mId of body.matchIds) {
            delete currentMap[`${playerId}_${String(mId).trim()}`];
          }
        } else {
          const prefix = `${playerId}_`;
          for (const k of Object.keys(currentMap)) {
            if (k.startsWith(prefix)) {
              delete currentMap[k];
            }
          }
        }
      }

      let savedRow;
      try {
        savedRow = await saveConfigRow(currentMap, row);
      } catch (saveErr) {
        if (saveErr && saveErr.isConflict && attempt < MAX_RETRIES - 1) {
          await new Promise(r => setTimeout(r, 40 + Math.floor(Math.random() * 80) * (attempt + 1)));
          continue;
        }
        if (saveErr && saveErr.isConflict) {
          return new Response(
            JSON.stringify({ error: 'Not saved — another update happened at the same time. Please try again.' }),
            { status: 409, headers }
          );
        }
        throw saveErr;
      }

      const safeMap = sanitizeAvailabilityForCaller(currentMap, auth);
      return new Response(
        JSON.stringify({
          status: 'updated',
          availability: safeMap,
          count: Object.keys(safeMap).length,
          updated_at: savedRow?.updated_at || new Date().toISOString()
        }),
        { headers }
      );
      } // end retry loop
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
