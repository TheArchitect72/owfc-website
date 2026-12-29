// Shared Authentication & Service-Role Supabase Helper for Cloudflare Pages Functions
// Uses SUPABASE_SERVICE_ROLE_KEY on the server so __owcc_* config/PII rows stay locked from anon.

export const ADMIN_EMAIL_ALLOWLIST = new Set([
  'nick.herbert@owfc.co.uk',
  'nick.herbert@owcc.co.uk',
  'nickherbert72@gmail.com',
  'the.architect@owfc.co.uk',
  'the_architect@owfc.co.uk',
  'the.architect@owcc.co.uk',
  'the_architect@owcc.co.uk'
]);

export const ALLOWED_ORIGINS = new Set([
  'https://owfc.co.uk',
  'https://www.owfc.co.uk',
  'https://owfc-website.pages.dev',
  'https://staging.owfc-website.pages.dev'
]);

export function getCorsOrigin(request) {
  const origin = request?.headers?.get('Origin') || '';
  if (ALLOWED_ORIGINS.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return origin;
  }
  return 'https://owfc.co.uk';
}

export function getSupaConfig(env = {}) {
  const url = env.SUPABASE_URL || '';
  const anonKey = env.SUPABASE_ANON_KEY || '';
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  return {
    url,
    anonKey,
    serviceKey,
    dbKey: serviceKey || anonKey
  };
}

export function getDbHeaders(supa, extra = {}) {
  return {
    'apikey': supa.dbKey,
    'Authorization': `Bearer ${supa.dbKey}`,
    ...extra
  };
}

/**
 * Verify caller's Supabase JWT and role ('member' | 'captain' | 'admin').
 * Never trusts email substrings or hardcoded PINs.
 */
export async function verifyRoleRequest(request, env = {}, requiredRole = 'member') {
  const supa = getSupaConfig(env);

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { authorized: false, status: 401, error: 'Authentication required. Please log in.', supa };
  }

  try {
    const userResp = await fetch(`${supa.url}/auth/v1/user`, {
      headers: {
        'apikey': supa.anonKey,
        'Authorization': `Bearer ${token}`
      }
    });
    if (!userResp.ok) {
      return { authorized: false, status: 401, error: 'Session expired or invalid. Please log in again.', supa };
    }

    const user = await userResp.json();
    const email = String(user?.email || '').trim().toLowerCase();
    const emailConfirmed = Boolean(user?.email_confirmed_at || user?.confirmed_at);
    let role = (emailConfirmed && ADMIN_EMAIL_ALLOWLIST.has(email)) ? 'admin' : 'player';

    // Server-side block for centrally removed accounts (#8)
    if (user?.id && supa.serviceKey) {
      try {
        const delResp = await fetch(
          `${supa.url}/rest/v1/match_reports?heading=eq.__owcc_deleted_profiles__&order=created_at.asc&limit=1&select=commentary`,
          { headers: getDbHeaders(supa) }
        );
        if (delResp.ok) {
          const delRows = await delResp.json();
          const raw = delRows?.[0]?.commentary;
          if (raw) {
            const parsed = JSON.parse(raw);
            const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.deletedIds) ? parsed.deletedIds : []);
            if (list.map(String).includes(String(user.id))) {
              return { authorized: false, status: 403, error: 'This account has been removed by a club administrator.', supa };
            }
          }
        }
      } catch (e) {}
    }

    let approved = (emailConfirmed && ADMIN_EMAIL_ALLOWLIST.has(email));
    if (user?.id && role !== 'admin') {
      const profResp = await fetch(
        `${supa.url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,approved`,
        {
          headers: {
            'apikey': supa.dbKey,
            'Authorization': `Bearer ${supa.serviceKey || token}`
          }
        }
      );
      if (profResp.ok) {
        const rows = await profResp.json();
        if (Array.isArray(rows) && rows[0]) {
          if (rows[0].role) role = String(rows[0].role).toLowerCase();
          approved = rows[0].approved === true;
        }
      }
    }

    if (!approved) {
      return {
        authorized: false,
        status: 403,
        pendingApproval: true,
        error: 'Your account is pending club administrator approval.',
        user,
        role,
        token,
        supa
      };
    }

    if (requiredRole === 'admin' && role !== 'admin') {
      return { authorized: false, status: 403, error: 'Admin access required.', user, role, token, supa };
    }
    if (requiredRole === 'captain' && role !== 'captain' && role !== 'admin') {
      return { authorized: false, status: 403, error: 'Captain or Admin access required.', user, role, token, supa };
    }

    return { authorized: true, status: 200, user, role, token, supa };
  } catch (err) {
    return { authorized: false, status: 500, error: 'Unable to verify authentication.', supa };
  }
}
