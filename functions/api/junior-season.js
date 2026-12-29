import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Synchronizing Official Junior Fantasy League Season
// Ensures that when admin (Nick Herbert) selects a season, it updates across all devices

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || 'https://wszkaxqvqmatekycznga.supabase.co';
  const supa = getSupaConfig(env);
  const SUPABASE_ANON_KEY = supa.dbKey;
  const CONFIG_HEADING = '__owcc_junior_season_config__';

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

  // GET: Retrieve the official live junior season
  if (request.method === 'GET') {
    try {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}&select=season,result,updated_at`, {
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
      console.error('Failed to fetch official junior season:', err);
    }

    return new Response(JSON.stringify({
      status: 'fallback',
      season: 2024
    }), { headers });
  }

  // POST: Update official junior season (admin only)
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
      if (!seasonYear || seasonYear < 2020 || seasonYear > 2027) {
        return new Response(JSON.stringify({ error: 'Invalid season year' }), { status: 400, headers });
      }

      // Check existing row
      const checkResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}`, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
        }
      });
      const existing = checkResp.ok ? await checkResp.json() : [];

      if (existing && existing.length > 0) {
        await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}`, {
          method: 'PATCH',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ season: seasonYear, updated_at: new Date().toISOString() })
        });
      } else {
        await fetch(`${SUPABASE_URL}/rest/v1/match_reports`, {
          method: 'POST',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            heading: CONFIG_HEADING,
            season: seasonYear,
            result: '0',
            commentary: 'Junior Fantasy Season Config'
          })
        });
      }

      return new Response(JSON.stringify({ status: 'ok', season: seasonYear }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
