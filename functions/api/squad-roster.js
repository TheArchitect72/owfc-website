import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Central Squad Roster Synchronization
// Persists admin additions, removals, and resets in Supabase so all Captains and Admins share the same roster.

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || 'https://wszkaxqvqmatekycznga.supabase.co';
  const supa = getSupaConfig(env);
  const SUPABASE_ANON_KEY = supa.dbKey;
  const CONFIG_HEADING = '__owcc_squad_roster__';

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
   * Verify caller is a club administrator via shared verifyRoleRequest.
   */
  async function verifyAdminRequest(req) {
    const res = await verifyRoleRequest(req, env, 'admin');
    return {
      authorized: res.authorized,
      userId: res.user?.id || null
    };
  }

  /**
   * Fetch the singleton system row storing squad roster delta changes.
   */
  async function fetchConfigRow() {
    const resp = await fetch(
      `${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}&order=created_at.asc&limit=1&select=id,commentary,status,updated_at`,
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
   * Parse { added, removedIds } safely from config row commentary JSON.
   */
  function parseRosterDelta(row) {
    const fallback = { added: [], removedIds: [] };
    if (!row || !row.commentary) return fallback;
    try {
      const parsed = JSON.parse(row.commentary);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          added: Array.isArray(parsed.added) ? parsed.added : [],
          removedIds: Array.isArray(parsed.removedIds) ? parsed.removedIds.map(String) : []
        };
      }
    } catch (e) {}
    return fallback;
  }

  /**
   * Save roster delta back to Supabase (PATCH existing row, or POST pending then PATCH config).
   */
  async function saveConfigRow(delta, existingRow) {
    const serialized = JSON.stringify(delta);
    const countStr = String(delta.added.length + delta.removedIds.length);
    const nowIso = new Date().toISOString();

    if (existingRow && existingRow.id) {
      const patchResp = await fetch(
        `${SUPABASE_URL}/rest/v1/match_reports?id=eq.${encodeURIComponent(existingRow.id)}`,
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
        heading: CONFIG_HEADING,
        team: 'All Teams',
        opposition: 'Squad Roster',
        match_date: '2026-01-01',
        season: 2027,
        venue: 'Hayes Hill',
        result: countStr,
        scores_summary: 'Squad Roster Delta Sync',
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

  // GET: Squad roster deltas (authenticated members only)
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
      const delta = parseRosterDelta(row);
      return new Response(
        JSON.stringify({
          status: 'ok',
          added: delta.added,
          removedIds: delta.removedIds,
          updated_at: row ? row.updated_at : null
        }),
        { headers }
      );
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  // POST: Admin-only mutations (add_player, remove_player, reset_roster)
  if (request.method === 'POST') {
    const auth = await verifyAdminRequest(request);
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Club Admin credentials required.' }), {
        status: 401,
        headers
      });
    }

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), { status: 400, headers });
    }

    const action = body?.action;
    if (!action || !['add_player', 'remove_player', 'reset_roster'].includes(action)) {
      return new Response(JSON.stringify({ error: 'Invalid or missing action.' }), { status: 400, headers });
    }

    try {
      const row = await fetchConfigRow();
      const delta = parseRosterDelta(row);

      if (action === 'add_player') {
        const p = body.player;
        const name = String(p?.name || '').trim();
        const primaryTeam = String(p?.primaryTeam || '').trim();
        if (!p || typeof p !== 'object' || !name || name.length > 120 || !primaryTeam || primaryTeam.length > 60) {
          return new Response(
            JSON.stringify({ error: 'Invalid player object (valid name <= 120 chars and primaryTeam <= 60 chars required).' }),
            { status: 400, headers }
          );
        }

        const rawId = p.id !== undefined && p.id !== null && String(p.id).trim() !== '' ? p.id : Date.now();
        const normalizedId = Number.isFinite(Number(rawId)) && String(rawId).trim() !== '' ? Number(rawId) : String(rawId).trim();
        const idStr = String(normalizedId);

        const normalizedPlayer = {
          id: normalizedId,
          name,
          primaryTeam,
          teams: { [primaryTeam]: 1 },
          totalGames: Number(p.totalGames) || 1,
          teamMatches: Number(p.teamMatches) || 1,
          isCaptain: Boolean(p.isCaptain),
          isWicketKeeper: Boolean(p.isWicketKeeper)
        };

        delta.removedIds = delta.removedIds.filter(id => String(id) !== idStr);
        const existingIdx = delta.added.findIndex(x => String(x.id) === idStr);
        if (existingIdx !== -1) {
          delta.added[existingIdx] = normalizedPlayer;
        } else {
          delta.added.push(normalizedPlayer);
        }
      } else if (action === 'remove_player') {
        const rawPlayerId = body.playerId;
        const playerId = rawPlayerId !== undefined && rawPlayerId !== null ? String(rawPlayerId).trim() : '';
        if (!playerId) {
          return new Response(JSON.stringify({ error: 'Missing required playerId.' }), { status: 400, headers });
        }
        delta.added = delta.added.filter(x => String(x.id) !== playerId);
        if (!delta.removedIds.includes(playerId)) {
          delta.removedIds.push(playerId);
        }
      } else if (action === 'reset_roster') {
        delta.added = [];
        delta.removedIds = [];
      }

      const savedRow = await saveConfigRow(delta, row);
      return new Response(
        JSON.stringify({
          status: 'updated',
          added: delta.added,
          removedIds: delta.removedIds,
          updated_at: savedRow?.updated_at || new Date().toISOString()
        }),
        { headers }
      );
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
