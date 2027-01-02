import { getCorsOrigin } from './_shared/auth.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isAllowedOrigin(origin, reqUrl, request) {
  if (origin === reqUrl.origin) return true;
  const corsAllowed = getCorsOrigin(request);
  if (corsAllowed && corsAllowed !== '*' && origin === corsAllowed) return true;
  if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
    return true;
  }
  return false;
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  if (url.pathname.startsWith('/api/') && MUTATING_METHODS.has(method)) {
    const origin = request.headers.get('origin');
    const referer = request.headers.get('referer');

    if (origin) {
      if (!isAllowedOrigin(origin, url, request)) {
        return new Response(JSON.stringify({ error: 'Forbidden cross-origin request.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    } else if (referer) {
      try {
        const refOrigin = new URL(referer).origin;
        if (!isAllowedOrigin(refOrigin, url, request)) {
          return new Response(JSON.stringify({ error: 'Forbidden cross-origin request.' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
        }
      } catch {
        return new Response(JSON.stringify({ error: 'Invalid referer header.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    }
  }

  const response = await context.next();
  const headers = new Headers(response.headers);
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
