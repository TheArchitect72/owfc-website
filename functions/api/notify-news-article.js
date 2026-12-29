import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';
// Cloudflare Pages Serverless Function for News Article Email Notifications
// Notifies OWCC Communications & Editorial Team upon new news article submission

export async function onRequest(context) {
  const { request, env } = context;

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': getCorsOrigin(request),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed. Use POST.' }), {
      status: 405,
      headers
    });
  }

  const auth = await verifyRoleRequest(request, env, 'member');
  if (!auth.authorized) {
    return new Response(JSON.stringify({ error: auth.error || 'Authentication required.' }), {
      status: auth.status || 401,
      headers
    });
  }

  try {
    const data = await request.json();
    const articleId = String(data?.article_id || data?.id || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(articleId)) {
      return new Response(JSON.stringify({ error: 'A valid article_id is required.' }), { status: 400, headers });
    }

    const supa = getSupaConfig(env);
    const dbResp = await fetch(
      `${supa.url}/rest/v1/news_articles?id=eq.${encodeURIComponent(articleId)}&limit=1&select=id,heading,category,article_date,author_name,author_email,submitted_by,content,status`,
      { headers: getDbHeaders(supa) }
    );
    if (!dbResp.ok) {
      return new Response(JSON.stringify({ error: 'Could not verify news submission.' }), { status: 502, headers });
    }
    const rows = await dbResp.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || row.status !== 'pending') {
      return new Response(JSON.stringify({ error: 'Pending news submission not found.' }), { status: 404, headers });
    }

    const callerEmail = String(auth.user?.email || '').trim().toLowerCase();
    const isAuthor =
      (row.submitted_by && row.submitted_by === auth.user?.id) ||
      (row.author_email && row.author_email.toLowerCase().trim() === callerEmail);
    if (auth.role !== 'admin' && auth.role !== 'captain' && !isAuthor) {
      return new Response(JSON.stringify({ error: 'Forbidden: You can only notify for your own submission.' }), { status: 403, headers });
    }

    const heading = String(row.heading || 'Untitled News Article');
    const category = String(row.category || 'general');
    const article_date = String(row.article_date || '');
    const author_name = String(row.author_name || 'Club Press');
    const content = String(row.content || '');
    const article_id = row.id;

    const recipients = [
      'the.wizard@owcc.co.uk',
      'the.apprentice@owcc.co.uk',
      'the.architect@owcc.co.uk'
    ];

    const reqUrl = new URL(request.url);
    const host = request.headers.get('host') || reqUrl.host;
    const protocol = request.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', '') || 'https';
    const baseUrl = `${protocol}://${host}`;
    const approvalUrl = `${baseUrl}/submit-news.html?tab=approvals${article_id ? '&id=' + encodeURIComponent(article_id) : ''}`;

    const subject = `[OWCC News] New Submission: ${heading}`;

    // Deliver via Resend (never send member/author emails to third-party FormSubmit)
    let resendSuccess = false;
    if (env.RESEND_API_KEY) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${env.RESEND_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: 'OWCC Newsroom <noreply@owcc.co.uk>',
            to: recipients,
            subject,
            text: `New OWCC News Submission\n\nHeadline: ${heading}\nCategory: ${category}\nDate: ${article_date}\nAuthor: ${author_name}\n\n${content.substring(0, 400)}...\n\nReview & approve: ${approvalUrl}`
          })
        });
        resendSuccess = res.ok;
        if (!res.ok) {
          console.warn('Resend error status:', res.status, await res.text().catch(() => ''));
        }
      } catch (e) {
        console.warn('Resend notification dispatch failed:', e);
      }
    }

    return new Response(JSON.stringify({
      success: true,
      recipients,
      delivered: resendSuccess,
      resendConfigured: Boolean(env.RESEND_API_KEY),
      approvalUrl
    }), {
      status: 200,
      headers
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers
    });
  }
}
