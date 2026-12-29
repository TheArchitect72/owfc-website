import { verifyRoleRequest, getCorsOrigin } from '../_shared/auth.js';
// Strictly allowlisted same-origin Supabase GoTrue Auth proxy.
// Solves iOS Safari standalone PWA cross-origin `TypeError: Load failed` errors when calling *.supabase.co directly.

const ALLOWED_AUTH_PATHS = new Set([
  '/auth/v1/token',
  '/auth/v1/otp',
  '/auth/v1/recover',
  '/auth/v1/signup',
  '/auth/v1/user',
  '/auth/v1/logout'
]);

const ALLOWED_METHODS = new Set(['GET', 'POST']);

export async function onRequest(context) {
  const { request, env } = context;
  const SUPABASE_URL = env.SUPABASE_URL || 'https://wszkaxqvqmatekycznga.supabase.co';
  const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY || 'sb_publishable_Xe1ad1Bs2v7TAmGC_ZAaxA_8Fq8Bkp9';

  const corsHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': getCorsOrigin(request),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: corsHeaders });
  }

  let payload;
  try {
    payload = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), { status: 400, headers: corsHeaders });
  }

  const path = String(payload?.path || '').trim();
  const method = String(payload?.method || 'POST').toUpperCase().trim();
  const rawQuery = String(payload?.query || '').trim();
  const authHeader = String(payload?.authHeader || '').trim();

  if (!ALLOWED_AUTH_PATHS.has(path)) {
    return new Response(JSON.stringify({ error: 'Unsupported auth endpoint path.' }), { status: 400, headers: corsHeaders });
  }
  if (!ALLOWED_METHODS.has(method)) {
    return new Response(JSON.stringify({ error: 'Unsupported HTTP method.' }), { status: 400, headers: corsHeaders });
  }
  if (method === 'GET' && path !== '/auth/v1/user') {
    return new Response(JSON.stringify({ error: 'Method not allowed for this auth path.' }), { status: 405, headers: corsHeaders });
  }

  const safeQuery = rawQuery && rawQuery.startsWith('?') && !rawQuery.includes('://') ? rawQuery : '';
  const targetUrl = `${SUPABASE_URL}${path}${safeQuery}`;

  const upstreamHeaders = {
    'apikey': SUPABASE_ANON_KEY,
    'Content-Type': 'application/json'
  };
  if (authHeader) {
    upstreamHeaders['Authorization'] = authHeader;
  }

  const upstreamInit = {
    method,
    headers: upstreamHeaders
  };

  if (method !== 'GET' && payload?.body !== undefined && payload?.body !== null) {
    upstreamInit.body = typeof payload.body === 'string' ? payload.body : JSON.stringify(payload.body);
  }

  try {
    const upstreamResp = await fetch(targetUrl, upstreamInit);
    const respText = await upstreamResp.text();
    const outHeaders = new Headers(corsHeaders);
    const ct = upstreamResp.headers.get('Content-Type');
    if (ct) outHeaders.set('Content-Type', ct);

    return new Response(respText || '{}', {
      status: upstreamResp.status,
      headers: outHeaders
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Auth service unreachable.' }),
      { status: 502, headers: corsHeaders }
    );
  }
}
