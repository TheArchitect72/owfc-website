import { getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function: Notify Club Admins when a new member registers
// Verifies the pending user exists in Supabase profiles (approved = false) before emailing via Resend.
export async function onRequest(context) {
  const { request, env } = context;

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': getCorsOrigin(request),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), { status: 400, headers });
  }

  const userId = String(body?.userId || '').trim();
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID_RE.test(userId)) {
    return new Response(JSON.stringify({ error: 'Valid userId is required.' }), { status: 400, headers });
  }

  const supa = getSupaConfig(env);
  if (!supa.serviceKey) {
    return new Response(JSON.stringify({ status: 'skipped', reason: 'No service key configured' }), { status: 200, headers });
  }

  const NOTIFY_CONFIG_HEADING = '__owcc_signup_notifications__';

  async function fetchNotifiedRow() {
    const resp = await fetch(
      `${supa.url}/rest/v1/match_reports?heading=eq.${encodeURIComponent(NOTIFY_CONFIG_HEADING)}&order=created_at.asc&limit=1&select=id,commentary`,
      { headers: getDbHeaders(supa) }
    );
    if (!resp.ok) return null;
    const rows = await resp.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  }

  function parseNotifiedIds(row) {
    if (!row?.commentary) return [];
    try {
      const parsed = JSON.parse(row.commentary);
      if (Array.isArray(parsed)) return parsed.map(x => String(x || '').trim()).filter(Boolean);
    } catch (e) {}
    return [];
  }

  async function saveNotifiedIds(ids, existingRow) {
    const trimmed = ids.slice(-500);
    const serialized = JSON.stringify(trimmed);
    const nowIso = new Date().toISOString();
    if (existingRow?.id) {
      await fetch(`${supa.url}/rest/v1/match_reports?id=eq.${encodeURIComponent(existingRow.id)}`, {
        method: 'PATCH',
        headers: getDbHeaders(supa, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ commentary: serialized, result: String(trimmed.length), status: 'config', updated_at: nowIso })
      });
      return;
    }
    const postResp = await fetch(`${supa.url}/rest/v1/match_reports`, {
      method: 'POST',
      headers: getDbHeaders(supa, { 'Content-Type': 'application/json', 'Prefer': 'return=representation' }),
      body: JSON.stringify({
        heading: NOTIFY_CONFIG_HEADING,
        team: 'All Teams',
        opposition: 'Signup Notifications',
        match_date: '2026-01-01',
        season: 2027,
        venue: 'Hayes Hill',
        result: String(trimmed.length),
        scores_summary: 'Admin Signup Notification Deduplication',
        commentary: serialized,
        author_name: 'OWCC System',
        author_email: 'system@owcc.co.uk',
        status: 'pending'
      })
    });
    if (postResp.ok) {
      const created = await postResp.json();
      if (created?.[0]?.id) {
        await fetch(`${supa.url}/rest/v1/match_reports?id=eq.${encodeURIComponent(created[0].id)}`, {
          method: 'PATCH',
          headers: getDbHeaders(supa, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ status: 'config', updated_at: nowIso })
        });
      }
    }
  }

  try {
    // Verify the user exists in Supabase Auth & profiles and is still pending approval
    const authUserResp = await fetch(
      `${supa.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
      { headers: { 'apikey': supa.serviceKey, 'Authorization': `Bearer ${supa.serviceKey}` } }
    );
    if (!authUserResp.ok) {
      return new Response(JSON.stringify({ status: 'ignored' }), { status: 200, headers });
    }

    const profResp = await fetch(
      `${supa.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&limit=1&select=id,email,full_name,primary_team,approved`,
      { headers: getDbHeaders(supa) }
    );
    if (!profResp.ok) {
      return new Response(JSON.stringify({ error: 'Could not verify signup.' }), { status: 502, headers });
    }
    const rows = await profResp.json();
    const profile = Array.isArray(rows) ? rows[0] : null;
    if (!profile || profile.approved === true) {
      return new Response(JSON.stringify({ status: 'ignored' }), { status: 200, headers });
    }

    // Deduplicate: send at most one alert per userId
    const notifiedRow = await fetchNotifiedRow();
    const notifiedIds = parseNotifiedIds(notifiedRow);
    if (notifiedIds.includes(userId)) {
      return new Response(JSON.stringify({ status: 'already_notified', delivered: false }), { status: 200, headers });
    }
    notifiedIds.push(userId);
    await saveNotifiedIds(notifiedIds, notifiedRow);

    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const recipients = [
      'the.architect@owcc.co.uk',
      'the.wizard@owcc.co.uk',
      'the.apprentice@owcc.co.uk'
    ];
    const reqUrl = new URL(request.url);
    const adminUrl = `${reqUrl.origin}/availability?tab=members`;

    let delivered = false;
    if (env.RESEND_API_KEY) {
      const resendResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: 'OWCC Members Portal <noreply@owcc.co.uk>',
          to: recipients,
          subject: `[OWCC] New Member Awaiting Approval: ${profile.full_name || profile.email}`,
          html: `
            <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;border:1px solid #d6d6d0;border-radius:12px;overflow:hidden;">
              <div style="background:#3A3D44;color:#ffffff;padding:20px;border-bottom:4px solid #F5C518;">
                <h2 style="margin:0;font-size:18px;">New Member Registration Awaiting Approval</h2>
              </div>
              <div style="padding:20px;font-size:14px;color:#111214;line-height:1.5;">
                <p>A new user has registered for the OWCC Members Portal and is currently <strong>pending approval</strong>:</p>
                <ul>
                  <li><strong>Name:</strong> ${esc(profile.full_name || '—')}</li>
                  <li><strong>Email:</strong> ${esc(profile.email || '—')}</li>
                  <li><strong>Primary Team:</strong> ${esc(profile.primary_team || '—')}</li>
                </ul>
                <p><a href="${adminUrl}" style="display:inline-block;padding:10px 18px;background:#3A3D44;color:#F5C518;text-decoration:none;font-weight:700;border-radius:8px;">Review in Members Admin →</a></p>
              </div>
            </div>
          `
        })
      });
      delivered = resendResp.ok;
    }

    return new Response(JSON.stringify({ status: 'ok', delivered }), { status: 200, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Unable to process notification.' }), { status: 500, headers });
  }
}
