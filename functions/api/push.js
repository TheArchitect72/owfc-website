import { verifyRoleRequest, getCorsOrigin } from '../_shared/auth.js';
// Cloudflare Pages Serverless Function for OWCC PWA Web Push Subscriptions & Alerts
import {
  ALLOWED_TOPICS,
  CONFIG_HEADING,
  LOG_HEADING,
  computeEndpointId,
  dedupeSubscriptions,
  detectPlatform,
  fetchConfigRow,
  fetchProfileMapByIds,
  getSupabaseEnv,
  getVapidConfig,
  normalizeTopics,
  parseJsonArray,
  resolveMemberName,
  saveConfigRow,
  sendClubPushBroadcast,
  sendSingleWebPush,
  validateSubscriptionPayload,
  verifyAdminOnlyRequest
} from '../_shared/web-push.js';

export async function onRequest(context) {
  const { request, env } = context;
  const supa = getSupabaseEnv(env);
  const vapid = getVapidConfig(env);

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

  if (request.method === 'GET') {
    try {
      const reqUrl = new URL(request.url);
      if (reqUrl.searchParams.get('action') === 'messages') {
        const memberAuth = await verifyRoleRequest(request, env, 'member');
        if (!memberAuth.authorized) {
          return new Response(JSON.stringify({ error: memberAuth.error || 'Authentication required.' }), {
            status: memberAuth.status || 401,
            headers
          });
        }
        const logRow = await fetchConfigRow(supa, LOG_HEADING);
        const logs = parseJsonArray(logRow);
        const messages = logs.map((entry) => ({
          id: String(entry?.sentAt || ''),
          sentAt: entry?.sentAt || null,
          source: entry?.source || 'broadcast',
          topic: entry?.topic || 'all',
          title: entry?.title || 'Old Wilsonians CC',
          body: entry?.body || '',
          url: entry?.url || '/team-sheets.html'
        }));
        return new Response(
          JSON.stringify({
            status: 'ok',
            messages,
            updated_at: logRow ? logRow.updated_at : null
          }),
          { headers }
        );
      }

      const row = await fetchConfigRow(supa, CONFIG_HEADING);
      const subs = parseJsonArray(row);
      return new Response(
        JSON.stringify({
          status: 'ok',
          configured: vapid.configured,
          publicKey: vapid.configured ? vapid.publicKey : null,
          subscriberCount: subs.length,
          updated_at: row ? row.updated_at : null
        }),
        { headers }
      );
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  if (request.method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), { status: 400, headers });
    }

    const action = body?.action;
    if (!action || !['subscribe', 'unsubscribe', 'test_self', 'broadcast', 'admin_overview', 'dedupe_subscribers', 'remove_subscriber', 'clear_messages'].includes(action)) {
      return new Response(JSON.stringify({ error: 'Invalid or missing action.' }), { status: 400, headers });
    }

    try {
      if (action === 'admin_overview') {
        const auth = await verifyAdminOnlyRequest(request, supa);
        if (!auth.authorized) {
          return new Response(JSON.stringify({ error: auth.error }), {
            status: auth.status || 401,
            headers
          });
        }

        const [subRow, logRow] = await Promise.all([
          fetchConfigRow(supa, CONFIG_HEADING),
          fetchConfigRow(supa, LOG_HEADING)
        ]);
        const subs = parseJsonArray(subRow);
        const logs = parseJsonArray(logRow);

        const allUserIds = [];
        for (const s of subs) {
          if (s?.userId) allUserIds.push(s.userId);
        }
        for (const entry of logs) {
          for (const r of entry?.recipients || []) {
            if (r?.userId) allUserIds.push(r.userId);
          }
        }

        const profileMap = await fetchProfileMapByIds(
          supa,
          allUserIds,
          auth.token,
          env?.SUPABASE_SERVICE_ROLE_KEY
        );

        const subscribers = await Promise.all(subs.map(async (s) => {
          const uid = s?.userId ? String(s.userId).trim() : null;
          const profile = uid ? profileMap.get(uid) : null;
          return {
            endpointId: await computeEndpointId(s?.endpoint),
            platform: detectPlatform(s?.endpoint),
            userId: uid,
            name: resolveMemberName(uid, profileMap),
            primaryTeam: profile?.primary_team || s?.primaryTeam || null,
            role: profile?.role || null,
            topics: normalizeTopics(s?.topics),
            updatedAt: s?.updatedAt || null
          };
        }));

        const recentAlerts = logs.map((entry) => ({
          sentAt: entry?.sentAt || null,
          source: entry?.source || 'broadcast',
          topic: entry?.topic || 'all',
          title: entry?.title || '',
          body: entry?.body || '',
          url: entry?.url || '/team-sheets.html',
          targeted: Number(entry?.targeted) || 0,
          delivered: Number(entry?.delivered) || 0,
          failed: Number(entry?.failed) || 0,
          pruned: Number(entry?.pruned) || 0,
          recipients: Array.isArray(entry?.recipients)
            ? entry.recipients.map((r) => ({
                name: resolveMemberName(r?.userId, profileMap),
                platform: r?.platform || 'Web Push',
                delivered: Boolean(r?.delivered)
              }))
            : []
        }));

        return new Response(
          JSON.stringify({
            status: 'ok',
            subscriberCount: subs.length,
            subscribers,
            recentAlerts
          }),
          { headers }
        );
      }

      if (action === 'dedupe_subscribers') {
        const auth = await verifyAdminOnlyRequest(request, supa);
        if (!auth.authorized) {
          return new Response(JSON.stringify({ error: auth.error }), {
            status: auth.status || 401,
            headers
          });
        }
        const row = await fetchConfigRow(supa, CONFIG_HEADING);
        const subs = parseJsonArray(row);
        const cleaned = dedupeSubscriptions(subs);
        const removedCount = subs.length - cleaned.length;
        if (removedCount > 0) {
          await saveConfigRow(supa, cleaned, row, CONFIG_HEADING);
        }
        return new Response(
          JSON.stringify({ status: 'ok', removedCount, subscriberCount: cleaned.length }),
          { headers }
        );
      }

      if (action === 'remove_subscriber') {
        const auth = await verifyAdminOnlyRequest(request, supa);
        if (!auth.authorized) {
          return new Response(JSON.stringify({ error: auth.error }), {
            status: auth.status || 401,
            headers
          });
        }
        const targetId = String(body?.endpointId || '').trim().toLowerCase();
        if (!targetId) {
          return new Response(JSON.stringify({ error: 'Missing required endpointId.' }), { status: 400, headers });
        }
        const row = await fetchConfigRow(supa, CONFIG_HEADING);
        const subs = parseJsonArray(row);
        const kept = [];
        let removed = 0;
        for (const s of subs) {
          const eid = await computeEndpointId(s?.endpoint);
          if (eid === targetId) {
            removed += 1;
          } else {
            kept.push(s);
          }
        }
        if (removed > 0) {
          await saveConfigRow(supa, kept, row, CONFIG_HEADING);
        }
        return new Response(
          JSON.stringify({ status: 'ok', removed, subscriberCount: kept.length }),
          { headers }
        );
      }

      if (action === 'clear_messages') {
        const auth = await verifyAdminOnlyRequest(request, supa);
        if (!auth.authorized) {
          return new Response(JSON.stringify({ error: auth.error }), {
            status: auth.status || 401,
            headers
          });
        }
        const logRow = await fetchConfigRow(supa, LOG_HEADING);
        if (logRow && logRow.id) {
          const patchResp = await fetch(
            `${supa.url}/rest/v1/match_reports?id=eq.${encodeURIComponent(logRow.id)}`,
            {
              method: 'PATCH',
              headers: {
                'apikey': supa.dbKey,
                'Authorization': `Bearer ${supa.dbKey}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify({
                commentary: '[]',
                result: '0',
                status: 'config',
                updated_at: new Date().toISOString()
              })
            }
          );
          if (!patchResp.ok) {
            const errText = await patchResp.text();
            return new Response(JSON.stringify({ error: `Could not clear messages (${patchResp.status}): ${errText}` }), {
              status: patchResp.status,
              headers
            });
          }
          const updated = await patchResp.json().catch(() => []);
          if (!Array.isArray(updated) || updated.length === 0) {
            return new Response(JSON.stringify({ error: 'Database policy blocked updating __owcc_push_log__. Please run DELETE FROM match_reports WHERE heading = \'__owcc_push_log__\'; in Supabase SQL Editor.' }), {
              status: 403,
              headers
            });
          }
        }
        return new Response(
          JSON.stringify({ status: 'ok', cleared: true, messages: [] }),
          { headers }
        );
      }

      if (action === 'subscribe') {
        const memberAuth = await verifyRoleRequest(request, env, 'member');
        if (!memberAuth.authorized) {
          return new Response(JSON.stringify({ error: memberAuth.error || 'Authentication required to enable alerts.' }), {
            status: memberAuth.status || 401,
            headers
          });
        }
        let normalized;
        try {
          normalized = validateSubscriptionPayload(body);
          if (memberAuth.user?.id) {
            normalized.userId = memberAuth.user.id;
          }
        } catch (valErr) {
          return new Response(JSON.stringify({ error: valErr.message }), { status: 400, headers });
        }

        const row = await fetchConfigRow(supa, CONFIG_HEADING);
        const subs = parseJsonArray(row);
        const idx = subs.findIndex((s) => s?.endpoint === normalized.endpoint);
        if (idx !== -1) {
          if (subs[idx]?.userId && memberAuth.user?.id && subs[idx].userId !== memberAuth.user.id && memberAuth.role !== 'admin') {
            return new Response(JSON.stringify({ error: 'This push endpoint is bound to another account.' }), { status: 403, headers });
          }
          subs[idx] = { ...subs[idx], ...normalized };
        } else {
          subs.push(normalized);
        }
        const deduped = dedupeSubscriptions(subs);
        await saveConfigRow(supa, deduped, row, CONFIG_HEADING);
        return new Response(
          JSON.stringify({ status: 'subscribed', subscriberCount: deduped.length }),
          { headers }
        );
      }

      if (action === 'unsubscribe') {
        const memberAuth = await verifyRoleRequest(request, env, 'member');
        if (!memberAuth.authorized) {
          return new Response(JSON.stringify({ error: memberAuth.error || 'Authentication required to manage alerts.' }), {
            status: memberAuth.status || 401,
            headers
          });
        }
        const endpoint = String(body?.endpoint || body?.subscription?.endpoint || '').trim();
        if (!endpoint) {
          return new Response(JSON.stringify({ error: 'Missing subscription endpoint.' }), { status: 400, headers });
        }
        const row = await fetchConfigRow(supa, CONFIG_HEADING);
        const subs = parseJsonArray(row);
        const target = subs.find((s) => s?.endpoint === endpoint);
        if (target && memberAuth.role !== 'admin' && target.userId && target.userId !== memberAuth.user?.id) {
          return new Response(JSON.stringify({ error: 'Forbidden: You can only unsubscribe your own device.' }), { status: 403, headers });
        }
        const remaining = subs.filter((s) => s?.endpoint !== endpoint);
        if (remaining.length !== subs.length) {
          await saveConfigRow(supa, remaining, row, CONFIG_HEADING);
        }
        return new Response(
          JSON.stringify({ status: 'unsubscribed', subscriberCount: remaining.length }),
          { headers }
        );
      }

      if (action === 'test_self') {
        const memberAuth = await verifyRoleRequest(request, env, 'member');
        if (!memberAuth.authorized) {
          return new Response(JSON.stringify({ error: memberAuth.error || 'Authentication required.' }), {
            status: memberAuth.status || 401,
            headers
          });
        }
        if (!vapid.configured) {
          return new Response(
            JSON.stringify({ error: 'Web Push VAPID keys are not configured on Cloudflare Pages yet.' }),
            { status: 503, headers }
          );
        }
        const endpoint = String(body?.endpoint || body?.subscription?.endpoint || '').trim();
        if (!endpoint) {
          return new Response(JSON.stringify({ error: 'Missing subscription endpoint.' }), { status: 400, headers });
        }
        const row = await fetchConfigRow(supa, CONFIG_HEADING);
        const subs = parseJsonArray(row);
        const target = subs.find((s) => s?.endpoint === endpoint);
        if (!target) {
          return new Response(
            JSON.stringify({ error: 'This device subscription was not found. Please re-enable alerts.' }),
            { status: 404, headers }
          );
        }

        const result = await sendSingleWebPush(
          target,
          {
            title: '🏏 OWCC Alerts Active',
            body: 'Push notifications are enabled on this device for Team Sheets and matchday updates.',
            url: '/team-sheets.html',
            topic: 'teamSheets',
            tag: 'owcc-push-test'
          },
          vapid
        );

        if (result.gone) {
          const remaining = subs.filter((s) => s?.endpoint !== endpoint);
          await saveConfigRow(supa, remaining, row, CONFIG_HEADING);
          return new Response(
            JSON.stringify({
              error: 'Subscription expired on push service and has been removed.',
              gone: true,
              subscriberCount: remaining.length
            }),
            { status: 410, headers }
          );
        }

        if (!result.ok) {
          return new Response(
            JSON.stringify({ error: `Push delivery returned status ${result.status}.`, statusCode: result.status }),
            { status: 502, headers }
          );
        }

        return new Response(JSON.stringify({ status: 'sent', delivered: 1 }), { headers });
      }

      // action === 'broadcast'
      const auth = await verifyAdminOnlyRequest(request, supa);
      if (!auth.authorized) {
        return new Response(JSON.stringify({ error: auth.error }), {
          status: auth.status || 401,
          headers
        });
      }

      if (!vapid.configured) {
        return new Response(
          JSON.stringify({ error: 'Web Push VAPID keys are not configured on Cloudflare Pages yet.' }),
          { status: 503, headers }
        );
      }

      const title = String(body?.title || '').trim();
      const msgBody = String(body?.body || '').trim();
      const rawUrl = String(body?.url || '/team-sheets.html').trim();
      const topic = String(body?.topic || 'all').trim();

      if (!title || title.length > 100) {
        return new Response(JSON.stringify({ error: 'Title is required (max 100 characters).' }), {
          status: 400,
          headers
        });
      }
      if (!msgBody || msgBody.length > 240) {
        return new Response(JSON.stringify({ error: 'Message body is required (max 240 characters).' }), {
          status: 400,
          headers
        });
      }
      if (!rawUrl.startsWith('/') || rawUrl.startsWith('//')) {
        return new Response(JSON.stringify({ error: 'Destination URL must be a site path starting with /.' }), {
          status: 400,
          headers
        });
      }
      if (!ALLOWED_TOPICS.has(topic)) {
        return new Response(JSON.stringify({ error: 'Invalid topic.' }), { status: 400, headers });
      }

      const summary = await sendClubPushBroadcast(env, {
        source: 'broadcast',
        topic,
        title,
        body: msgBody,
        url: rawUrl,
        tag: `owcc-broadcast-${topic}`,
        openMessages: true
      });

      return new Response(JSON.stringify({ status: 'sent', ...summary }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
