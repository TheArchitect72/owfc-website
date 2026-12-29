// Shared Web Push helpers for OWCC Cloudflare Pages Functions
// Pure Web Crypto implementation of RFC 8292 (VAPID ES256) and RFC 8291 / RFC 8188 (aes128gcm).
// Deliberately does NOT export `onRequest` so Cloudflare Pages does not expose this module as a route.

import { verifyRoleRequest } from './auth.js';

const DEFAULT_SUPABASE_URL = 'https://wszkaxqvqmatekycznga.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Xe1ad1Bs2v7TAmGC_ZAaxA_8Fq8Bkp9';
const DEFAULT_VAPID_SUBJECT = 'mailto:the.architect@owcc.co.uk';

export const CONFIG_HEADING = '__owcc_push_subscriptions__';
export const LOG_HEADING = '__owcc_push_log__';
export const MAX_LOG_ENTRIES = 20;
export const ALLOWED_TOPICS = new Set(['all', 'teamSheets', 'availability', 'fantasy']);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const textEncoder = new TextEncoder();

export function base64UrlEncode(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str) {
  const cleaned = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = cleaned.length % 4 === 0 ? '' : '='.repeat(4 - (cleaned.length % 4));
  const binary = atob(cleaned + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(arrays) {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

async function hkdfExtract(salt, ikm) {
  const effectiveSalt = salt && salt.length > 0 ? salt : new Uint8Array(32);
  const key = await crypto.subtle.importKey(
    'raw',
    effectiveSalt,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, ikm));
}

async function hkdfExpand(prk, info, length) {
  const key = await crypto.subtle.importKey(
    'raw',
    prk,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const blocks = [];
  let prev = new Uint8Array(0);
  let counter = 1;
  let total = 0;

  while (total < length) {
    const input = concatBytes([prev, info, new Uint8Array([counter])]);
    prev = new Uint8Array(await crypto.subtle.sign('HMAC', key, input));
    blocks.push(prev);
    total += prev.length;
    counter += 1;
  }
  return concatBytes(blocks).slice(0, length);
}

/**
 * Create RFC 8292 VAPID Authorization header (`vapid t=<jwt>, k=<publicKey>`).
 */
export async function createVapidAuthHeader({ endpoint, publicKey, privateKey, subject }) {
  const pubBytes = base64UrlDecode(publicKey);
  const privBytes = base64UrlDecode(privateKey);

  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key: expected 65-byte uncompressed P-256 key.');
  }
  if (privBytes.length !== 32) {
    throw new Error('Invalid VAPID private key: expected 32-byte P-256 scalar.');
  }

  const endpointUrl = new URL(endpoint);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: base64UrlEncode(pubBytes.subarray(1, 33)),
    y: base64UrlEncode(pubBytes.subarray(33, 65)),
    d: base64UrlEncode(privBytes),
    ext: true
  };

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const normalizedSub = String(subject || DEFAULT_VAPID_SUBJECT).trim();
  const safeSub = /^(mailto:|https?:\/\/)/i.test(normalizedSub)
    ? normalizedSub
    : DEFAULT_VAPID_SUBJECT;

  const headerPart = base64UrlEncode(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadPart = base64UrlEncode(
    textEncoder.encode(
      JSON.stringify({
        aud: endpointUrl.origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: safeSub
      })
    )
  );

  const unsignedToken = `${headerPart}.${payloadPart}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      signingKey,
      textEncoder.encode(unsignedToken)
    )
  );

  const jwt = `${unsignedToken}.${base64UrlEncode(signature)}`;
  return `vapid t=${jwt}, k=${String(publicKey).trim()}`;
}

/**
 * Encrypt Web Push payload per RFC 8291 & RFC 8188 (`aes128gcm`).
 */
export async function encryptWebPushPayload(subscription, payloadString) {
  const uaPublicBytes = base64UrlDecode(subscription?.keys?.p256dh);
  const authSecret = base64UrlDecode(subscription?.keys?.auth);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscription p256dh key.');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid subscription auth secret.');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      asKeyPair.privateKey,
      256
    )
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prkKey = await hkdfExtract(authSecret, ecdhSecret);
  const keyInfo = concatBytes([
    textEncoder.encode('WebPush: info\x00'),
    uaPublicBytes,
    asPublicBytes
  ]);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, textEncoder.encode('Content-Encoding: aes128gcm\x00'), 16);
  const nonce = await hkdfExpand(prk, textEncoder.encode('Content-Encoding: nonce\x00'), 12);

  const plaintext = textEncoder.encode(String(payloadString || ''));
  const paddedRecord = concatBytes([plaintext, new Uint8Array([0x02])]);

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      aesKey,
      paddedRecord
    )
  );

  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = 65;
  header.set(asPublicBytes, 21);

  return concatBytes([header, ciphertext]);
}

/**
 * Send one encrypted Web Push message to a single browser/device endpoint.
 */
export async function sendSingleWebPush(subscription, payloadObj, vapidConfig) {
  const payloadStr = JSON.stringify(payloadObj || {});
  const body = await encryptWebPushPayload(subscription, payloadStr);
  const authHeader = await createVapidAuthHeader({
    endpoint: subscription.endpoint,
    publicKey: vapidConfig.publicKey,
    privateKey: vapidConfig.privateKey,
    subject: vapidConfig.subject
  });

  const resp = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': authHeader,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'TTL': '86400',
      'Urgency': 'high'
    },
    body
  });

  return {
    ok: resp.ok,
    status: resp.status,
    gone: resp.status === 404 || resp.status === 410
  };
}

export function getSupabaseEnv(env) {
  const anonKey = env?.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY || '';
  return {
    url: env?.SUPABASE_URL || DEFAULT_SUPABASE_URL,
    anonKey,
    serviceKey,
    dbKey: serviceKey || anonKey,
    adminSecret: env?.ADMIN_SECRET || ''
  };
}

export function getVapidConfig(env) {
  const publicKey = String(env?.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(env?.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(env?.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT).trim();
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject
  };
}

export async function fetchConfigRow(supa, heading = CONFIG_HEADING) {
  const resp = await fetch(
    `${supa.url}/rest/v1/match_reports?heading=eq.${encodeURIComponent(heading)}&order=created_at.asc&limit=1&select=id,commentary,status,updated_at`,
    {
      headers: {
        'apikey': supa.dbKey,
        'Authorization': `Bearer ${supa.dbKey}`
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

export function parseJsonArray(row) {
  if (!row || !row.commentary) return [];
  try {
    const parsed = JSON.parse(row.commentary);
    if (Array.isArray(parsed)) return parsed;
  } catch (e) {}
  return [];
}

export async function saveConfigRow(supa, dataArray, existingRow, heading = CONFIG_HEADING, meta = {}) {
  const serialized = JSON.stringify(dataArray);
  const countStr = String(dataArray.length);
  const nowIso = new Date().toISOString();

  if (existingRow && existingRow.id) {
    const patchResp = await fetch(
      `${supa.url}/rest/v1/match_reports?id=eq.${encodeURIComponent(existingRow.id)}`,
      {
        method: 'PATCH',
        headers: {
          'apikey': supa.dbKey,
          'Authorization': `Bearer ${supa.dbKey}`,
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

  const postResp = await fetch(`${supa.url}/rest/v1/match_reports`, {
    method: 'POST',
    headers: {
      'apikey': supa.dbKey,
      'Authorization': `Bearer ${supa.dbKey}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    },
    body: JSON.stringify({
      heading,
      team: 'All Teams',
      opposition: meta.opposition || 'Web Push Subscriptions',
      match_date: '2026-01-01',
      season: 2027,
      venue: 'Hayes Hill',
      result: countStr,
      scores_summary: meta.scoresSummary || 'PWA Web Push Subscriptions Sync',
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
      `${supa.url}/rest/v1/match_reports?id=eq.${encodeURIComponent(created.id)}`,
      {
        method: 'PATCH',
        headers: {
          'apikey': supa.dbKey,
          'Authorization': `Bearer ${supa.dbKey}`,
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

export function detectPlatform(endpoint) {
  const ep = String(endpoint || '').toLowerCase();
  if (ep.includes('apple.com')) return 'Apple iOS / macOS';
  if (ep.includes('googleapis.com')) return 'Android / Chrome';
  if (ep.includes('mozilla.com')) return 'Firefox';
  return 'Web Push';
}

export async function computeEndpointId(endpoint) {
  const clean = String(endpoint || '').trim();
  if (!clean) return '';
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(clean));
  return Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function dedupeSubscriptions(subs) {
  const list = Array.isArray(subs) ? subs : [];
  const parseTs = (sub) => {
    const t = Date.parse(sub?.updatedAt || '');
    return Number.isFinite(t) ? t : 0;
  };

  // 1. Deduplicate by exact endpoint first (keep newest updatedAt)
  const byEndpoint = new Map();
  for (const raw of list) {
    if (!raw || !raw.endpoint) continue;
    const ep = String(raw.endpoint).trim();
    const prev = byEndpoint.get(ep);
    if (!prev || parseTs(raw) >= parseTs(prev)) {
      byEndpoint.set(ep, raw);
    }
  }

  // 2. For authenticated users, keep only the newest subscription per (userId, platform)
  const newestByUserPlatform = new Map();
  for (const sub of byEndpoint.values()) {
    const uid = sub?.userId ? String(sub.userId).trim() : '';
    if (!uid) continue;
    const key = `${uid}::${detectPlatform(sub.endpoint)}`;
    const prev = newestByUserPlatform.get(key);
    if (!prev || parseTs(sub) >= parseTs(prev)) {
      newestByUserPlatform.set(key, sub);
    }
  }

  const kept = [];
  for (const sub of byEndpoint.values()) {
    const uid = sub?.userId ? String(sub.userId).trim() : '';
    if (!uid) {
      kept.push(sub);
    } else {
      const key = `${uid}::${detectPlatform(sub.endpoint)}`;
      if (newestByUserPlatform.get(key) === sub) {
        kept.push(sub);
      }
    }
  }
  return kept;
}

export function resolveMemberName(userId, profileMap) {
  const id = userId ? String(userId).trim() : '';
  const profile = id ? profileMap.get(id) : null;
  if (profile?.full_name) return String(profile.full_name);
  if (id) return `Member (${id.slice(0, 8)})`;
  return 'Signed-out device';
}

export async function fetchProfileMapByIds(supa, userIds, bearerToken, serviceRoleKey) {
  const uniqueIds = [...new Set(
    (userIds || [])
      .map((id) => String(id || '').trim())
      .filter((id) => UUID_REGEX.test(id))
  )];
  const map = new Map();
  if (uniqueIds.length === 0) return map;

  const svcKey = serviceRoleKey || supa.serviceKey || '';
  const apiKey = svcKey || supa.anonKey;
  const authToken = svcKey || bearerToken || supa.anonKey;
  try {
    let resp = await fetch(
      `${supa.url}/rest/v1/profiles?id=in.(${uniqueIds.join(',')})&select=id,full_name,primary_team,role`,
      {
        headers: {
          'apikey': apiKey,
          'Authorization': `Bearer ${authToken}`
        }
      }
    );
    if (!resp.ok && svcKey && bearerToken) {
      resp = await fetch(
        `${supa.url}/rest/v1/profiles?id=in.(${uniqueIds.join(',')})&select=id,full_name,primary_team,role`,
        {
          headers: {
            'apikey': supa.anonKey,
            'Authorization': `Bearer ${bearerToken}`
          }
        }
      );
    }
    if (resp.ok) {
      const rows = await resp.json();
      if (Array.isArray(rows)) {
        for (const r of rows) {
          if (r?.id) map.set(String(r.id), r);
        }
      }
    }
  } catch (e) {}
  return map;
}

export function normalizeTopics(raw) {
  return {
    teamSheets: raw?.teamSheets !== false,
    availability: raw?.availability !== false,
    fantasy: raw?.fantasy !== false
  };
}

export function validateSubscriptionPayload(body) {
  const sub = body?.subscription || body;
  const endpoint = String(sub?.endpoint || '').trim();
  const p256dh = String(sub?.keys?.p256dh || '').trim();
  const auth = String(sub?.keys?.auth || '').trim();

  if (!endpoint || endpoint.length > 1000) {
    throw new Error('Missing or oversized push endpoint URL.');
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(endpoint);
  } catch (e) {
    throw new Error('Invalid push endpoint URL.');
  }
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Push endpoint must use HTTPS.');
  }
  const host = parsedUrl.hostname.toLowerCase();
  const ALLOWED_PUSH_HOST =
    host === 'fcm.googleapis.com' ||
    host === 'android.googleapis.com' ||
    host.endsWith('.push.services.mozilla.com') ||
    host.endsWith('.push.apple.com') ||
    host.endsWith('.notify.windows.com') ||
    host === 'wns2-par02p.notify.windows.com';
  if (!ALLOWED_PUSH_HOST) {
    throw new Error('Push endpoint host is not a recognized browser push service.');
  }

  const pubBytes = base64UrlDecode(p256dh);
  const authBytes = base64UrlDecode(auth);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid subscription p256dh key.');
  }
  if (authBytes.length !== 16) {
    throw new Error('Invalid subscription auth key.');
  }

  return {
    endpoint,
    keys: { p256dh, auth },
    topics: normalizeTopics(body?.topics),
    userId: body?.userId ? String(body.userId).trim().slice(0, 80) : null,
    primaryTeam: body?.primaryTeam ? String(body.primaryTeam).trim().slice(0, 60) : null,
    updatedAt: new Date().toISOString()
  };
}

export async function verifyAuthorizedRequest(req, supa, { allowCaptain = true } = {}) {
  const res = await verifyRoleRequest(req, {
    SUPABASE_URL: supa?.url,
    SUPABASE_ANON_KEY: supa?.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: supa?.serviceKey,
    ADMIN_SECRET: supa?.adminSecret
  }, allowCaptain ? 'captain' : 'admin');

  if (!res.authorized) {
    return {
      authorized: false,
      status: res.status || 401,
      error: res.error || (allowCaptain
        ? 'Unauthorized: Captain or Admin login required.'
        : 'Unauthorized: Club Admin login required.')
    };
  }

  const metaName = String(res.user?.user_metadata?.full_name || '').trim();
  const email = String(res.user?.email || '').trim();
  return {
    authorized: true,
    role: res.role || 'admin',
    token: res.token || null,
    userName: metaName || email || (res.role === 'admin' ? 'Club Admin' : 'Club Captain'),
    userId: res.user?.id || null
  };
}

export async function verifyAdminOnlyRequest(req, supa) {
  return verifyAuthorizedRequest(req, supa, { allowCaptain: false });
}

/**
 * Send a Web Push broadcast across stored subscriptions filtered by topic.
 * Automatically prunes expired (404 / 410) browser endpoints and logs delivery recipients.
 */
export async function sendClubPushBroadcast(env, payload) {
  const vapid = getVapidConfig(env);
  if (!vapid.configured) {
    return {
      configured: false,
      reason: 'vapid_not_configured',
      targeted: 0,
      delivered: 0,
      failed: 0,
      pruned: 0
    };
  }

  const supa = getSupabaseEnv(env);
  const row = await fetchConfigRow(supa, CONFIG_HEADING);
  const allSubs = parseJsonArray(row);
  const topic = ALLOWED_TOPICS.has(payload?.topic) ? payload.topic : 'all';

  // Filter out deleted or unapproved user subscriptions (#5)
  const blockedIds = new Set();
  if (supa.serviceKey) {
    try {
      const delRow = await fetchConfigRow(supa, '__owcc_deleted_profiles__');
      const rawDel = delRow?.commentary ? JSON.parse(delRow.commentary) : null;
      const list = Array.isArray(rawDel) ? rawDel : (Array.isArray(rawDel?.deletedIds) ? rawDel.deletedIds : []);
      list.forEach(id => blockedIds.add(String(id)));
    } catch (e) {}
    try {
      const unappResp = await fetch(`${supa.url}/rest/v1/profiles?approved=eq.false&select=id`, {
        headers: { 'apikey': supa.dbKey, 'Authorization': `Bearer ${supa.dbKey}` }
      });
      if (unappResp.ok) {
        const rows = await unappResp.json();
        if (Array.isArray(rows)) rows.forEach(r => { if (r?.id) blockedIds.add(String(r.id)); });
      }
    } catch (e) {}
  }

  const targets = allSubs.filter((sub) => {
    if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return false;
    if (sub.userId && blockedIds.has(String(sub.userId))) return false;
    if (topic === 'all') return true;
    return sub.topics?.[topic] !== false;
  });

  if (targets.length === 0) {
    return {
      configured: true,
      reason: 'no_matching_subscribers',
      targeted: 0,
      delivered: 0,
      failed: 0,
      pruned: 0
    };
  }

  const message = {
    title: String(payload?.title || 'Old Wilsonians CC').slice(0, 100),
    body: String(payload?.body || '').slice(0, 240),
    url: String(payload?.url || '/team-sheets.html'),
    topic,
    tag: String(payload?.tag || `owcc-${topic}`).slice(0, 80),
    openMessages: Boolean(payload?.openMessages)
  };

  let delivered = 0;
  let failed = 0;
  const goneEndpoints = new Set();
  const recipients = [];

  for (let i = 0; i < targets.length; i += 20) {
    const batch = targets.slice(i, i + 20);
    const settled = await Promise.allSettled(
      batch.map((sub) => sendSingleWebPush(sub, message, vapid))
    );
    settled.forEach((result, idx) => {
      const sub = batch[idx];
      let wasDelivered = false;
      const entry = {
        userId: sub.userId || null,
        platform: detectPlatform(sub.endpoint),
        delivered: false
      };
      if (result.status === 'fulfilled') {
        if (result.value.ok) {
          delivered += 1;
          wasDelivered = true;
          entry.delivered = true;
        } else {
          failed += 1;
          entry.status = result.value.status;
          if (result.value.gone) goneEndpoints.add(sub.endpoint);
        }
      } else {
        failed += 1;
        entry.error = String(result.reason?.message || 'Push request failed').slice(0, 120);
      }
      entry.delivered = wasDelivered;
      recipients.push(entry);
    });
  }

  let pruned = 0;
  if (goneEndpoints.size > 0) {
    const remaining = allSubs.filter((s) => !goneEndpoints.has(s?.endpoint));
    pruned = allSubs.length - remaining.length;
    if (pruned > 0) {
      await saveConfigRow(supa, remaining, row, CONFIG_HEADING);
    }
  }

  try {
    const logRow = await fetchConfigRow(supa, LOG_HEADING);
    const logs = parseJsonArray(logRow);
    logs.unshift({
      sentAt: new Date().toISOString(),
      source: String(payload?.source || 'broadcast').slice(0, 40),
      topic,
      title: message.title,
      body: message.body,
      url: message.url,
      targeted: targets.length,
      delivered,
      failed,
      pruned,
      recipients
    });
    await saveConfigRow(
      supa,
      logs.slice(0, MAX_LOG_ENTRIES),
      logRow,
      LOG_HEADING,
      { opposition: 'Web Push Delivery Log', scoresSummary: 'PWA Web Push Delivery History' }
    );
  } catch (logErr) {
    // Delivery log failures must never block push sends
  }

  return {
    configured: true,
    targeted: targets.length,
    delivered,
    failed,
    pruned
  };
}
