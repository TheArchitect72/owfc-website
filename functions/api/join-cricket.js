// Cloudflare Pages Serverless Function for Prospective New Member Registration
// Securely stores applicant records in Supabase and sends email notifications to the.architect@owcc.co.uk
// IMPORTANT: GET requests are strictly locked behind admin authentication to protect applicant privacy.

import { verifyRoleRequest, getSupaConfig, getDbHeaders, getCorsOrigin } from '../_shared/auth.js';

export async function onRequest(context) {
  const { request, env } = context;

  const supa = getSupaConfig(env);
  const SUPABASE_URL = supa.url;
  const SUPABASE_ANON_KEY = supa.dbKey;
  const NOTIFICATION_EMAIL = env.MEMBERSHIP_NOTIFICATION_EMAIL || 'the.architect@owcc.co.uk';
  const CONFIG_HEADING = '__owcc_new_member__';

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': getCorsOrigin(request),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers });
  }

  function isUkCountry(value) {
    const normalized = String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[.,]/g, ' ')
      .replace(/\s+/g, ' ');
    if (!normalized) return false;
    return [
      'uk',
      'u k',
      'united kingdom',
      'great britain',
      'gb',
      'britain',
      'england',
      'scotland',
      'wales',
      'northern ireland',
      'united kingdom of great britain and northern ireland'
    ].includes(normalized);
  }

  function isValidPastOrTodayIsoDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      return false;
    }
    const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
    return iso >= '1920-01-01' && iso <= todayIso;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // GET: Fetch prospective member applications (LOCKED BEHIND ADMIN AUTHENTICATION)
  if (request.method === 'GET') {
    try {
      const url = new URL(request.url);
      const auth = await verifyRoleRequest(request, env, 'admin');
      if (!auth.authorized) {
        return new Response(JSON.stringify({
          error: auth.error || 'Unauthorized. Prospective member records can only be accessed by authenticated club administrators.',
          status: 'unauthorized'
        }), {
          status: auth.status || 401,
          headers
        });
      }

      const format = url.searchParams.get('format') || 'json';

      const resp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports?heading=eq.${CONFIG_HEADING}&order=created_at.desc&select=*`, {
        headers: getDbHeaders(supa)
      });

      if (!resp.ok) {
        throw new Error(`Supabase query failed: ${resp.status}`);
      }

      const rows = await resp.json();
      const applications = (rows || []).map(r => {
        let details = {};
        if (r.commentary) {
          try {
            details = JSON.parse(r.commentary);
          } catch (e) {
            details = { notes: r.commentary };
          }
        }
        return {
          id: r.id,
          name: r.author_name || details.name || 'Unknown',
          dateOfBirth: details.dateOfBirth || '',
          email: r.author_email || details.email || '',
          phone: details.phone || '',
          countryOfBirth: details.countryOfBirth || details.nationality || r.venue || '',
          ukResidencyDuration: details.ukResidencyDuration || '',
          registeredOtherClub: details.registeredOtherClub || (details.lastClub && details.lastClub !== 'None' ? 'Legacy' : ''),
          registeredClubName: details.registeredClubName || details.lastClub || (r.opposition && r.opposition !== 'Not registered elsewhere' && r.opposition !== 'None' ? r.opposition : ''),
          skills: details.skills || (r.team ? r.team.split(', ') : []),
          clubOffers: Array.isArray(details.clubOffers) ? details.clubOffers : [],
          clubOffersOther: details.clubOffersOther || '',
          preferredFormat: details.preferredFormat || '',
          notes: details.notes || '',
          status: r.status || 'pending',
          submittedAt: r.created_at || details.submittedAt || new Date().toISOString()
        };
      });

      // CSV Export (Authenticated Admin Only)
      if (format === 'csv') {
        const csvHeader = 'ID,Submission Date,Name,Date of Birth,Email,Phone,Country of Birth,Time Lived in UK,Registered With Another Club,Current Registered Club,Skills,Club Offers / Volunteering,Other Offer Details,Preferred Format,Notes,Status\n';
        const csvRows = applications.map(a => {
          const escapeCsv = (val) => {
            let str = String(val || '');
            if (/^[=+\-@\t\r]/.test(str.trimStart())) {
              str = `'${str}`;
            }
            return `"${str.replace(/"/g, '""')}"`;
          };
          return [
            escapeCsv(a.id),
            escapeCsv(a.submittedAt),
            escapeCsv(a.name),
            escapeCsv(a.dateOfBirth),
            escapeCsv(a.email),
            escapeCsv(a.phone),
            escapeCsv(a.countryOfBirth),
            escapeCsv(a.ukResidencyDuration || (isUkCountry(a.countryOfBirth) ? 'Born in UK' : '')),
            escapeCsv(a.registeredOtherClub),
            escapeCsv(a.registeredClubName),
            escapeCsv(Array.isArray(a.skills) ? a.skills.join('; ') : a.skills),
            escapeCsv(Array.isArray(a.clubOffers) ? a.clubOffers.join('; ') : a.clubOffers),
            escapeCsv(a.clubOffersOther),
            escapeCsv(a.preferredFormat),
            escapeCsv(a.notes),
            escapeCsv(a.status)
          ].join(',');
        }).join('\n');

        return new Response(csvHeader + csvRows, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="owcc-new-members-export.csv"',
            'Access-Control-Allow-Origin': getCorsOrigin(request)
          }
        });
      }

      return new Response(JSON.stringify({
        status: 'ok',
        count: applications.length,
        applications
      }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message, applications: [] }), {
        status: 500,
        headers
      });
    }
  }

  // POST: Submit a new prospective member application
  if (request.method === 'POST') {
    try {
      const body = await request.json();
      if (body && typeof body.website === 'string' && body.website.trim() !== '') {
        return new Response(JSON.stringify({ error: 'Invalid submission.' }), { status: 400, headers });
      }
      if (env.TURNSTILE_SECRET_KEY) {
        const tsToken = String(body?.turnstileToken || '').trim();
        if (!tsToken) {
          return new Response(JSON.stringify({ error: 'Please complete the human verification check.' }), { status: 400, headers });
        }
        const tsResp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            secret: env.TURNSTILE_SECRET_KEY,
            response: tsToken
          })
        });
        const tsData = await tsResp.json().catch(() => ({}));
        if (!tsData.success) {
          return new Response(JSON.stringify({ error: 'Human verification failed. Please try again.' }), { status: 403, headers });
        }
      }
      const {
        name = '',
        email = '',
        phone = '',
        dateOfBirth = '',
        countryOfBirth = '',
        nationality = '',
        ukResidencyDuration = '',
        registeredOtherClub = '',
        registeredClubName = '',
        skills = [],
        clubOffers = [],
        clubOffersOther = '',
        preferredFormat = '',
        notes = ''
      } = body || {};

      const cleanName = String(name || '').trim().slice(0, 120);
      const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 160);
      const cleanPhone = String(phone || '').trim().slice(0, 40);
      const cleanDob = String(dateOfBirth || '').trim().slice(0, 20);
      const resolvedCountry = String(countryOfBirth || nationality || '').trim().slice(0, 100);
      const bornInUk = isUkCountry(resolvedCountry);
      const cleanUkDuration = bornInUk ? '' : String(ukResidencyDuration || '').trim().slice(0, 100);
      const cleanRegOther = String(registeredOtherClub || '').trim().slice(0, 20);
      const cleanRegClub = cleanRegOther === 'Yes' ? String(registeredClubName || '').trim().slice(0, 120) : '';
      const cleanFormat = String(preferredFormat || '').trim().slice(0, 80);
      const cleanNotes = String(notes || '').trim().slice(0, 2000);
      const rawOffers = Array.isArray(clubOffers) ? clubOffers : [clubOffers].filter(Boolean);
      const offersArray = [...new Set(rawOffers.map(o => String(o || '').trim().slice(0, 60)).filter(Boolean))].slice(0, 20);
      const hasOtherOffer = offersArray.includes('Other');
      const cleanOffersOther = hasOtherOffer ? String(clubOffersOther || '').trim().slice(0, 500) : '';

      if (!cleanName || !cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return new Response(JSON.stringify({ error: 'A valid name and email address are required.' }), {
          status: 400,
          headers
        });
      }

      if (!isValidPastOrTodayIsoDate(cleanDob)) {
        return new Response(JSON.stringify({ error: 'A valid date of birth (YYYY-MM-DD) is required.' }), {
          status: 400,
          headers
        });
      }

      if (!resolvedCountry) {
        return new Response(JSON.stringify({ error: 'Country of birth is required.' }), {
          status: 400,
          headers
        });
      }

      if (!bornInUk && !cleanUkDuration) {
        return new Response(JSON.stringify({ error: 'Please enter how long you have lived in the UK.' }), {
          status: 400,
          headers
        });
      }

      if (!['Yes', 'No'].includes(cleanRegOther)) {
        return new Response(JSON.stringify({ error: 'Please indicate whether you are currently registered to play for another club (Yes or No).' }), {
          status: 400,
          headers
        });
      }

      if (cleanRegOther === 'Yes' && !cleanRegClub) {
        return new Response(JSON.stringify({ error: 'Please enter which club you are currently registered with.' }), {
          status: 400,
          headers
        });
      }

      if (hasOtherOffer && !cleanOffersOther) {
        return new Response(JSON.stringify({ error: 'Please describe how else you can support the club in the Other field.' }), {
          status: 400,
          headers
        });
      }

      const submissionDate = new Date().toISOString();
      const rawSkills = Array.isArray(skills) ? skills : [skills].filter(Boolean);
      const skillsArray = [...new Set(rawSkills.map(s => String(s || '').trim().slice(0, 60)).filter(Boolean))].slice(0, 20);
      const skillsString = skillsArray.join(', ');
      const clubOffersDisplay = offersArray
        .map(o => (o === 'Other' && cleanOffersOther ? `Other: ${cleanOffersOther}` : o))
        .join(', ');

      const fullDetails = {
        name: cleanName,
        dateOfBirth: cleanDob,
        email: cleanEmail,
        phone: cleanPhone,
        countryOfBirth: resolvedCountry,
        ukResidencyDuration: cleanUkDuration,
        registeredOtherClub: cleanRegOther,
        registeredClubName: cleanRegClub,
        skills: skillsArray,
        clubOffers: offersArray,
        clubOffersOther: cleanOffersOther,
        preferredFormat: cleanFormat,
        notes: cleanNotes,
        submittedAt: submissionDate
      };

      // 1. Insert securely into Supabase match_reports table
      const supabasePayload = {
        heading: CONFIG_HEADING,
        author_name: cleanName,
        author_email: cleanEmail,
        team: skillsString || clubOffersDisplay || 'General Member',
        venue: resolvedCountry,
        opposition: cleanRegOther === 'Yes' ? cleanRegClub : 'Not registered elsewhere',
        result: 'Application Received',
        season: new Date().getFullYear(),
        scores_summary: 'Prospective Member Inquiry',
        commentary: JSON.stringify(fullDetails),
        status: 'pending',
        match_date: submissionDate.split('T')[0]
      };

      const supaResp = await fetch(`${SUPABASE_URL}/rest/v1/match_reports`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify(supabasePayload)
      });

      let createdRecord = null;
      if (supaResp.ok) {
        const resJson = await supaResp.json();
        createdRecord = resJson && resJson[0] ? resJson[0] : null;
      } else {
        const errText = await supaResp.text();
        console.warn('Supabase insertion warning:', errText);
      }

      // 2. Dispatch Email Notification to the.architect@owcc.co.uk
      const emailSubject = `[OWCC Membership] New Prospective Member Inquiry: ${cleanName} (${skillsString || clubOffersDisplay || 'Cricket'})`;
      
      const emailHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; padding: 20px; }
            .card { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
            .header { background: #0c2340; color: #ffffff; padding: 24px; }
            .header h1 { margin: 0; font-size: 20px; font-weight: 800; }
            .header p { margin: 4px 0 0; font-size: 13px; color: #f59e0b; font-weight: 600; }
            .body { padding: 24px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 14px; }
            th { text-align: left; padding: 10px 12px; background: #f1f5f9; color: #475569; font-weight: 700; width: 38%; border-bottom: 1px solid #e2e8f0; }
            td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; color: #0f172a; }
            .badge { display: inline-block; background: #fef3c7; color: #92400e; padding: 4px 8px; border-radius: 6px; font-weight: 700; font-size: 12px; margin-right: 4px; }
            .badge-offer { display: inline-block; background: #e2e8f0; color: #0c2340; padding: 4px 8px; border-radius: 6px; font-weight: 700; font-size: 12px; margin-right: 4px; }
            .footer { padding: 16px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; text-align: center; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="header">
              <h1>🏏 New Prospective Member Inquiry</h1>
              <p>Old Wilsonians' Cricket Club • Membership Desk</p>
            </div>
            <div class="body">
              <p style="font-size: 14px; margin-top: 0;">A new prospective member has submitted their registration form on the OWCC website:</p>
              <table>
                <tr><th>Full Name</th><td><strong>${escapeHtml(cleanName)}</strong></td></tr>
                <tr><th>Date of Birth</th><td>${escapeHtml(cleanDob)}</td></tr>
                <tr><th>Email Address</th><td><a href="mailto:${escapeHtml(cleanEmail)}">${escapeHtml(cleanEmail)}</a></td></tr>
                <tr><th>Phone Number</th><td>${escapeHtml(cleanPhone || 'Not provided')}</td></tr>
                <tr><th>Country of Birth</th><td>${escapeHtml(resolvedCountry)}</td></tr>
                <tr><th>How Long Lived in UK</th><td>${bornInUk ? 'Born in UK' : escapeHtml(cleanUkDuration)}</td></tr>
                <tr><th>Registered With Another Club</th><td>${escapeHtml(cleanRegOther)}</td></tr>
                <tr><th>Registered Club Name</th><td>${cleanRegOther === 'Yes' ? escapeHtml(cleanRegClub) : 'N/A'}</td></tr>
                <tr><th>Skill &amp; Roles</th><td>${skillsArray.map(s => `<span class="badge">${escapeHtml(s)}</span>`).join('') || 'None specified'}</td></tr>
                <tr><th>Club Offers &amp; Volunteering</th><td>${offersArray.map(o => `<span class="badge-offer">${escapeHtml(o === 'Other' && cleanOffersOther ? `Other: ${cleanOffersOther}` : o)}</span>`).join('') || 'None specified'}</td></tr>
                <tr><th>Preferred Level</th><td>${escapeHtml(cleanFormat || 'Any suitable XI')}</td></tr>
                <tr><th>Notes / Message</th><td>${cleanNotes ? escapeHtml(cleanNotes).replace(/\n/g, '<br>') : 'None provided'}</td></tr>
                <tr><th>Submitted At</th><td>${escapeHtml(new Date(submissionDate).toUTCString())}</td></tr>
              </table>
            </div>
            <div class="footer">
              Old Wilsonians CC • Hayes Hill, Bromley • Secure Membership Registration Record
            </div>
          </div>
        </body>
        </html>
      `;

      let emailSent = false;
      let emailService = 'none';

      // A. Try Resend API if key available
      if (env.RESEND_API_KEY) {
        try {
          const resendResp = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${env.RESEND_API_KEY}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              from: 'OWCC Membership <membership@owcc.co.uk>',
              to: [NOTIFICATION_EMAIL],
              subject: emailSubject,
              html: emailHtml
            })
          });
          if (resendResp.ok) {
            emailSent = true;
            emailService = 'resend';
          }
        } catch (e) {
          console.warn('Resend error:', e);
        }
      }

      if (!createdRecord && !emailSent) {
        return new Response(JSON.stringify({
          error: 'Could not save your application or send notification right now. Please try again or email secretary@owcc.co.uk.'
        }), { status: 500, headers });
      }

      return new Response(JSON.stringify({
        status: 'ok',
        success: true,
        id: createdRecord ? createdRecord.id : null,
        emailSent,
        emailService,
        recipient: NOTIFICATION_EMAIL
      }), { headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers
      });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
}
