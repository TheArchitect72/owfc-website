import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Synchronizing Official Winter Fantasy League Season
// Ensures that when admin (Nick Herbert) selects a season, it instantly updates across all devices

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

  // GET: Retrieve the official live season
  if (request.method === 'GET') {
    try {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_winter_season_config__&select=season,result,updated_at`, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
        }
      });
      if (resp.ok) {
        const rows = await resp.json();
        if (rows && rows.length > 0) {
          return new Response(JSON.stringify({
            status: 'ok',
            season: parseInt(rows[0].season, 10) || 2024,
            updated_at: rows[0].updated_at
          }), { headers });
        }
      }
    } catch (err) {
      console.error('Failed to fetch official winter season:', err);
    }

    // Default fallback
    return new Response(JSON.stringify({
      status: 'fallback',
      season: 2024
    }), { headers });
  }

  // POST: Update the official live season (admin only)
  if (request.method === 'POST') {
    const auth = await verifyRoleRequest(request, env, 'admin');
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: auth.error || 'Admin access required.' }), {
        status: auth.status || 401,
        headers
      });
    }
    try {
      const body = await request.json();
      const seasonYear = parseInt(body.season, 10);
      if (!seasonYear || seasonYear < 2002 || seasonYear > 2027) {
        return new Response(JSON.stringify({ error: 'Invalid season year' }), { status: 400, headers });
      }

      const patchResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_winter_season_config__`, {
        method: 'PATCH',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          season: seasonYear,
          result: String(seasonYear)
        })
      });

      if (patchResp.ok) {
        const updated = await patchResp.json().catch(() => []);
        if (!updated || updated.length === 0) {
          // If no row exists yet to patch, INSERT the initial config row
          const insertResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports`, {
            method: 'POST',
            headers: {
              'apikey': SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
              'Content-Type': 'application/json',
              'Prefer': 'return=representation'
            },
            body: JSON.stringify({
              heading: '__owcc_winter_season_config__',
              team: 'Winter League',
              opposition: 'Config',
              match_date: '2026-01-01',
              season: seasonYear,
              result: String(seasonYear),
              commentary: 'Official Winter League Season',
              author_name: 'Nick Herbert (Admin)',
              status: 'published'
            })
          });
          const inserted = await insertResp.json().catch(() => []);
          return new Response(JSON.stringify({
            status: 'created',
            season: seasonYear,
            updated_at: inserted[0]?.updated_at || new Date().toISOString()
          }), { headers });
        }
        return new Response(JSON.stringify({
          status: 'updated',
          season: seasonYear,
          updated_at: updated[0]?.updated_at || new Date().toISOString()
        }), { headers });
      } else {
        const errText = await patchResp.text();
        return new Response(JSON.stringify({ error: 'Database update failed', details: errText }), { status: 500, headers });
      }
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
