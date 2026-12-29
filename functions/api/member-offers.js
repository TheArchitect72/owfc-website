import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Central Member Club Offers & Volunteer Database
// Stores member offers/skills (Social member, Umpire, Scorer, Coaching, General maintenance, Other)
// centrally in Supabase so admins can view, filter, and export what members offer the club.
// IMPORTANT: GET requests are strictly locked behind admin authentication.

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || 'https://wszkaxqvqmatekycznga.supabase.co';
  const supa = getSupaConfig(env);
  const SUPABASE_ANON_KEY = supa.dbKey;
  const CONFIG_HEADING = '__owcc_member_offers__';

  const ALLOWED_OFFERS = [
    'Social member',
    'Umpire',
    'Scorer',
    'Coaching',
    'General maintenance',
    'Other'
  ];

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
   * Normalise and deduplicate submitted offer strings against canonical labels.
   */
  function normaliseOffers(rawOffers) {
    const list = Array.isArray(rawOffers) ? rawOffers : [rawOffers].filter(Boolean);
    const lookup = new Map(ALLOWED_OFFERS.map(label => [label.toLowerCase(), label]));
    const result = [];
    for (const item of list) {
      const key = String(item || '').trim().toLowerCase();
      const canonical = lookup.get(key);
      if (canonical && !result.includes(canonical)) {
        result.push(canonical);
      }
    }
    return result;
  }

  /**
   * Fetch singleton system config row storing member offers JSON.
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
   * Parse records array safely from commentary JSON.
   */
  function parseRecords(row) {
    if (!row || !row.commentary) return [];
    try {
      const parsed = JSON.parse(row.commentary);
      if (Array.isArray(parsed)) return parsed;
      if (Array.isArray(parsed?.records)) return parsed.records;
    } catch (e) {}
    return [];
  }

  /**
   * Save records list back to Supabase (PATCH existing row, or POST pending then PATCH config).
   */
  async function saveConfigRow(records, existingRow) {
    const serialized = JSON.stringify({ records });
    const countStr = String(records.length);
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
        opposition: 'Member Offers Registry',
        match_date: '2026-01-01',
        season: 2027,
        venue: 'Hayes Hill',
        result: countStr,
        scores_summary: 'Club Member Skills & Offers Database',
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

  function escapeCsv(val) {
    let str = String(val || '');
    if (/^[=+\-@\t\r]/.test(str.trimStart())) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  }

  // POST: Upsert authenticated member's club offers / volunteer skills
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
      body = await request.json();
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), {
        status: 400,
        headers
      });
    }

    const callerId = String(auth.user?.id || '').trim();
    const callerEmail = String(auth.user?.email || '').trim().toLowerCase();
    const isAdmin = auth.role === 'admin';
    const cleanUserId = isAdmin ? String(body?.userId || callerId).trim() : callerId;
    const cleanEmail = isAdmin ? String(body?.email || callerEmail).trim().toLowerCase() : callerEmail;
    const cleanFullName = String(body?.fullName || '').trim();
    const cleanPrimaryTeam = String(body?.primaryTeam || '').trim();
    const offers = normaliseOffers(body?.offers);
    const hasOther = offers.includes('Other');
    const cleanOtherOffer = hasOther ? String(body?.otherOffer || '').trim() : '';

    if (!cleanEmail) {
      return new Response(JSON.stringify({ error: 'Member email is required.' }), {
        status: 400,
        headers
      });
    }

    if (hasOther && !cleanOtherOffer) {
      return new Response(JSON.stringify({ error: 'Please specify details in the Other text field.' }), {
        status: 400,
        headers
      });
    }

    try {
      const existingRow = await fetchConfigRow();
      const records = parseRecords(existingRow);
      const nowIso = new Date().toISOString();

      const matchIndex = records.findIndex(r => {
        if (!r) return false;
        if (cleanUserId && r.userId && String(r.userId).trim() === cleanUserId) return true;
        return r.email && String(r.email).trim().toLowerCase() === cleanEmail;
      });

      const previous = matchIndex >= 0 ? records[matchIndex] : null;
      const record = {
        userId: cleanUserId || previous?.userId || '',
        email: cleanEmail,
        fullName: cleanFullName || previous?.fullName || '',
        primaryTeam: cleanPrimaryTeam || previous?.primaryTeam || '',
        offers,
        otherOffer: cleanOtherOffer,
        createdAt: previous?.createdAt || nowIso,
        updatedAt: nowIso
      };

      if (matchIndex >= 0) {
        records[matchIndex] = record;
      } else {
        records.unshift(record);
      }

      await saveConfigRow(records, existingRow);

      return new Response(JSON.stringify({
        status: 'ok',
        success: true,
        record
      }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers
      });
    }
  }

  // GET: Admin-only lookup & CSV export
  if (request.method === 'GET') {
    const auth = await verifyAdminRequest(request);
    if (!auth.authorized) {
      return new Response(JSON.stringify({
        error: 'Unauthorized: Club Admin credentials required to view member offers database.',
        status: 'unauthorized'
      }), {
        status: 401,
        headers
      });
    }

    try {
      const url = new URL(request.url);
      const format = url.searchParams.get('format') || 'json';
      const row = await fetchConfigRow();
      const records = parseRecords(row).map(r => {
        const cleanOffers = normaliseOffers(r?.offers);
        const hasOther = cleanOffers.includes('Other');
        return {
          userId: String(r?.userId || '').trim(),
          email: String(r?.email || '').trim().toLowerCase(),
          fullName: String(r?.fullName || '').trim(),
          primaryTeam: String(r?.primaryTeam || '').trim(),
          offers: cleanOffers,
          otherOffer: hasOther ? String(r?.otherOffer || '').trim() : '',
          createdAt: r?.createdAt || r?.updatedAt || '',
          updatedAt: r?.updatedAt || ''
        };
      });

      const byUserId = {};
      const byEmail = {};
      for (const r of records) {
        if (r.userId) byUserId[r.userId] = r;
        if (r.email) byEmail[r.email] = r;
      }

      if (format === 'csv') {
        const csvHeader = 'Member Name,Email,Primary Squad / Membership,Club Offers & Skills,Other Details,Updated At\n';
        const csvRows = records.map(r => [
          escapeCsv(r.fullName),
          escapeCsv(r.email),
          escapeCsv(r.primaryTeam),
          escapeCsv(r.offers.join('; ')),
          escapeCsv(r.otherOffer),
          escapeCsv(r.updatedAt)
        ].join(',')).join('\n');

        return new Response(csvHeader + csvRows, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="owcc-member-skills-database.csv"',
            'Access-Control-Allow-Origin': getCorsOrigin(request)
          }
        });
      }

      return new Response(JSON.stringify({
        status: 'ok',
        count: records.length,
        records,
        byUserId,
        byEmail
      }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message, records: [] }), {
        status: 500,
        headers
      });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
