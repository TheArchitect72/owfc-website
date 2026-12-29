import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Synchronizing Junior Fantasy League Teams & Leaderboard (U9 - U17)
// Ensures that all junior fantasy team names, manager squads, and points are centrally stored and visible to everyone

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || 'https://wszkaxqvqmatekycznga.supabase.co';
  const supa = getSupaConfig(env);
  const SUPABASE_ANON_KEY = supa.dbKey;
  const CONFIG_HEADING = '__owcc_junior_teams_config__';

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': getCorsOrigin(request),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers });
  }

  // Helper to fetch current config row from Supabase (throws on HTTP error so a failed read never wipes the league)
  async function fetchConfigRow() {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}&select=id,season,result,commentary,updated_at`, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
      }
    });
    if (!resp.ok) {
      throw new Error(`Failed to read junior teams config (${resp.status})`);
    }
    const rows = await resp.json();
    if (rows && rows.length > 0) return rows[0];
    return null;
  }

  // Helper to patch updated commentary & result to Supabase, or insert if row missing
  async function saveConfigRow(updatedTeams, gw = null, season = null) {
    const existing = await fetchConfigRow();
    const payload = {
      commentary: typeof updatedTeams === 'string' ? updatedTeams : JSON.stringify(updatedTeams)
    };
    if (gw !== null) payload.result = String(gw);
    if (season !== null) payload.season = parseInt(season, 10);

    if (existing) {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}`, {
        method: 'PATCH',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify(payload)
      });
      if (resp.ok) {
        const updated = await resp.json();
        return updated[0] || null;
      }
    } else {
      payload.heading = CONFIG_HEADING;
      if (!payload.season) payload.season = 2024;
      if (!payload.result) payload.result = '0';
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify(payload)
      });
      if (resp.ok) {
        const created = await resp.json();
        return created[0] || null;
      }
    }
    return null;
  }

  // Strip private managerEmail and any legacy PIN before returning teams publicly
  function sanitizeTeamForPublic(t) {
    if (!t || typeof t !== 'object') return t;
    const { managerEmail, email, pin, managerPin, ...safe } = t;
    return safe;
  }

  // GET: Fetch live shared junior fantasy teams & scores across all devices
  if (request.method === 'GET') {
    try {
      const row = await fetchConfigRow();
      let teams = [];
      if (row && row.commentary) {
        try {
          teams = JSON.parse(row.commentary);
          if (!Array.isArray(teams)) teams = [];
        } catch (e) {
          teams = [];
        }
      }

      return new Response(JSON.stringify({
        status: 'ok',
        teams: teams.map(sanitizeTeamForPublic),
        season: row ? (parseInt(row.season, 10) || 2024) : 2024,
        gameweek: row ? (parseInt(row.result, 10) || 0) : 0,
        updated_at: row ? row.updated_at : new Date().toISOString()
      }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message, teams: [] }), { status: 500, headers });
    }
  }

  // POST: Create, update, or broadcast junior teams & leaderboard scores (authenticated)
  if (request.method === 'POST') {
    const auth = await verifyRoleRequest(request, env, 'member');
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: auth.error || 'Authentication required.' }), {
        status: auth.status || 401,
        headers
      });
    }

    try {
      const body = await request.json();
      const action = body.action || 'sync_all_teams';
      const isAdmin = auth.role === 'admin';
      const callerEmail = String(auth.user?.email || '').trim().toLowerCase();

      if ((action === 'reset_all' || action === 'sync_all_teams' || body.gameweek !== undefined || body.season !== undefined) && !isAdmin) {
        return new Response(JSON.stringify({ error: 'Admin access required for league-wide sync, season, or reset actions.' }), {
          status: 403,
          headers
        });
      }

      const row = await fetchConfigRow();
      let currentTeams = [];
      if (row && row.commentary) {
        try {
          currentTeams = JSON.parse(row.commentary);
          if (!Array.isArray(currentTeams)) currentTeams = [];
        } catch (e) {
          currentTeams = [];
        }
      }

      if (action === 'upsert_team' && body.team) {
        const incoming = body.team && typeof body.team === 'object' ? body.team : {};
        const targetEmail = isAdmin ? String(incoming.managerEmail || callerEmail).toLowerCase().trim() : callerEmail;
        const idx = currentTeams.findIndex(t =>
          (incoming.id && t.id === incoming.id) ||
          (targetEmail && t.managerEmail && t.managerEmail.toLowerCase().trim() === targetEmail)
        );
        const ALLOWED_JUNIOR_FIELDS = isAdmin
          ? ['name', 'managerName', 'startingXI', 'reserves', 'purchasePrices', 'captainId', 'wicketKeeperId', 'chip', 'wildcardUsed', 'wildcardActive', 'tripleCaptainUsed', 'tripleCaptainActive', 'freeTransfersAvailable', 'weeklyTransfersUsed', 'extraTransferPenalty']
          : ['name', 'managerName', 'startingXI', 'reserves', 'captainId', 'wicketKeeperId', 'chip'];
        const safeFields = {};
        for (const key of ALLOWED_JUNIOR_FIELDS) {
          if (incoming[key] !== undefined) safeFields[key] = incoming[key];
        }
        if (safeFields.name !== undefined) safeFields.name = String(safeFields.name).slice(0, 80);
        if (safeFields.managerName !== undefined) safeFields.managerName = String(safeFields.managerName).slice(0, 80);

        if (idx !== -1) {
          const existing = currentTeams[idx];
          const existingOwner = String(existing.managerEmail || '').toLowerCase().trim();
          if (!isAdmin && existingOwner !== callerEmail) {
            return new Response(JSON.stringify({ error: 'You can only edit your own fantasy team.' }), { status: 403, headers });
          }
          const preservedId = existing.id || ('jt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12));
          currentTeams[idx] = {
            ...existing,
            ...safeFields,
            ...(isAdmin && incoming.points !== undefined ? { points: Number(incoming.points) || 0 } : {}),
            ...(isAdmin && incoming.gwPoints !== undefined ? { gwPoints: Number(incoming.gwPoints) || 0 } : {}),
            id: preservedId,
            managerEmail: targetEmail || existingOwner
          };
        } else {
          currentTeams.push({
            ...safeFields,
            id: 'jt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
            managerEmail: targetEmail,
            points: isAdmin ? (Number(incoming.points) || 0) : 0,
            gwPoints: isAdmin ? (Number(incoming.gwPoints) || 0) : 0
          });
        }
      } else if (action === 'delete_team' && body.teamId) {
        const target = currentTeams.find(t => t.id === body.teamId);
        if (target && !isAdmin && String(target.managerEmail || '').toLowerCase().trim() !== callerEmail) {
          return new Response(JSON.stringify({ error: 'You can only delete your own fantasy team.' }), { status: 403, headers });
        }
        currentTeams = currentTeams.filter(t => t.id !== body.teamId);
      } else if (action === 'reset_all') {
        currentTeams = [];
      } else if (action === 'sync_all_teams' && Array.isArray(body.teams)) {
        const existingById = new Map(currentTeams.filter(t => t && t.id).map(t => [t.id, t]));
        const existingByName = new Map(currentTeams.filter(t => t && t.name).map(t => [String(t.name).toLowerCase().trim(), t]));
        currentTeams = body.teams.map(t => {
          const prev = (t?.id && existingById.get(t.id)) || (t?.name && existingByName.get(String(t.name).toLowerCase().trim())) || null;
          return {
            ...t,
            id: (t && typeof t.id === 'string' && /^[a-zA-Z0-9_-]{3,40}$/.test(t.id))
              ? t.id
              : ('jt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12)),
            ...(prev?.managerEmail && !t?.managerEmail ? { managerEmail: prev.managerEmail } : {})
          };
        });
      }

      const updatedRow = await saveConfigRow(currentTeams, body.gameweek !== undefined ? body.gameweek : null, body.season !== undefined ? body.season : null);

      return new Response(JSON.stringify({
        status: 'updated',
        teams: currentTeams.map(sanitizeTeamForPublic),
        season: updatedRow ? updatedRow.season : body.season,
        gameweek: updatedRow ? updatedRow.result : body.gameweek,
        updated_at: updatedRow?.updated_at || new Date().toISOString()
      }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
