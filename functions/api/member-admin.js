import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

// Cloudflare Pages Serverless Function for Central Member Account Deletions
// Stores deleted account IDs centrally in Supabase (no PII) so deletions apply across all devices & admins,
// and performs hard Supabase Auth user deletion when SUPABASE_SERVICE_ROLE_KEY is configured.

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || '';
  const supa = getSupaConfig(env);
  const SUPABASE_ANON_KEY = supa.dbKey;
  const CONFIG_HEADING = '__owcc_deleted_profiles__';
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
   * Fetch the singleton system row storing centrally deleted profile IDs.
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
   * Parse deduplicated deletedIds string array safely from commentary JSON.
   */
  function parseDeletedIds(row) {
    if (!row || !row.commentary) return [];
    try {
      const parsed = JSON.parse(row.commentary);
      const raw = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.deletedIds) ? parsed.deletedIds : []);
      return [...new Set(raw.map(id => String(id).trim()).filter(Boolean))];
    } catch (e) {}
    return [];
  }

  /**
   * Save deletedIds list back to Supabase (PATCH existing row, or POST pending then PATCH config).
   */
  async function saveConfigRow(deletedIds, existingRow) {
    const serialized = JSON.stringify({ deletedIds });
    const countStr = String(deletedIds.length);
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
        opposition: 'Member Admin',
        match_date: '2026-01-01',
        season: 2027,
        venue: 'Hayes Hill',
        result: countStr,
        scores_summary: 'Deleted Member Profiles Sync',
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

  // GET: Fetch centrally deleted opaque user IDs (authenticated members only)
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
      const deletedIds = parseDeletedIds(row);
      return new Response(
        JSON.stringify({
          status: 'ok',
          deletedIds,
          count: deletedIds.length,
          updated_at: row ? row.updated_at : null
        }),
        { headers }
      );
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  // POST: Admin-only mutations (delete_profile, restore_profile)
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
    if (!action || !['delete_profile', 'restore_profile', 'set_approved'].includes(action)) {
      return new Response(JSON.stringify({ error: 'Invalid or missing action.' }), { status: 400, headers });
    }

    const userId = String(body?.userId || '').trim();
    if (!userId || userId.length > 128) {
      return new Response(JSON.stringify({ error: 'Missing or invalid userId.' }), { status: 400, headers });
    }

    try {
      const row = await fetchConfigRow();
      let deletedIds = parseDeletedIds(row);
      let hardDeletedAuthUser = false;

      const PROTECTED_OWNER_EMAILS = new Set([
        'nickherbert72@gmail.com',
        'the.architect@owfc.co.uk',
        'the.architect@owfc.co.uk'
      ]);

      if (action === 'delete_profile') {
        if (userId === 'usr-admin-nick' || (auth.userId && String(auth.userId) === userId)) {
          return new Response(
            JSON.stringify({ error: 'Cannot delete primary owner or your own active admin account.' }),
            { status: 400, headers }
          );
        }

        // Only protect the primary owner account; other admins can be updated/removed
        if (UUID_REGEX.test(userId) && supa.serviceKey) {
          const profRes = await fetch(
            `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,email,role`,
            { headers: getDbHeaders(supa) }
          );
          if (profRes.ok) {
            const profRows = await profRes.json();
            const targetEmail = String(profRows?.[0]?.email || '').trim().toLowerCase();
            if (PROTECTED_OWNER_EMAILS.has(targetEmail)) {
              return new Response(
                JSON.stringify({ error: 'Primary owner admin account cannot be removed.' }),
                { status: 403, headers }
              );
            }
          }
        }

        if (!deletedIds.includes(userId)) {
          deletedIds.push(userId);
        }

        // Attempt hard deletion from Supabase auth.users when service role key is configured
        if (UUID_REGEX.test(userId) && env.SUPABASE_SERVICE_ROLE_KEY) {
          try {
            const authDelResp = await fetch(
              `${SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
              {
                method: 'DELETE',
                headers: {
                  'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
                  'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`
                }
              }
            );
            hardDeletedAuthUser = authDelResp.ok;
          } catch (e) {
            hardDeletedAuthUser = false;
          }
        }

        // Clean up push subscriptions, member offers, availability (table + config), and profile for deleted user (#5)
        const cleanupErrors = [];
        try {
          const subResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_push_subscriptions__&order=created_at.asc&limit=1&select=id,commentary`, { headers: getDbHeaders(supa) });
          if (!subResp.ok) {
            cleanupErrors.push(`push subscriptions read (${subResp.status})`);
          } else {
            const subRows = await subResp.json();
            if (subRows?.[0]?.id && subRows[0].commentary) {
              const subs = JSON.parse(subRows[0].commentary);
              if (Array.isArray(subs)) {
                const filteredSubs = subs.filter(s => String(s?.userId || '') !== userId);
                if (filteredSubs.length !== subs.length) {
                  const subPatch = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?id=eq.${encodeURIComponent(subRows[0].id)}`, {
                    method: 'PATCH',
                    headers: getDbHeaders(supa, { 'Content-Type': 'application/json' }),
                    body: JSON.stringify({ commentary: JSON.stringify(filteredSubs), result: String(filteredSubs.length), updated_at: new Date().toISOString() })
                  });
                  if (!subPatch.ok) cleanupErrors.push(`push subscriptions update (${subPatch.status})`);
                }
              }
            }
          }
        } catch (e) {
          cleanupErrors.push(`push subscriptions cleanup (${e.message})`);
        }

        try {
          const offResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_member_offers__&order=created_at.asc&limit=1&select=id,commentary`, { headers: getDbHeaders(supa) });
          if (!offResp.ok) {
            cleanupErrors.push(`member offers read (${offResp.status})`);
          } else {
            const offRows = await offResp.json();
            if (offRows?.[0]?.id && offRows[0].commentary) {
              const parsedOff = JSON.parse(offRows[0].commentary);
              const isWrapped = Boolean(parsedOff && !Array.isArray(parsedOff) && Array.isArray(parsedOff.records));
              const offers = Array.isArray(parsedOff) ? parsedOff : (isWrapped ? parsedOff.records : null);
              if (Array.isArray(offers)) {
                const filteredOffers = offers.filter(o => String(o?.userId || '') !== userId);
                if (filteredOffers.length !== offers.length) {
                  const payloadObj = isWrapped ? { ...parsedOff, records: filteredOffers } : filteredOffers;
                  const offPatch = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?id=eq.${encodeURIComponent(offRows[0].id)}`, {
                    method: 'PATCH',
                    headers: getDbHeaders(supa, { 'Content-Type': 'application/json' }),
                    body: JSON.stringify({ commentary: JSON.stringify(payloadObj), result: String(filteredOffers.length), updated_at: new Date().toISOString() })
                  });
                  if (!offPatch.ok) cleanupErrors.push(`member offers update (${offPatch.status})`);
                }
              }
            }
          }
        } catch (e) {
          cleanupErrors.push(`member offers cleanup (${e.message})`);
        }

        try {
          const availCfgResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.__owcc_squad_availability__&order=created_at.asc&limit=1&select=id,commentary`, { headers: getDbHeaders(supa) });
          if (!availCfgResp.ok) {
            cleanupErrors.push(`availability config read (${availCfgResp.status})`);
          } else {
            const availRows = await availCfgResp.json();
            if (availRows?.[0]?.id && availRows[0].commentary) {
              const availMap = JSON.parse(availRows[0].commentary);
              if (availMap && typeof availMap === 'object' && !Array.isArray(availMap)) {
                let removedAvail = 0;
                for (const key of Object.keys(availMap)) {
                  const entry = availMap[key];
                  if (String(entry?.updatedByUserId || '') === userId || String(entry?.playerId || '') === userId) {
                    delete availMap[key];
                    removedAvail++;
                  }
                }
                if (removedAvail > 0) {
                  const availPatch = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?id=eq.${encodeURIComponent(availRows[0].id)}`, {
                    method: 'PATCH',
                    headers: getDbHeaders(supa, { 'Content-Type': 'application/json' }),
                    body: JSON.stringify({ commentary: JSON.stringify(availMap), result: String(Object.keys(availMap).length), updated_at: new Date().toISOString() })
                  });
                  if (!availPatch.ok) cleanupErrors.push(`availability config update (${availPatch.status})`);
                }
              }
            }
          }
        } catch (e) {
          cleanupErrors.push(`availability config cleanup (${e.message})`);
        }

        if (UUID_REGEX.test(userId)) {
          try {
            const paDel = await fetch(`${SUPABASE_URL}/rest/v1/player_availability?user_id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE', headers: getDbHeaders(supa) });
            if (!paDel.ok) cleanupErrors.push(`player_availability delete (${paDel.status})`);
          } catch (e) {
            cleanupErrors.push(`player_availability delete (${e.message})`);
          }
          try {
            const profDel = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE', headers: getDbHeaders(supa) });
            if (!profDel.ok) cleanupErrors.push(`profile delete (${profDel.status})`);
          } catch (e) {
            cleanupErrors.push(`profile delete (${e.message})`);
          }
        }

        const savedRow = await saveConfigRow(deletedIds, row);
        if (cleanupErrors.length > 0 || (UUID_REGEX.test(userId) && env.SUPABASE_SERVICE_ROLE_KEY && !hardDeletedAuthUser)) {
          if (UUID_REGEX.test(userId) && env.SUPABASE_SERVICE_ROLE_KEY && !hardDeletedAuthUser) {
            cleanupErrors.push('auth user deletion failed');
          }
          return new Response(
            JSON.stringify({
              status: 'partial_error',
              error: `Member blocked, but cleanup hit errors: ${cleanupErrors.join('; ')}`,
              deletedIds,
              hardDeletedAuthUser,
              cleanupErrors,
              updated_at: savedRow?.updated_at || new Date().toISOString()
            }),
            { status: 502, headers }
          );
        }
        return new Response(
          JSON.stringify({
            status: 'updated',
            deletedIds,
            hardDeletedAuthUser,
            updated_at: savedRow?.updated_at || new Date().toISOString()
          }),
          { headers }
        );
      }

      if (action === 'set_approved') {
        if (!UUID_REGEX.test(userId)) {
          return new Response(JSON.stringify({ error: 'Valid UUID userId is required.' }), { status: 400, headers });
        }
        const approved = Boolean(body?.approved);
        const updResp = await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`,
          {
            method: 'PATCH',
            headers: getDbHeaders(supa, { 'Content-Type': 'application/json', 'Prefer': 'return=representation' }),
            body: JSON.stringify({ approved })
          }
        );
        if (!updResp.ok) {
          return new Response(JSON.stringify({ error: `Failed to update approval (${updResp.status})` }), { status: 500, headers });
        }
        const updated = await updResp.json().catch(() => []);
        const profile = updated[0] || null;
        let emailSent = false;

        if (approved && env.RESEND_API_KEY && profile?.email) {
          try {
            const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const reqUrl = new URL(request.url);
            const portalUrl = `${reqUrl.origin}/availability`;
            const resendResp = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${env.RESEND_API_KEY}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                from: 'OWFC Members Portal <noreply@owfc.co.uk>',
                to: [profile.email],
                subject: 'Your Old Wilsonians CC Members Account is Approved',
                html: `
                  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;border:1px solid #d6d6d0;border-radius:12px;overflow:hidden;background:#ffffff;">
                    <div style="background:#3A3D44;color:#ffffff;padding:22px 24px;border-bottom:4px solid #F5C518;">
                      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#F5C518;margin-bottom:4px;">Old Wilsonians Cricket Club</div>
                      <h2 style="margin:0;font-size:20px;line-height:1.3;">Welcome to the OWCC Members Area</h2>
                    </div>
                    <div style="padding:24px;font-size:14px;color:#111214;line-height:1.6;">
                      <p style="margin-top:0;">Hi ${esc(profile.full_name || 'Member')},</p>
                      <p>Good news — your Old Wilsonians Cricket Club members account has been <strong>approved</strong> by a club administrator.</p>
                      ${profile.primary_team ? `<p><strong>Squad / Membership:</strong> ${esc(profile.primary_team)}</p>` : ''}
                      <p>You can now sign in to set your match availability, view weekly team sheets, and play the OWCC Fantasy League:</p>
                      <p style="margin:24px 0;">
                        <a href="${portalUrl}" style="display:inline-block;padding:12px 22px;background:#3A3D44;color:#F5C518;text-decoration:none;font-weight:700;border-radius:10px;border:2px solid #F5C518;">Sign In to Members Area →</a>
                      </p>
                      <p style="font-size:12px;color:#64748b;margin-bottom:0;">
                        If you have any questions about membership or subscriptions, please reply or contact <a href="mailto:membership@owfc.co.uk" style="color:#3A3D44;font-weight:600;">membership@owfc.co.uk</a>.
                      </p>
                    </div>
                  </div>
                `
              })
            });
            emailSent = resendResp.ok;
          } catch (mailErr) {
            emailSent = false;
          }
        }

        return new Response(JSON.stringify({ status: 'updated', userId, approved, emailSent, profile }), { headers });
      }

      // restore_profile
      deletedIds = deletedIds.filter(id => id !== userId);
      const savedRow = await saveConfigRow(deletedIds, row);
      return new Response(
        JSON.stringify({
          status: 'updated',
          deletedIds,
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
