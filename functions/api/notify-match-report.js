import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';
// Cloudflare Pages Serverless Function for Match Report Email Notifications
// Notifies OWCC Communications & Editorial Team upon new match report submission

export async function onRequest(context) {
  const { request, env } = context;

  // Standard caching & CORS headers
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
    const reportId = String(data?.report_id || data?.id || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reportId)) {
      return new Response(JSON.stringify({ error: 'A valid report_id is required.' }), { status: 400, headers });
    }

    const supa = getSupaConfig(env);
    const dbResp = await fetch(
      `${supa.url}/rest/v1/match_reports?id=eq.${encodeURIComponent(reportId)}&limit=1&select=id,heading,team,opposition,match_date,season,venue,result,scores_summary,commentary,author_name,author_email,submitted_by,status`,
      { headers: getDbHeaders(supa) }
    );
    if (!dbResp.ok) {
      return new Response(JSON.stringify({ error: 'Could not verify match report submission.' }), { status: 502, headers });
    }
    const rows = await dbResp.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || row.status !== 'pending' || String(row.heading || '').startsWith('__owcc_')) {
      return new Response(JSON.stringify({ error: 'Pending match report submission not found.' }), { status: 404, headers });
    }

    const callerEmail = String(auth.user?.email || '').trim().toLowerCase();
    const isAuthor =
      (row.submitted_by && row.submitted_by === auth.user?.id) ||
      (row.author_email && row.author_email.toLowerCase().trim() === callerEmail);
    if (auth.role !== 'admin' && auth.role !== 'captain' && !isAuthor) {
      return new Response(JSON.stringify({ error: 'Forbidden: You can only notify for your own submission.' }), { status: 403, headers });
    }

    const heading = String(row.heading || 'Untitled Match Report');
    const team = String(row.team || '1st XI');
    const opposition = String(row.opposition || '');
    const match_date = String(row.match_date || '');
    const season = row.season || new Date().getFullYear();
    const venue = String(row.venue || 'Hayes Hill');
    const result = String(row.result || '');
    const scores_summary = String(row.scores_summary || '');
    const commentary = String(row.commentary || '');
    const author_name = String(row.author_name || 'Club Reporter');
    const author_email = String(row.author_email || '');
    const report_id = row.id;

    // Designated editorial recipients requested by OWCC
    const recipients = [
      'the.wizard@owcc.co.uk',
      'the.apprentice@owcc.co.uk',
      'the.architect@owcc.co.uk'
    ];

    // Determine current site base URL from request headers
    const reqUrl = new URL(request.url);
    const host = request.headers.get('host') || reqUrl.host;
    const protocol = request.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', '') || 'https';
    const baseUrl = `${protocol}://${host}`;
    const approvalUrl = `${baseUrl}/submit-match-report.html?tab=approvals${report_id ? '&id=' + encodeURIComponent(report_id) : ''}`;

    const subject = `[OWCC Match Report] New Submission: ${team} vs ${opposition || 'Match'} (${result})`;

    const emailHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.5; color: #0F1F3D; margin: 0; padding: 20px; background: #f8fafc; }
          .container { max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #D9D6CC; border-radius: 8px; overflow: hidden; }
          .header { background: #0F1F3D; color: #ffffff; padding: 24px; }
          .header h1 { margin: 0; font-size: 20px; font-weight: 700; color: #ffffff; }
          .header p { margin: 4px 0 0 0; font-size: 13px; color: #C9A227; }
          .body { padding: 24px; }
          .tag { display: inline-block; background: #0F1F3D; color: #ffffff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; margin-right: 6px; }
          .result-box { background: #F4F2EC; border: 1px solid #D9D6CC; padding: 14px; border-radius: 6px; margin: 16px 0; }
          .result-title { font-size: 11px; text-transform: uppercase; color: #556070; font-weight: 700; }
          .result-val { font-size: 16px; font-weight: 700; color: #0F1F3D; margin-top: 2px; }
          .meta-table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px; }
          .meta-table td { padding: 6px 0; border-bottom: 1px solid #f1f5f9; }
          .meta-label { color: #556070; font-weight: 600; width: 130px; }
          .meta-val { color: #0F1F3D; font-weight: 500; }
          .commentary-box { background: #ffffff; border-left: 4px solid #C9A227; padding: 12px 16px; margin: 16px 0; font-size: 13px; color: #334155; line-height: 1.6; }
          .cta-btn { display: inline-block; background: #0F1F3D; color: #ffffff !important; padding: 12px 24px; text-decoration: none; font-size: 13px; font-weight: 700; border-radius: 6px; margin-top: 16px; }
          .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; font-size: 11px; color: #64748b; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>New Match Report Submitted</h1>
            <p>Old Wilsonians Cricket Club Editorial Queue</p>
          </div>
          <div class="body">
            <p style="font-size: 14px; color: #334155;">
              A new match report has been submitted to the club website and is waiting for your review and approval.
            </p>

            <h2 style="font-size: 18px; margin: 16px 0 6px 0; color: #0F1F3D;">${escapeHtml(heading)}</h2>
            <div>
              <span class="tag">${escapeHtml(team)}</span>
              <span style="font-size: 12px; color: #64748b;">${escapeHtml(match_date)} • Season ${escapeHtml(String(season))} • ${escapeHtml(venue)}</span>
            </div>

            <div class="result-box">
              <div class="result-title">Match Result</div>
              <div class="result-val">${escapeHtml(result)}</div>
              ${scores_summary ? `<div style="font-family: monospace; font-size: 12px; color: #475569; margin-top: 4px;">${escapeHtml(scores_summary)}</div>` : ''}
            </div>

            <table class="meta-table">
              <tr>
                <td class="meta-label">Opposition:</td>
                <td class="meta-val">${escapeHtml(opposition || 'N/A')}</td>
              </tr>
              <tr>
                <td class="meta-label">Reported By:</td>
                <td class="meta-val"><strong>${escapeHtml(author_name)}</strong> ${author_email ? `(&lt;${escapeHtml(author_email)}&gt;)` : ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Submitted At:</td>
                <td class="meta-val">${new Date().toUTCString()}</td>
              </tr>
            </table>

            <div style="font-size: 12px; font-weight: 700; color: #0F1F3D; margin-top: 16px;">Commentary Preview:</div>
            <div class="commentary-box">
              ${escapeHtml(commentary).replace(/\n\n+/g, '<br><br>').replace(/\n/g, '<br>')}
            </div>

            <div style="text-align: center; margin: 24px 0 12px 0;">
              <a href="${approvalUrl}" class="cta-btn">
                Open Admin Portal & Approve Report &rarr;
              </a>
            </div>
            <p style="text-align: center; font-size: 11px; color: #64748b;">
              Or copy this URL: <a href="${approvalUrl}" style="color: #0F1F3D;">${approvalUrl}</a>
            </p>
          </div>
          <div class="footer">
            Old Wilsonians Cricket Club &bull; Hayes Hill, Hayes, Bromley BR2 7HN<br>
            Automated notification delivered to the club editorial team.
          </div>
        </div>
      </body>
      </html>
    `;

    const emailText = `
[OWCC Match Report Submission]
A new match report has been submitted to the editorial queue.

Headline: ${heading}
Team: ${team}
Opposition: ${opposition || 'N/A'}
Date: ${match_date} (Season ${season})
Venue: ${venue}
Result: ${result}
Scores: ${scores_summary || 'N/A'}
Reported by: ${author_name} ${author_email ? '(' + author_email + ')' : ''}

Commentary:
${commentary}

---
Review and approve this report in the admin portal:
${approvalUrl}
    `.trim();

    let dispatchResult = { delivered: false, provider: 'none' };

    // 1. Try Resend if configured
    if (env.RESEND_API_KEY) {
      try {
        const fromEmail = env.RESEND_FROM || 'OWCC Match Centre <reports@owcc.co.uk>';
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${env.RESEND_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: fromEmail,
            to: recipients,
            subject: subject,
            html: emailHtml,
            text: emailText
          })
        });

        if (resendRes.ok) {
          const resendData = await resendRes.json();
          dispatchResult = { delivered: true, provider: 'resend', id: resendData.id };
        } else {
          const errText = await resendRes.text();
          console.warn('Resend API response error:', errText);
        }
      } catch (err) {
        console.warn('Resend dispatch error:', err);
      }
    }

    // 2. Try SendGrid if configured and not yet delivered
    if (!dispatchResult.delivered && env.SENDGRID_API_KEY) {
      try {
        const sgRes = await fetch('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${env.SENDGRID_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            personalizations: [{ to: recipients.map(email => ({ email })) }],
            from: { email: env.SENDGRID_FROM || 'reports@owcc.co.uk', name: 'OWCC Match Centre' },
            subject: subject,
            content: [
              { type: 'text/plain', value: emailText },
              { type: 'text/html', value: emailHtml }
            ]
          })
        });

        if (sgRes.ok) {
          dispatchResult = { delivered: true, provider: 'sendgrid' };
        }
      } catch (err) {
        console.warn('SendGrid dispatch error:', err);
      }
    }

    // 3. Try Webhook if configured
    if (env.NOTIFY_WEBHOOK_URL) {
      try {
        await fetch(env.NOTIFY_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subject,
            recipients,
            data,
            approvalUrl
          })
        });
      } catch (err) {
        console.warn('Webhook dispatch error:', err);
      }
    }

    return new Response(JSON.stringify({
      success: true,
      recipients,
      subject,
      approvalUrl,
      dispatch: dispatchResult,
      message: dispatchResult.delivered 
        ? 'Notification email dispatched successfully.' 
        : 'Notification recorded. (Set RESEND_API_KEY in Cloudflare Pages for live external delivery).'
    }), {
      status: 200,
      headers
    });

  } catch (error) {
    return new Response(JSON.stringify({
      error: 'Failed to process email notification',
      details: error.message
    }), {
      status: 500,
      headers
    });
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
