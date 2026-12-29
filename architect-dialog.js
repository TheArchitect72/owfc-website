/**
 * The Architect Dialog System
 * Replaces native browser alert() dialogs ("owcc-website.pages.dev says")
 * with a custom branded modal: "The Architect says..."
 */
(function() {
  const alertQueue = [];
  let isAlertOpen = false;
  let currentResolve = null;

  function ensureModalDOM() {
    let modal = document.getElementById('architect-alert-modal');
    if (modal) return modal;

    if (!document.body) {
      return null;
    }

    modal = document.createElement('div');
    modal.id = 'architect-alert-modal';
    modal.className = 'fixed inset-0 z-[99999] bg-slate-950/85 backdrop-blur-md hidden flex items-center justify-center p-4 transition-opacity duration-200';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'architect-alert-title');

    modal.innerHTML = `
      <div id="architect-alert-backdrop" class="fixed inset-0 cursor-pointer"></div>
      <div class="relative max-w-lg w-full bg-slate-900 border-2 border-amber-400/60 rounded-3xl shadow-2xl overflow-hidden text-slate-100 transform transition-all duration-200 scale-95 opacity-0 ring-1 ring-white/10" id="architect-alert-card" style="box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 35px rgba(245, 158, 11, 0.15);">
        
        <!-- Header -->
        <div class="bg-gradient-to-r from-slate-950 via-[#0B1A30] to-amber-950/80 p-4 sm:p-5 border-b border-amber-500/20 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center font-black text-xl shadow-lg ring-2 ring-amber-300/40 select-none">
              🏛️
            </div>
            <div>
              <h3 id="architect-alert-title" class="text-base sm:text-lg font-black text-white tracking-tight flex items-center gap-1.5">
                The Architect says...
              </h3>
              <p class="text-[11px] font-semibold text-amber-300 tracking-wider uppercase">Old Wilsonians CC</p>
            </div>
          </div>
          <button 
            type="button" 
            id="architect-alert-close-btn"
            class="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
            aria-label="Close dialog"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>

        <!-- Body Message -->
        <div class="p-5 sm:p-6 text-sm text-slate-200 leading-relaxed max-h-[60vh] overflow-y-auto">
          <div id="architect-alert-message" class="whitespace-pre-line font-medium break-words space-y-2"></div>
        </div>

        <!-- Footer -->
        <div class="p-4 sm:p-5 bg-slate-950/70 border-t border-white/10 flex justify-end">
          <button 
            type="button" 
            id="architect-alert-ok-btn"
            class="w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 shadow-lg shadow-amber-500/25 active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Understood</span>
            <span class="text-xs opacity-75 font-normal">↵</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const closeAlert = () => {
      const card = document.getElementById('architect-alert-card');
      if (card) {
        card.classList.add('scale-95', 'opacity-0');
        card.classList.remove('scale-100', 'opacity-100');
      }
      setTimeout(() => {
        modal.classList.add('hidden');
        isAlertOpen = false;
        
        if (typeof currentResolve === 'function') {
          const res = currentResolve;
          currentResolve = null;
          res();
        }

        // Process next queued alert if any
        if (alertQueue.length > 0) {
          const next = alertQueue.shift();
          showAlert(next.message, next.resolve, next.title);
        }
      }, 150);
    };

    document.getElementById('architect-alert-ok-btn').addEventListener('click', closeAlert);
    document.getElementById('architect-alert-close-btn').addEventListener('click', closeAlert);
    document.getElementById('architect-alert-backdrop').addEventListener('click', closeAlert);

    window.addEventListener('keydown', (e) => {
      if (!isAlertOpen) return;
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        closeAlert();
      }
    });

    return modal;
  }

  function showAlert(message, resolve, title) {
    if (isAlertOpen) {
      alertQueue.push({ message, resolve, title });
      return;
    }

    let modal = ensureModalDOM();
    if (!modal) {
      // Body not ready yet
      window.addEventListener('DOMContentLoaded', () => showAlert(message, resolve, title));
      return;
    }

    isAlertOpen = true;
    currentResolve = resolve;

    const titleEl = document.getElementById('architect-alert-title');
    const msgEl = document.getElementById('architect-alert-message');
    const card = document.getElementById('architect-alert-card');
    const okBtn = document.getElementById('architect-alert-ok-btn');

    if (titleEl) {
      titleEl.textContent = title || 'The Architect says...';
    }

    if (msgEl) {
      msgEl.textContent = String(message != null ? (message.message || message) : '');
    }

    modal.classList.remove('hidden');

    requestAnimationFrame(() => {
      if (card) {
        card.classList.remove('scale-95', 'opacity-0');
        card.classList.add('scale-100', 'opacity-100');
      }
      if (okBtn) {
        okBtn.focus();
      }
    });
  }

  // Pre-mount modal as soon as DOM is ready so styles are primed
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', ensureModalDOM);
  } else {
    ensureModalDOM();
  }

  // Define global function
  window.showArchitectAlert = function(message, title = 'The Architect says...') {
    return new Promise((resolve) => {
      showAlert(message, resolve, title);
    });
  };

  // Override window.alert so all existing calls to alert() automatically show "The Architect says..."
  window.alert = function(message) {
    window.showArchitectAlert(message);
  };

  // ========================================================
  // CONFIRMATION DIALOG (THE ARCHITECT CONFIRM / WARNING)
  // ========================================================
  let isConfirmOpen = false;
  let currentConfirmResolve = null;

  function ensureConfirmModalDOM() {
    let modal = document.getElementById('architect-confirm-modal');
    if (modal) return modal;

    if (!document.body) {
      return null;
    }

    modal = document.createElement('div');
    modal.id = 'architect-confirm-modal';
    modal.className = 'fixed inset-0 z-[99999] bg-slate-950/85 backdrop-blur-md hidden flex items-center justify-center p-4 transition-opacity duration-200';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'architect-confirm-title');

    modal.innerHTML = `
      <div id="architect-confirm-backdrop" class="fixed inset-0 cursor-pointer"></div>
      <div class="relative max-w-lg w-full bg-slate-900 border-2 border-amber-400/60 rounded-3xl shadow-2xl overflow-hidden text-slate-100 transform transition-all duration-200 scale-95 opacity-0 ring-1 ring-white/10" id="architect-confirm-card" style="box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 35px rgba(245, 158, 11, 0.15);">
        
        <!-- Header -->
        <div class="bg-gradient-to-r from-slate-950 via-[#0B1A30] to-amber-950/80 p-4 sm:p-5 border-b border-amber-500/20 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div id="architect-confirm-icon" class="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center font-black text-xl shadow-lg ring-2 ring-amber-300/40 select-none">
              🏛️
            </div>
            <div>
              <h3 id="architect-confirm-title" class="text-base sm:text-lg font-black text-white tracking-tight flex items-center gap-1.5">
                The Architect says...
              </h3>
              <p id="architect-confirm-sub" class="text-[11px] font-semibold text-amber-300 tracking-wider uppercase">Old Wilsonians CC</p>
            </div>
          </div>
          <button 
            type="button" 
            id="architect-confirm-close-btn"
            class="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
            aria-label="Close dialog"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>

        <!-- Body Message -->
        <div class="p-5 sm:p-6 text-sm text-slate-200 leading-relaxed max-h-[60vh] overflow-y-auto">
          <div id="architect-confirm-message" class="whitespace-pre-line font-medium break-words space-y-2"></div>
        </div>

        <!-- Footer -->
        <div class="p-4 sm:p-5 bg-slate-950/70 border-t border-white/10 flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5">
          <button 
            type="button" 
            id="architect-confirm-cancel-btn"
            class="w-full sm:w-auto px-5 py-2.5 rounded-xl font-bold text-sm bg-white/10 hover:bg-white/20 text-slate-300 transition cursor-pointer"
          >
            Cancel
          </button>
          <button 
            type="button" 
            id="architect-confirm-ok-btn"
            class="w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white shadow-lg shadow-rose-500/25 active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <span id="architect-confirm-ok-text">Confirm</span>
            <span class="text-xs opacity-75 font-normal">↵</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const closeConfirm = (result) => {
      const card = document.getElementById('architect-confirm-card');
      if (card) {
        card.classList.add('scale-95', 'opacity-0');
        card.classList.remove('scale-100', 'opacity-100');
      }
      setTimeout(() => {
        modal.classList.add('hidden');
        isConfirmOpen = false;
        
        if (typeof currentConfirmResolve === 'function') {
          const res = currentConfirmResolve;
          currentConfirmResolve = null;
          res(Boolean(result));
        }
      }, 150);
    };

    document.getElementById('architect-confirm-ok-btn').addEventListener('click', () => closeConfirm(true));
    document.getElementById('architect-confirm-cancel-btn').addEventListener('click', () => closeConfirm(false));
    document.getElementById('architect-confirm-close-btn').addEventListener('click', () => closeConfirm(false));
    document.getElementById('architect-confirm-backdrop').addEventListener('click', () => closeConfirm(false));

    window.addEventListener('keydown', (e) => {
      if (!isConfirmOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeConfirm(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        closeConfirm(true);
      }
    });

    return modal;
  }

  function showConfirm(message, resolve, options = {}) {
    let modal = ensureConfirmModalDOM();
    if (!modal) {
      window.addEventListener('DOMContentLoaded', () => showConfirm(message, resolve, options));
      return;
    }

    isConfirmOpen = true;
    currentConfirmResolve = resolve;

    const titleEl = document.getElementById('architect-confirm-title');
    const subEl = document.getElementById('architect-confirm-sub');
    const msgEl = document.getElementById('architect-confirm-message');
    const card = document.getElementById('architect-confirm-card');
    const okTextEl = document.getElementById('architect-confirm-ok-text');
    const cancelBtn = document.getElementById('architect-confirm-cancel-btn');
    const okBtn = document.getElementById('architect-confirm-ok-btn');

    if (titleEl) {
      titleEl.textContent = options.title || 'The Architect says...';
    }
    if (subEl && options.subtitle) {
      subEl.textContent = options.subtitle;
    }

    if (msgEl) {
      msgEl.textContent = String(message != null ? (message.message || message) : '');
    }

    if (okTextEl) {
      okTextEl.textContent = options.okText || 'Confirm';
    }

    if (cancelBtn) {
      cancelBtn.textContent = options.cancelText || 'Cancel';
    }

    if (okBtn) {
      if (options.danger !== false) {
        okBtn.className = 'w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white shadow-lg shadow-rose-500/25 active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer';
      } else {
        okBtn.className = 'w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 shadow-lg shadow-amber-500/25 active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer';
      }
    }

    modal.classList.remove('hidden');

    requestAnimationFrame(() => {
      if (card) {
        card.classList.remove('scale-95', 'opacity-0');
        card.classList.add('scale-100', 'opacity-100');
      }
      if (okBtn) {
        okBtn.focus();
      }
    });
  }

  // Pre-mount confirm modal as well
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', ensureConfirmModalDOM);
  } else {
    ensureConfirmModalDOM();
  }

  window.showArchitectConfirm = function(message, options = {}) {
    return new Promise((resolve) => {
      showConfirm(message, resolve, options);
    });
  };

  // Staging / Test Environment Indicator (Removed per user request)
  function renderStagingIndicator() {
    const existing = document.getElementById('owcc-staging-indicator');
    if (existing) existing.remove();
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', renderStagingIndicator);
  } else {
    renderStagingIndicator();
  }

  // ====================================================================
  // LIVE TEAM SHEETS NAVIGATION VISUALISATION
  // Shows a pulsing badge across site navigation ONLY when 1+ active
  // match-week team sheets are published.
  // ====================================================================
  function ensureTeamSheetNavStyles() {
    if (document.getElementById('owcc-ts-nav-styles')) return;
    const style = document.createElement('style');
    style.id = 'owcc-ts-nav-styles';
    style.textContent = `
      @keyframes owccTsPing {
        0% { transform: scale(1); opacity: 0.85; }
        75%, 100% { transform: scale(2.4); opacity: 0; }
      }
      .owcc-ts-beacon {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 7px;
        height: 7px;
        flex-shrink: 0;
      }
      .owcc-ts-beacon-ping {
        position: absolute;
        inset: 0;
        border-radius: 9999px;
        background: #a7f3d0;
        opacity: 0.85;
        animation: owccTsPing 1.6s cubic-bezier(0, 0, 0.2, 1) infinite;
      }
      .owcc-ts-beacon-core {
        position: relative;
        width: 7px;
        height: 7px;
        border-radius: 9999px;
        background: #ffffff;
      }
      .owcc-ts-nav-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        margin-left: 6px;
        padding: 2px 7px;
        border-radius: 9999px;
        background: linear-gradient(135deg, #059669, #10b981);
        color: #ffffff;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.04em;
        line-height: 1.25;
        box-shadow: 0 2px 6px rgba(5, 150, 105, 0.35);
        white-space: nowrap;
        vertical-align: middle;
        flex-shrink: 0;
      }
      .owcc-ts-burger-dot {
        position: absolute;
        top: -2px;
        right: -2px;
        width: 11px;
        height: 11px;
        border-radius: 9999px;
        background: #10b981;
        border: 2px solid #ffffff;
        box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.28);
        pointer-events: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .owcc-ts-link-highlight {
        background: rgba(254, 243, 199, 0.75) !important;
        border-radius: 0.75rem;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function createTeamSheetBeaconEl() {
    const wrap = document.createElement('span');
    wrap.className = 'owcc-ts-beacon';
    const ping = document.createElement('span');
    ping.className = 'owcc-ts-beacon-ping';
    const core = document.createElement('span');
    core.className = 'owcc-ts-beacon-core';
    wrap.appendChild(ping);
    wrap.appendChild(core);
    return wrap;
  }

  function createTeamSheetPillEl(text, tooltip) {
    const pill = document.createElement('span');
    pill.className = 'owcc-ts-nav-pill owcc-ts-injected';
    if (tooltip) pill.title = tooltip;
    pill.appendChild(createTeamSheetBeaconEl());
    const label = document.createElement('span');
    label.textContent = text;
    pill.appendChild(label);
    return pill;
  }

  function getTodayLondonIso() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function getTeamSheetWeekEndSundayIso(matchDateIso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(matchDateIso || ''))) return null;
    const parts = String(matchDateIso).split('-').map(Number);
    const y = parts[0], m = parts[1], d = parts[2];
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    const dow = dt.getUTCDay();
    const daysToSunday = dow === 0 ? 0 : 7 - dow;
    return new Date(Date.UTC(y, m - 1, d + daysToSunday)).toISOString().slice(0, 10);
  }

  function filterAndSortActiveTeamSheets(list) {
    if (!Array.isArray(list)) return [];
    const todayIso = getTodayLondonIso();
    return list
      .filter(s => {
        const weekEnd = getTeamSheetWeekEndSundayIso(s && s.matchDate);
        return Boolean(weekEnd && todayIso <= weekEnd);
      })
      .sort((a, b) => String((b && b.publishedAt) || '').localeCompare(String((a && a.publishedAt) || '')));
  }

  window.fetchOwccActiveTeamSheets = function(forceRefresh = false) {
    if (!forceRefresh && window._owccActiveTeamSheetsPromise) {
      return window._owccActiveTeamSheetsPromise;
    }

    const p = (async () => {
      let sheets = [];
      try {
        const token = (await window.OWCC_AUTH?.getAccessToken?.().catch(() => '')) || '';
        if (!token) return [];
        const resp = await fetch('/api/team-sheets', {
          headers: { 'Authorization': `Bearer ${token}` },
          cache: 'no-store'
        });
        if (resp.ok) {
          const json = await resp.json();
          if (json && Array.isArray(json.teamSheets)) {
            sheets = json.teamSheets;
          }
        }
      } catch (e) {}

      return filterAndSortActiveTeamSheets(sheets);
    })();

    window._owccActiveTeamSheetsPromise = p;
    return p;
  };

  function clearTeamSheetsNavVisualisation() {
    document.querySelectorAll('.owcc-ts-injected').forEach(el => el.remove());
    document.querySelectorAll('.owcc-ts-link-highlight').forEach(el => {
      el.classList.remove('owcc-ts-link-highlight');
    });
    document.querySelectorAll('[data-owcc-ts-titled="1"]').forEach(el => {
      const orig = el.getAttribute('data-owcc-orig-title') || '';
      if (orig) el.title = orig;
      else el.removeAttribute('title');
      el.removeAttribute('data-owcc-ts-titled');
    });
  }

  function setTempTooltip(el, tooltip) {
    if (!el.hasAttribute('data-owcc-ts-titled')) {
      el.setAttribute('data-owcc-orig-title', el.getAttribute('title') || '');
      el.setAttribute('data-owcc-ts-titled', '1');
    }
    el.title = tooltip;
  }

  function applyTeamSheetsNavVisualisation(activeSheets) {
    ensureTeamSheetNavStyles();
    clearTeamSheetsNavVisualisation();

    if (!Array.isArray(activeSheets) || activeSheets.length === 0) return;

    const count = activeSheets.length;
    const latest = activeSheets[0];
    const teamList = activeSheets.map(s => s.team).join(', ');
    const tooltip = count === 1
      ? `New team published: ${latest.team} vs ${latest.opposition}`
      : `${count} team sheets published: ${teamList}`;
    const shortPill = count === 1 ? 'NEW' : `${count} NEW`;
    const dropdownPill = count === 1 ? String(latest.team || 'NEW') : `${count} NEW`;

    // 1. Desktop top-nav Match centre trigger (button or direct link, never inside dropdown)
    document.querySelectorAll('header nav button, header nav > a, header nav a[href="matches.html"]').forEach(el => {
      if (el.closest('.dropdown-menu')) return;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!/match\s*centre/i.test(txt)) return;

      const pill = createTeamSheetPillEl(shortPill, tooltip);
      const chevron = el.querySelector('svg');
      if (chevron && chevron.parentNode === el) {
        el.insertBefore(pill, chevron);
      } else {
        el.appendChild(pill);
      }
      setTempTooltip(el, tooltip);
    });

    // 2. Desktop dropdown & mobile menu Match centre "Team sheets" links
    document.querySelectorAll('header a[data-team-sheets-nav-link="true"], #mobile-menu a[data-team-sheets-nav-link="true"]').forEach(link => {
      link.classList.add('owcc-ts-link-highlight');
      link.appendChild(createTeamSheetPillEl(dropdownPill, tooltip));
      setTempTooltip(link, tooltip);
    });

    // 3. Mobile menu hamburger button dot indicator
    document.querySelectorAll('header button[onclick*="toggleMobileMenu"]').forEach(btn => {
      if (!btn.style.position) btn.style.position = 'relative';
      const dot = document.createElement('span');
      dot.className = 'owcc-ts-burger-dot owcc-ts-injected';
      dot.title = tooltip;
      const ping = document.createElement('span');
      ping.className = 'owcc-ts-beacon-ping';
      dot.appendChild(ping);
      btn.appendChild(dot);
      setTempTooltip(btn, tooltip);
    });

    // 4. Mobile menu "Match centre" section heading / standalone link
    const mobileMenu = document.getElementById('mobile-menu');
    if (mobileMenu) {
      mobileMenu.querySelectorAll('div, h3, span, a').forEach(node => {
        if (node.children.length > 0) return;
        const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^match\s*centre(?:\s*↗)?$/i.test(txt)) {
          node.appendChild(createTeamSheetPillEl(shortPill, tooltip));
          setTempTooltip(node, tooltip);
        }
      });
    }
  }

  window.refreshOwccTeamSheetsNav = async function(forceRefresh = true) {
    try {
      const sheets = await window.fetchOwccActiveTeamSheets(forceRefresh);
      applyTeamSheetsNavVisualisation(sheets);
      return sheets;
    } catch (e) {
      return [];
    }
  };

  function initTeamSheetsNavVisualisation() {
    window.fetchOwccActiveTeamSheets(false).then(applyTeamSheetsNavVisualisation).catch(() => {});
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initTeamSheetsNavVisualisation);
  } else {
    initTeamSheetsNavVisualisation();
  }

  if (typeof window.toggleMobileMenu !== 'function') {
    window.toggleMobileMenu = function() {
      const menu = document.getElementById('mobile-menu');
      if (menu) menu.classList.toggle('hidden');
    };
  }
})();
