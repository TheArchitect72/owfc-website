// OWCC Cookie & Analytics Consent Manager (UK GDPR / PECR)
// Blocks Google Analytics (G-7TV3K422XG) until the visitor explicitly clicks Accept.
(function () {
  'use strict';

  var STORAGE_KEY = 'owcc_cookie_consent';
  var GA_ID = 'G-7TV3K422XG';
  var gaLoaded = false;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function () {
      window.dataLayer.push(arguments);
    };
  }

  function loadGoogleAnalytics() {
    if (gaLoaded) return;
    gaLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    window.gtag('js', new Date());
    window.gtag('config', GA_ID, { anonymize_ip: true });
  }

  function getConsent() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function setConsent(value) {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch (e) {}
  }

  function removeBanner() {
    var existing = document.getElementById('owcc-cookie-banner');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function renderBanner() {
    if (document.getElementById('owcc-cookie-banner') || !document.body) return;

    var banner = document.createElement('div');
    banner.id = 'owcc-cookie-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Cookie preferences');
    var hasVisibleLogin = Boolean(
      document.querySelector('#auth-gate:not(.hidden), #fantasy-auth-modal:not(.hidden), #auth-panel:not(.hidden), #signin-form:not(.hidden)')
    );
    banner.style.cssText = [
      'position:fixed',
      'left:16px',
      'right:16px',
      hasVisibleLogin ? 'top:calc(12px + env(safe-area-inset-top, 0px))' : 'bottom:calc(16px + env(safe-area-inset-bottom, 0px))',
      'max-width:720px',
      'margin:0 auto',
      'z-index:9999',
      'background:#111214',
      'color:#FFFFFF',
      'border:1px solid #3A3D44',
      'border-top:3px solid #F5C518',
      'border-radius:14px',
      hasVisibleLogin ? 'padding:10px 14px' : 'padding:14px 18px',
      'box-shadow:0 16px 40px rgba(0,0,0,0.45)',
      'display:flex',
      'flex-wrap:wrap',
      'align-items:center',
      'justify-content:space-between',
      'gap:12px',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'font-size:13px',
      'line-height:1.45'
    ].join(';');

    var textWrap = document.createElement('div');
    textWrap.style.cssText = 'flex:1 1 280px;min-width:0;';
    var title = document.createElement('div');
    title.style.cssText = 'font-weight:700;color:#F5C518;margin-bottom:2px;';
    title.textContent = 'Cookies & Privacy at OWCC';
    var msg = document.createElement('div');
    msg.style.cssText = 'color:#E2E8F0;font-size:12px;';
    msg.appendChild(document.createTextNode('We use essential storage for member logins and optional Google Analytics cookies to understand site visits. '));
    var privLink = document.createElement('a');
    privLink.href = '/privacy';
    privLink.textContent = 'Privacy Notice';
    privLink.style.cssText = 'color:#F5C518;text-decoration:underline;font-weight:600;';
    msg.appendChild(privLink);
    textWrap.appendChild(title);
    textWrap.appendChild(msg);

    var btnWrap = document.createElement('div');
    btnWrap.style.cssText = 'display:flex;align-items:center;gap:8px;flex-shrink:0;';

    var declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.textContent = 'Decline';
    declineBtn.style.cssText = 'padding:8px 14px;border-radius:8px;border:1px solid #64748B;background:transparent;color:#FFFFFF;font-size:12px;font-weight:700;cursor:pointer;';
    declineBtn.addEventListener('click', function () {
      setConsent('declined');
      removeBanner();
    });

    var acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.textContent = 'Accept Analytics';
    acceptBtn.style.cssText = 'padding:8px 14px;border-radius:8px;border:1px solid #F5C518;background:#F5C518;color:#111214;font-size:12px;font-weight:800;cursor:pointer;';
    acceptBtn.addEventListener('click', function () {
      setConsent('accepted');
      removeBanner();
      loadGoogleAnalytics();
    });

    btnWrap.appendChild(declineBtn);
    btnWrap.appendChild(acceptBtn);
    banner.appendChild(textWrap);
    banner.appendChild(btnWrap);
    document.body.appendChild(banner);
  }

  window.owccResetCookieConsent = function () {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    renderBanner();
  };

  var current = getConsent();
  if (current === 'accepted') {
    loadGoogleAnalytics();
  } else if (current !== 'declined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', renderBanner);
    } else {
      renderBanner();
    }
  }
})();
