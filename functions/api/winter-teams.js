import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Synchronizing Winter Fantasy League Teams & Leaderboard
// Ensures that all team names, player rosters, and scores submitted by everyone are live on the leaderboard across all devices

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || 'https://wszkaxqvqmatekycznga.supabase.co';
  const supa = getSupaConfig(env);
  const SUPABASE_ANON_KEY = supa.dbKey;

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
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_winter_teams_config__&select=id,season,result,commentary,updated_at`, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
      }
    });
    if (!resp.ok) {
      throw new Error(`Failed to read winter teams config (${resp.status})`);
    }
    const rows = await resp.json();
    if (rows && rows.length > 0) return rows[0];
    return null;
  }

  // Helper to patch updated commentary & result to Supabase
  async function patchConfigRow(updatedTeams, gw = null, season = null) {
    const body = {
      commentary: typeof updatedTeams === 'string' ? updatedTeams : JSON.stringify(updatedTeams)
    };
    if (gw !== null) body.result = String(gw);
    if (season !== null) body.season = parseInt(season, 10);

    const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_winter_teams_config__`, {
      method: 'PATCH',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify(body)
    });

    if (resp.ok) {
      const updated = await resp.json();
      return updated[0] || null;
    }
    return null;
  }

  // Strip private managerEmail before returning teams publicly
  function sanitizeTeamForPublic(t) {
    if (!t || typeof t !== 'object') return t;
    const { managerEmail, email, ...safe } = t;
    return safe;
  }

  // GET: Fetch live shared teams & scores across all devices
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

  // POST: Create, update, or broadcast teams & leaderboard scores (authenticated)
  if (request.method === 'POST') {
    const auth = await verifyRoleRequest(request, env, 'member');
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: auth.error || 'Authentication required.' }), {
        status: auth.status || 401,
        headers
      });
    }

    try {
      const rawText = await request.text();
      if (rawText.length > 102400) {
        return new Response(JSON.stringify({ error: 'Payload too large (max 100 KB).' }), { status: 413, headers });
      }
      const body = JSON.parse(rawText);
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
        const ALLOWED_TEAM_FIELDS = isAdmin
          ? [
              'name', 'manager', 'startingXI', 'reserves', 'bench', 'squad', 'players',
              'captainId', 'viceCaptainId', 'wkId', 'wicketKeeperId', 'reserveBatsmanId', 'reserveBowlerId',
              'history', 'purchasePrices', 'chip', 'wildcardUsed', 'wildcardActive', 'tripleCaptainUsed',
              'tripleCaptainActive', 'freeTransfersAvailable', 'weeklyTransfersUsed', 'transfersRemaining',
              'extraTransferPenalty', 'transferPenalties', 'realizedProfit', 'budgetRemaining', 'formation'
            ]
          : [
              'name', 'manager', 'startingXI', 'reserves', 'bench', 'squad', 'players',
              'captainId', 'viceCaptainId', 'wkId', 'wicketKeeperId', 'reserveBatsmanId', 'reserveBowlerId',
              'chip', 'formation'
            ];
        const safeFields = {};
        for (const key of ALLOWED_TEAM_FIELDS) {
          if (incoming[key] !== undefined) safeFields[key] = incoming[key];
        }
        if (safeFields.name !== undefined) safeFields.name = String(safeFields.name).slice(0, 80);
        if (safeFields.manager !== undefined) safeFields.manager = String(safeFields.manager).slice(0, 80);
        const sanitizePlayerList = (arr, maxLen) => {
          if (!Array.isArray(arr)) return [];
          const ROLES = new Set(['BAT', 'BOWL', 'AR', 'ALL', 'WK']);
          return arr.slice(0, maxLen).map(p => {
            if (!p || typeof p !== 'object') return { id: String(p || '').slice(0, 32) };
            const r = String(p.fantasyRole || p.role || 'BAT').toUpperCase().trim();
            return {
              id: typeof p.id === 'number' ? p.id : String(p.id || '').slice(0, 32),
              name: String(p.name || '').slice(0, 60),
              fantasyRole: ROLES.has(r) ? r : 'BAT',
              role: ROLES.has(r) ? r : 'BAT',
              price: Number(p.price) || 5.0,
              buyPrice: Number(p.buyPrice || p.price) || 5.0,
              primaryTeam: String(p.primaryTeam || '1st XI').slice(0, 30)
            };
          });
        };
        if (safeFields.startingXI !== undefined) {
          if (!isAdmin && Array.isArray(safeFields.startingXI) && safeFields.startingXI.length > 11) {
            return new Response(JSON.stringify({ error: 'Starting XI cannot exceed 11 players.' }), { status: 400, headers });
          }
          safeFields.startingXI = sanitizePlayerList(safeFields.startingXI, 11);
        }
        if (safeFields.reserves !== undefined) {
          if (!isAdmin && Array.isArray(safeFields.reserves) && safeFields.reserves.length > 4) {
            return new Response(JSON.stringify({ error: 'Reserves cannot exceed 4 players.' }), { status: 400, headers });
          }
          safeFields.reserves = sanitizePlayerList(safeFields.reserves, 4);
        }
        if (safeFields.players !== undefined) safeFields.players = sanitizePlayerList(safeFields.players, 15);
        if (safeFields.bench !== undefined) safeFields.bench = sanitizePlayerList(safeFields.bench, 4);
        if (safeFields.squad !== undefined) safeFields.squad = sanitizePlayerList(safeFields.squad, 15);

        if (!isAdmin) {
          const checkList = [
            ...(safeFields.startingXI || []),
            ...(safeFields.reserves || [])
          ];
          const seenIds = new Set();
          for (const p of checkList) {
            const pid = String(p.id || '').trim();
            if (!pid || seenIds.has(pid)) {
              return new Response(JSON.stringify({ error: 'Duplicate or invalid player ID in squad.' }), { status: 400, headers });
            }
            seenIds.add(pid);
            if (p.price < 3.0 || p.price > 25.0 || p.buyPrice < 3.0 || p.buyPrice > 25.0) {
              return new Response(JSON.stringify({ error: 'Invalid player price in squad.' }), { status: 400, headers });
            }
          }
          if ((safeFields.startingXI && safeFields.startingXI.length !== 11) || (safeFields.reserves && safeFields.reserves.length !== 4)) {
            return new Response(JSON.stringify({ error: 'Full 15-player squad required (11 Starting XI + 4 Reserves).' }), { status: 400, headers });
          }
          const squadCost = checkList.reduce((sum, p) => sum + (Number(p.buyPrice || p.price) || 0), 0);
          const existingProfit = idx !== -1 ? Math.max(0, Number(currentTeams[idx]?.realizedProfit) || 0) : 0;
          if (squadCost > 100.0 + existingProfit + 0.01) {
            return new Response(JSON.stringify({ error: '15-player squad exceeds available budget.' }), { status: 400, headers });
          }
        }

        if (idx !== -1) {
          const existing = currentTeams[idx];
          const existingOwner = String(existing.managerEmail || '').toLowerCase().trim();
          if (!isAdmin && existingOwner !== callerEmail) {
            return new Response(JSON.stringify({ error: 'You can only edit your own fantasy team.' }), { status: 403, headers });
          }
          const preservedId = existing.id || ('wt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12));
          currentTeams[idx] = {
            ...existing,
            ...safeFields,
            ...(isAdmin && incoming.totalPoints !== undefined ? { totalPoints: Number(incoming.totalPoints) || 0 } : {}),
            ...(isAdmin && incoming.gwPoints !== undefined ? { gwPoints: Number(incoming.gwPoints) || 0 } : {}),
            ...(isAdmin && incoming.gwHistory !== undefined ? { gwHistory: incoming.gwHistory } : {}),
            id: preservedId,
            managerEmail: targetEmail || existingOwner
          };
        } else {
          currentTeams.push({
            ...safeFields,
            id: 'wt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
            managerEmail: targetEmail,
            totalPoints: isAdmin ? (Number(incoming.totalPoints) || 0) : 0,
            gwPoints: isAdmin ? (Number(incoming.gwPoints) || 0) : 0,
            gwHistory: (isAdmin && incoming.gwHistory) ? incoming.gwHistory : {}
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
              : ('wt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12)),
            ...(prev?.managerEmail && !t?.managerEmail ? { managerEmail: prev.managerEmail } : {})
          };
        });
      }

      const updatedRow = await patchConfigRow(currentTeams, body.gameweek !== undefined ? body.gameweek : null, body.season !== undefined ? body.season : null);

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
