/* ====================================================================
 * Old Wilsonians Football Club (OWFC) — Layer 2 PWA Shell
 * Registers Service Worker, Mobile Bottom Tab Bar, Install Prompt,
 * Update Toast, Offline Indicator & Web Push Alerts.
 * ==================================================================== */

(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var DISMISS_KEY = 'owcc_pwa_install_dismissed_at';
  var PUSH_TOPICS_KEY = 'owcc_pwa_push_topics';
  var PUSH_NUDGE_DISMISS_KEY = 'owcc_pwa_push_nudge_dismissed_at';
  var MESSAGES_CACHE_KEY = 'owcc_pwa_cached_messages';
  var MESSAGES_LAST_READ_KEY = 'owcc_pwa_messages_last_read_at';
  var START_AVAIL_KEY = 'owcc_pwa_start_availability';
  var STAY_HOME_SESSION_KEY = 'owcc_pwa_stay_home';
  var DISMISS_DURATION_MS = 14 * 24 * 60 * 60 * 1000;
  var DEFAULT_UNREAD_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
  var CORE_ALERTS_ROUTES = new Set(['home', 'team-sheets', 'availability', 'fantasy-main', 'fantasy-winter']);
  var deferredInstallPrompt = null;
  var swRegistration = null;
  var refreshingForUpdate = false;
  var lastSyncedUserSubKey = null;
  var messagesState = {
    loading: false,
    loaded: false,
    error: null,
    items: [],
    unreadCount: 0,
    lastReadBeforeOpen: null
  };
  var adminOverviewState = {
    loading: false,
    loaded: false,
    error: null,
    subscribers: [],
    recentAlerts: []
  };
  var pushState = {
    supported: false,
    configured: false,
    fetchError: false,
    publicKey: null,
    subscriberCount: 0,
    subscribed: false,
    subscription: null,
    permission: 'default',
    iosNeedsInstall: false,
    loading: true
  };

  function normalizeRoute(pathname) {
    var path = String(pathname || '/').toLowerCase();
    path = path.replace(/\/+$/, '') || '/';
    if (path === '/' || path === '/index' || path === '/index.html') return 'home';
    path = path.replace(/\.html$/, '');
    if (path === '/team-sheets') return 'team-sheets';
    if (path === '/availability') return 'availability';
    if (path === '/fantasy') return 'fantasy-main';
    if (path === '/fantasy-winter') return 'fantasy-winter';
    return 'other';
  }

  function isStandaloneMode() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
        return true;
      }
      if (window.navigator && window.navigator.standalone === true) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function isIosSafari() {
    var ua = navigator.userAgent || '';
    var isAppleMobile = /iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!isAppleMobile) return false;
    var isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|YaBrowser/i.test(ua);
    var isSafari = /Safari/i.test(ua) && !isOtherBrowser;
    return isSafari;
  }

  function isInstallDismissedRecently() {
    try {
      var raw = localStorage.getItem(DISMISS_KEY);
      if (!raw) return false;
      var ts = parseInt(raw, 10);
      if (!isNaN(ts) && (Date.now() - ts) < DISMISS_DURATION_MS) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function markInstallDismissed() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch (e) {}
  }

  function isPushNudgeDismissedRecently() {
    try {
      var raw = localStorage.getItem(PUSH_NUDGE_DISMISS_KEY);
      if (!raw) return false;
      var ts = parseInt(raw, 10);
      return !isNaN(ts) && (Date.now() - ts) < DISMISS_DURATION_MS;
    } catch (e) {}
    return false;
  }

  function markPushNudgeDismissed() {
    try {
      localStorage.setItem(PUSH_NUDGE_DISMISS_KEY, String(Date.now()));
    } catch (e) {}
  }

  function loadSavedTopics() {
    var defaults = { teamSheets: true, availability: true, fantasy: true };
    try {
      var raw = localStorage.getItem(PUSH_TOPICS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            teamSheets: parsed.teamSheets !== false,
            availability: parsed.availability !== false,
            fantasy: parsed.fantasy !== false
          };
        }
      }
    } catch (e) {}
    return defaults;
  }

  function saveTopics(topics) {
    try {
      localStorage.setItem(PUSH_TOPICS_KEY, JSON.stringify({
        teamSheets: topics.teamSheets !== false,
        availability: topics.availability !== false,
        fantasy: topics.fantasy !== false
      }));
    } catch (e) {}
  }

  function isIosDevice() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isPushSupported() {
    return typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = window.atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; i++) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function syncBottomBannerOffset() {
    var hasInstall = Boolean(document.getElementById('owcc-pwa-install-banner'));
    var hasNudge = Boolean(document.getElementById('owcc-pwa-push-nudge'));
    if (hasInstall || hasNudge) {
      document.body.classList.add('owcc-pwa-has-bottom-banner');
    } else {
      document.body.classList.remove('owcc-pwa-has-bottom-banner');
    }
  }

  function injectStyles() {
    if (document.getElementById('owcc-pwa-styles')) return;
    var style = document.createElement('style');
    style.id = 'owcc-pwa-styles';
    style.textContent = [
      '#owcc-pwa-tabbar, #owcc-pwa-fantasy-sheet, #owcc-pwa-install-banner, #owcc-pwa-ios-modal, #owcc-pwa-alerts-fab, #owcc-pwa-messages-fab, #owcc-pwa-push-nudge, #owcc-pwa-push-modal, #owcc-pwa-messages-modal {',
      '  font-family: "Roboto", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '}',
      '#owcc-pwa-tabbar {',
      '  display: none;',
      '}',
      '#owcc-pwa-fantasy-sheet {',
      '  display: none;',
      '}',
      '#owcc-pwa-install-banner {',
      '  display: none;',
      '}',
      '@media (max-width: 767px) {',
      '  body.owcc-pwa-mobile-bar {',
      '    padding-bottom: calc(74px + env(safe-area-inset-bottom, 0px)) !important;',
      '  }',
      '  #floating-save-team-bar,',
      '  #sticky-submit-bar,',
      '  #toast-notification,',
      '  #toast,',
      '  #toast-container {',
      '    bottom: calc(76px + env(safe-area-inset-bottom, 0px)) !important;',
      '  }',
      '  #owcc-pwa-tabbar {',
      '    display: grid;',
      '    grid-template-columns: repeat(5, minmax(0, 1fr));',
      '    position: fixed;',
      '    left: 0;',
      '    right: 0;',
      '    bottom: 0;',
      '    z-index: 45;',
      '    background: rgba(55, 58, 64, 0.98);',
      '    backdrop-filter: blur(12px);',
      '    -webkit-backdrop-filter: blur(12px);',
      '    border-top: 1px solid rgba(245, 197, 24, 0.35);',
      '    box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.24);',
      '    padding: 4px 4px calc(4px + env(safe-area-inset-bottom, 0px));',
      '  }',
      '  .owcc-pwa-tab {',
      '    position: relative;',
      '    display: flex;',
      '    flex-direction: column;',
      '    align-items: center;',
      '    justify-content: center;',
      '    gap: 3px;',
      '    min-height: 54px;',
      '    padding: 4px 2px;',
      '    margin: 0;',
      '    border: none;',
      '    border-radius: 12px;',
      '    background: transparent;',
      '    color: #CBD5E1;',
      '    text-decoration: none;',
      '    font-size: 10px;',
      '    font-weight: 600;',
      '    line-height: 1.15;',
      '    letter-spacing: 0.01em;',
      '    cursor: pointer;',
      '    -webkit-tap-highlight-color: transparent;',
      '    transition: color 0.15s ease, background-color 0.15s ease;',
      '  }',
      '  .owcc-pwa-tab span {',
      '    white-space: nowrap;',
      '  }',
      '  .owcc-pwa-tab:active {',
      '    background: rgba(255, 255, 255, 0.08);',
      '  }',
      '  .owcc-pwa-tab.is-active {',
      '    color: #F5C518;',
      '    background: rgba(245, 197, 24, 0.12);',
      '    font-weight: 700;',
      '  }',
      '  .owcc-pwa-tab svg {',
      '    width: 21px;',
      '    height: 21px;',
      '    flex-shrink: 0;',
      '  }',
      '  .owcc-pwa-tab-badge {',
      '    position: absolute;',
      '    top: 5px;',
      '    right: calc(50% - 18px);',
      '    min-width: 17px;',
      '    height: 17px;',
      '    padding: 0 5px;',
      '    border-radius: 999px;',
      '    background: #F5C518;',
      '    color: #111214;',
      '    font-size: 10px;',
      '    font-weight: 800;',
      '    line-height: 17px;',
      '    text-align: center;',
      '    box-shadow: 0 0 0 2px #111214;',
      '  }',
      '  #owcc-pwa-fantasy-sheet.is-open {',
      '    display: block;',
      '    position: fixed;',
      '    right: 10px;',
      '    left: 10px;',
      '    max-width: 380px;',
      '    margin-left: auto;',
      '    bottom: calc(70px + env(safe-area-inset-bottom, 0px));',
      '    z-index: 46;',
      '    background: #373A40;',
      '    border: 1px solid rgba(245, 197, 24, 0.45);',
      '    border-radius: 16px;',
      '    padding: 8px;',
      '    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);',
      '  }',
      '  .owcc-pwa-sheet-title {',
      '    font-size: 11px;',
      '    font-weight: 700;',
      '    text-transform: uppercase;',
      '    letter-spacing: 0.06em;',
      '    color: #94A3B8;',
      '    padding: 6px 10px 4px;',
      '  }',
      '  .owcc-pwa-sheet-link {',
      '    display: flex;',
      '    align-items: center;',
      '    justify-content: space-between;',
      '    gap: 10px;',
      '    min-height: 48px;',
      '    padding: 10px 12px;',
      '    border-radius: 12px;',
      '    text-decoration: none;',
      '    color: #FFFFFF;',
      '    transition: background-color 0.15s ease;',
      '  }',
      '  .owcc-pwa-sheet-link:hover, .owcc-pwa-sheet-link:active {',
      '    background: rgba(255, 255, 255, 0.08);',
      '  }',
      '  .owcc-pwa-sheet-link.is-active {',
      '    background: rgba(245, 197, 24, 0.16);',
      '    border: 1px solid rgba(245, 197, 24, 0.35);',
      '  }',
      '  .owcc-pwa-sheet-name {',
      '    font-size: 14px;',
      '    font-weight: 700;',
      '    color: #FFFFFF;',
      '    line-height: 1.2;',
      '  }',
      '  .owcc-pwa-sheet-sub {',
      '    font-size: 12px;',
      '    color: #CBD5E1;',
      '    margin-top: 2px;',
      '  }',
      '  .owcc-pwa-sheet-check {',
      '    color: #F5C518;',
      '    font-size: 15px;',
      '    font-weight: 800;',
      '    flex-shrink: 0;',
      '  }',
      '  #owcc-pwa-install-banner.is-visible {',
      '    display: flex;',
      '    align-items: center;',
      '    justify-content: space-between;',
      '    gap: 10px;',
      '    position: fixed;',
      '    left: 10px;',
      '    right: 10px;',
      '    bottom: calc(74px + env(safe-area-inset-bottom, 0px));',
      '    z-index: 44;',
      '    background: #373A40;',
      '    color: #FFFFFF;',
      '    border: 1px solid rgba(245, 197, 24, 0.55);',
      '    border-radius: 14px;',
      '    padding: 8px 10px;',
      '    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.32);',
      '  }',
      '}',
      '#owcc-pwa-update-toast {',
      '  position: fixed;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  bottom: 18px;',
      '  z-index: 55;',
      '  display: none;',
      '  align-items: center;',
      '  gap: 10px;',
      '  background: #373A40;',
      '  color: #FFFFFF;',
      '  border: 1px solid #F5C518;',
      '  border-radius: 999px;',
      '  padding: 8px 14px;',
      '  font-size: 13px;',
      '  font-weight: 600;',
      '  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);',
      '  white-space: nowrap;',
      '  max-width: calc(100vw - 24px);',
      '}',
      '#owcc-pwa-update-toast.is-visible {',
      '  display: inline-flex;',
      '}',
      '#owcc-pwa-offline-pill {',
      '  position: fixed;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  bottom: 18px;',
      '  z-index: 54;',
      '  display: none;',
      '  align-items: center;',
      '  gap: 8px;',
      '  background: #1E293B;',
      '  color: #F8FAFC;',
      '  border: 1px solid rgba(245, 197, 24, 0.45);',
      '  border-radius: 999px;',
      '  padding: 7px 14px;',
      '  font-size: 12px;',
      '  font-weight: 600;',
      '  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.3);',
      '  white-space: nowrap;',
      '}',
      '#owcc-pwa-offline-pill.is-visible {',
      '  display: inline-flex;',
      '}',
      '@media (max-width: 767px) {',
      '  #owcc-pwa-update-toast,',
      '  #owcc-pwa-offline-pill {',
      '    bottom: calc(78px + env(safe-area-inset-bottom, 0px));',
      '  }',
      '}',
      '#owcc-pwa-ios-modal {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 60;',
      '  display: none;',
      '  align-items: flex-end;',
      '  justify-content: center;',
      '  background: rgba(2, 6, 23, 0.72);',
      '  backdrop-filter: blur(4px);',
      '  padding: 16px 12px calc(16px + env(safe-area-inset-bottom, 0px));',
      '}',
      '#owcc-pwa-ios-modal.is-open {',
      '  display: flex;',
      '}',
      '.owcc-pwa-ios-card {',
      '  width: 100%;',
      '  max-width: 420px;',
      '  background: #373A40;',
      '  color: #FFFFFF;',
      '  border: 1px solid rgba(245, 197, 24, 0.5);',
      '  border-radius: 20px;',
      '  padding: 20px;',
      '  box-shadow: 0 24px 50px rgba(0, 0, 0, 0.5);',
      '}',
      '.owcc-pwa-ios-step {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 12px;',
      '  padding: 10px 12px;',
      '  border-radius: 12px;',
      '  background: rgba(255, 255, 255, 0.06);',
      '  border: 1px solid rgba(255, 255, 255, 0.1);',
      '  margin-top: 10px;',
      '  font-size: 13px;',
      '  line-height: 1.4;',
      '}',
      '#owcc-pwa-alerts-fab {',
      '  position: fixed;',
      '  right: 16px;',
      '  bottom: 18px;',
      '  z-index: 43;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 7px;',
      '  min-height: 44px;',
      '  padding: 0 14px;',
      '  border-radius: 999px;',
      '  background: rgba(55, 58, 64, 0.96);',
      '  color: #FFFFFF;',
      '  border: 1px solid rgba(245, 197, 24, 0.55);',
      '  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.28);',
      '  font-size: 12px;',
      '  font-weight: 700;',
      '  cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '  transition: transform 0.15s ease, bottom 0.2s ease;',
      '}',
      '#owcc-pwa-alerts-fab:active { transform: scale(0.97); }',
      '.owcc-pwa-alerts-dot {',
      '  width: 8px;',
      '  height: 8px;',
      '  border-radius: 999px;',
      '  background: #94A3B8;',
      '  flex-shrink: 0;',
      '}',
      '.owcc-pwa-alerts-dot.is-active {',
      '  background: #10B981;',
      '  box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.25);',
      '}',
      '#owcc-pwa-push-nudge {',
      '  position: fixed;',
      '  left: 10px;',
      '  right: 10px;',
      '  max-width: 480px;',
      '  margin: 0 auto;',
      '  bottom: 18px;',
      '  z-index: 44;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  background: #373A40;',
      '  color: #FFFFFF;',
      '  border: 1px solid rgba(245, 197, 24, 0.6);',
      '  border-radius: 14px;',
      '  padding: 8px 10px;',
      '  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.32);',
      '}',
      '#owcc-pwa-messages-fab {',
      '  position: fixed;',
      '  right: 136px;',
      '  bottom: 18px;',
      '  z-index: 43;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 7px;',
      '  min-height: 44px;',
      '  padding: 0 14px;',
      '  border-radius: 999px;',
      '  background: rgba(55, 58, 64, 0.96);',
      '  color: #FFFFFF;',
      '  border: 1px solid rgba(245, 197, 24, 0.55);',
      '  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.28);',
      '  font-size: 12px;',
      '  font-weight: 700;',
      '  cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.owcc-pwa-fab-count {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  min-width: 18px;',
      '  height: 18px;',
      '  padding: 0 5px;',
      '  border-radius: 999px;',
      '  background: #F5C518;',
      '  color: #111214;',
      '  font-size: 10px;',
      '  font-weight: 800;',
      '}',
      '@media (max-width: 767px) {',
      '  #owcc-pwa-messages-fab {',
      '    display: none !important;',
      '  }',
      '  #owcc-pwa-alerts-fab {',
      '    right: 10px;',
      '    bottom: calc(74px + env(safe-area-inset-bottom, 0px));',
      '  }',
      '  body.owcc-pwa-has-bottom-banner #owcc-pwa-alerts-fab {',
      '    bottom: calc(138px + env(safe-area-inset-bottom, 0px));',
      '  }',
      '  #owcc-pwa-push-nudge {',
      '    bottom: calc(74px + env(safe-area-inset-bottom, 0px));',
      '  }',
      '}',
      '#owcc-pwa-push-modal, #owcc-pwa-messages-modal {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 61;',
      '  display: none;',
      '  align-items: flex-end;',
      '  justify-content: center;',
      '  background: rgba(2, 6, 23, 0.74);',
      '  backdrop-filter: blur(4px);',
      '  padding: 16px 12px calc(16px + env(safe-area-inset-bottom, 0px));',
      '}',
      '#owcc-pwa-push-modal { z-index: 62; }',
      '#owcc-pwa-push-modal.is-open, #owcc-pwa-messages-modal.is-open { display: flex; }',
      '@media (min-width: 640px) {',
      '  #owcc-pwa-push-modal, #owcc-pwa-messages-modal { align-items: center; }',
      '}',
      '.owcc-pwa-push-card {',
      '  width: 100%;',
      '  max-width: 460px;',
      '  max-height: 88vh;',
      '  overflow-y: auto;',
      '  background: #373A40;',
      '  color: #FFFFFF;',
      '  border: 1px solid rgba(245, 197, 24, 0.55);',
      '  border-radius: 20px;',
      '  padding: 20px;',
      '  box-shadow: 0 24px 54px rgba(0, 0, 0, 0.55);',
      '}',
      '.owcc-pwa-push-toggle {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding: 10px 12px;',
      '  border-radius: 12px;',
      '  background: rgba(255, 255, 255, 0.06);',
      '  border: 1px solid rgba(255, 255, 255, 0.1);',
      '  margin-top: 8px;',
      '  cursor: pointer;',
      '}',
      '.owcc-pwa-push-input {',
      '  width: 100%;',
      '  padding: 9px 11px;',
      '  border-radius: 10px;',
      '  border: 1px solid rgba(255, 255, 255, 0.18);',
      '  background: rgba(9, 19, 38, 0.85);',
      '  color: #FFFFFF;',
      '  font-size: 13px;',
      '  box-sizing: border-box;',
      '}',
      '.owcc-pwa-push-btn {',
      '  min-height: 44px;',
      '  padding: 10px 14px;',
      '  border-radius: 12px;',
      '  background: #111214;',
      '  color: #FFFFFF;',
      '  border: 2px solid #F5C518;',
      '  font-size: 13px;',
      '  font-weight: 700;',
      '  cursor: pointer;',
      '  transition: background-color 0.15s ease;',
      '}',
      '.owcc-pwa-push-btn:hover {',
      '  background: #3A3D44 !important;',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function svgIcon(name) {
    if (name === 'home') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>';
    }
    if (name === 'team-sheets') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2"/><path d="M9 10h6"/><path d="M9 14h6"/><path d="M9 18h4"/></svg>';
    }
    if (name === 'availability') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="M9 15l2 2 4-4"/></svg>';
    }
    if (name === 'messages') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H5l-3 2 1.2-3.8A8 8 0 1 1 21 12z"/><path d="M8 10h8"/><path d="M8 14h5"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4a2 2 0 0 1-2-2V5h4"/><path d="M18 9h2a2 2 0 0 0 2-2V5h-4"/><path d="M6 4h12v6a6 6 0 0 1-12 0V4z"/><path d="M12 16v4"/><path d="M8 21h8"/></svg>';
  }

  function renderTabBarMarkup(nav, active, isFantasyActive, isSignedIn) {
    if (!isSignedIn) {
      nav.innerHTML = [
        '<a href="index.html" id="owcc-pwa-tab-home" class="owcc-pwa-tab' + (active === 'home' ? ' is-active' : '') + '"' + (active === 'home' ? ' aria-current="page"' : '') + '>',
        '  ' + svgIcon('home'),
        '  <span>Home</span>',
        '</a>',
        '<a href="matches.html" class="owcc-pwa-tab' + (active === 'matches' ? ' is-active' : '') + '"' + (active === 'matches' ? ' aria-current="page"' : '') + '>',
        '  ' + svgIcon('team-sheets'),
        '  <span>Fixtures</span>',
        '</a>',
        '<a href="news.html" class="owcc-pwa-tab' + (active === 'news' ? ' is-active' : '') + '"' + (active === 'news' ? ' aria-current="page"' : '') + '>',
        '  ' + svgIcon('messages'),
        '  <span>News</span>',
        '</a>',
        '<a href="join.html" class="owcc-pwa-tab' + (active === 'join' ? ' is-active' : '') + '"' + (active === 'join' ? ' aria-current="page"' : '') + '>',
        '  ' + svgIcon('fantasy'),
        '  <span>Join</span>',
        '</a>',
        '<a href="availability.html" class="owcc-pwa-tab' + (active === 'availability' ? ' is-active' : '') + '"' + (active === 'availability' ? ' aria-current="page"' : '') + '>',
        '  ' + svgIcon('availability'),
        '  <span>Log in</span>',
        '</a>'
      ].join('');
      return;
    }

    nav.innerHTML = [
      '<a href="index.html" id="owcc-pwa-tab-home" class="owcc-pwa-tab' + (active === 'home' ? ' is-active' : '') + '"' + (active === 'home' ? ' aria-current="page"' : '') + '>',
      '  ' + svgIcon('home'),
      '  <span>Home</span>',
      '</a>',
      '<a href="team-sheets.html" id="owcc-pwa-tab-teams" class="owcc-pwa-tab' + (active === 'team-sheets' ? ' is-active' : '') + '"' + (active === 'team-sheets' ? ' aria-current="page"' : '') + '>',
      '  ' + svgIcon('team-sheets'),
      '  <span>Teams</span>',
      '</a>',
      '<a href="availability.html" class="owcc-pwa-tab' + (active === 'availability' ? ' is-active' : '') + '"' + (active === 'availability' ? ' aria-current="page"' : '') + '>',
      '  ' + svgIcon('availability'),
      '  <span>Avail.</span>',
      '</a>',
      '<button type="button" id="owcc-pwa-tab-fantasy" class="owcc-pwa-tab' + (isFantasyActive ? ' is-active' : '') + '" aria-haspopup="menu" aria-expanded="false" aria-controls="owcc-pwa-fantasy-sheet">',
      '  ' + svgIcon('fantasy'),
      '  <span>Fantasy</span>',
      '</button>',
      '<button type="button" id="owcc-pwa-tab-messages" class="owcc-pwa-tab" aria-haspopup="dialog" aria-controls="owcc-pwa-messages-modal">',
      '  ' + svgIcon('messages'),
      '  <span>Messages</span>',
      '  <span id="owcc-pwa-tab-messages-badge" class="owcc-pwa-tab-badge" style="display:none;"></span>',
      '</button>'
    ].join('');
  }

  function buildBottomTabBar() {
    if (document.getElementById('owcc-pwa-tabbar')) return;

    var active = normalizeRoute(window.location.pathname);
    var isFantasyActive = active === 'fantasy-main' || active === 'fantasy-winter';

    document.body.classList.add('owcc-pwa-mobile-bar');

    var nav = document.createElement('nav');
    nav.id = 'owcc-pwa-tabbar';
    nav.setAttribute('aria-label', 'OWFC Mobile Navigation');

    var isSignedIn = Boolean(window.OWCC_AUTH && window.OWCC_AUTH.currentUser);
    renderTabBarMarkup(nav, active, isFantasyActive, isSignedIn);

    if (window.OWCC_AUTH && typeof window.OWCC_AUTH.onAuthStateChange === 'function') {
      window.OWCC_AUTH.onAuthStateChange(function (user) {
        renderTabBarMarkup(nav, active, isFantasyActive, Boolean(user));
      });
    }

    var sheet = document.createElement('div');
    sheet.id = 'owcc-pwa-fantasy-sheet';
    sheet.setAttribute('role', 'menu');
    sheet.setAttribute('aria-label', 'Choose Fantasy League');
    sheet.innerHTML = [
      '<div class="owcc-pwa-sheet-title">Fantasy Cricket</div>',
      '<a href="fantasy.html" role="menuitem" class="owcc-pwa-sheet-link' + (active === 'fantasy-main' ? ' is-active' : '') + '">',
      '  <div>',
      '    <div class="owcc-pwa-sheet-name">Main Team Fantasy</div>',
      '    <div class="owcc-pwa-sheet-sub">Senior Summer £100m League</div>',
      '  </div>',
      (active === 'fantasy-main' ? '<span class="owcc-pwa-sheet-check" aria-hidden="true">✓</span>' : ''),
      '</a>',
      '<a href="fantasy-winter.html" role="menuitem" class="owcc-pwa-sheet-link' + (active === 'fantasy-winter' ? ' is-active' : '') + '">',
      '  <div>',
      '    <div class="owcc-pwa-sheet-name">Winter Fantasy</div>',
      '    <div class="owcc-pwa-sheet-sub">Historical Season Replay</div>',
      '  </div>',
      (active === 'fantasy-winter' ? '<span class="owcc-pwa-sheet-check" aria-hidden="true">✓</span>' : ''),
      '</a>'
    ].join('');

    document.body.appendChild(sheet);
    document.body.appendChild(nav);

    function setFantasySheetOpen(open) {
      var fBtn = document.getElementById('owcc-pwa-tab-fantasy');
      if (open) {
        sheet.classList.add('is-open');
        if (fBtn) fBtn.setAttribute('aria-expanded', 'true');
      } else {
        sheet.classList.remove('is-open');
        if (fBtn) fBtn.setAttribute('aria-expanded', 'false');
      }
    }

    nav.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;
      if (target.closest('#owcc-pwa-tab-fantasy')) {
        e.stopPropagation();
        setFantasySheetOpen(!sheet.classList.contains('is-open'));
      } else if (target.closest('#owcc-pwa-tab-home')) {
        try {
          sessionStorage.setItem(STAY_HOME_SESSION_KEY, '1');
        } catch (err) {}
      } else if (target.closest('#owcc-pwa-tab-messages')) {
        setFantasySheetOpen(false);
        openMessagesModal();
      }
    });

    document.addEventListener('click', function (e) {
      var fBtn = document.getElementById('owcc-pwa-tab-fantasy');
      if (sheet.classList.contains('is-open') && !sheet.contains(e.target) && (!fBtn || !fBtn.contains(e.target))) {
        setFantasySheetOpen(false);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sheet.classList.contains('is-open')) {
        setFantasySheetOpen(false);
      }
    });

    // Integrate active Team Sheet badge count when architect-dialog.js helper is present
    if (typeof window.fetchOwccActiveTeamSheets === 'function') {
      window.fetchOwccActiveTeamSheets(false).then(function (sheets) {
        if (!Array.isArray(sheets) || sheets.length === 0) return;
        var tab = document.getElementById('owcc-pwa-tab-teams');
        if (!tab || tab.querySelector('.owcc-pwa-tab-badge')) return;
        var badge = document.createElement('span');
        badge.className = 'owcc-pwa-tab-badge';
        badge.textContent = String(sheets.length);
        badge.setAttribute('aria-label', sheets.length + ' active team sheet(s)');
        tab.appendChild(badge);
      }).catch(function () {});
    }
  }

  function showInstallBanner(mode) {
    if (isStandaloneMode() || isInstallDismissedRecently()) return;

    var existing = document.getElementById('owcc-pwa-install-banner');
    if (existing) existing.remove();

    var banner = document.createElement('div');
    banner.id = 'owcc-pwa-install-banner';
    banner.className = 'is-visible';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Install OWFC App');

    var actionLabel = mode === 'ios' ? 'Add to Home Screen' : 'Install';

    banner.innerHTML = [
      '<div style="display:flex;align-items:center;gap:10px;min-width:0;">',
      '  <img src="/icons/icon-192.png" alt="OWFC Crest" width="36" height="36" style="border-radius:8px;flex-shrink:0;border:1px solid rgba(245,197,24,0.5);">',
      '  <div style="min-width:0;">',
      '    <div style="font-size:13px;font-weight:700;color:#FFFFFF;line-height:1.2;">Install OWFC App</div>',
      '    <div style="font-size:11px;color:#CBD5E1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Quick access to Team Sheets &amp; Availability</div>',
      '  </div>',
      '</div>',
      '<div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">',
      '  <button type="button" id="owcc-pwa-install-cta" class="owcc-pwa-push-btn" style="padding:0 12px;border-radius:10px;font-size:12px;font-weight:800;white-space:nowrap;">' + actionLabel + '</button>',
      '  <button type="button" id="owcc-pwa-install-close" aria-label="Dismiss install banner" style="min-width:44px;min-height:44px;border:none;border-radius:10px;background:transparent;color:#94A3B8;font-size:18px;font-weight:700;cursor:pointer;">×</button>',
      '</div>'
    ].join('');

    document.body.appendChild(banner);
    syncBottomBannerOffset();

    document.getElementById('owcc-pwa-install-close').addEventListener('click', function () {
      markInstallDismissed();
      banner.remove();
      syncBottomBannerOffset();
    });

    document.getElementById('owcc-pwa-install-cta').addEventListener('click', function () {
      if (mode === 'android' && deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        deferredInstallPrompt.userChoice.then(function (choice) {
          if (choice && choice.outcome === 'dismissed') {
            markInstallDismissed();
          }
          deferredInstallPrompt = null;
          banner.remove();
          syncBottomBannerOffset();
        }).catch(function () {
          banner.remove();
          syncBottomBannerOffset();
        });
      } else if (mode === 'ios') {
        openIosInstallModal();
      }
    });
  }

  function openIosInstallModal() {
    var modal = document.getElementById('owcc-pwa-ios-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'owcc-pwa-ios-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', 'Add OWFC App to iPhone Home Screen');
      modal.innerHTML = [
        '<div class="owcc-pwa-ios-card">',
        '  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">',
        '    <div style="display:flex;align-items:center;gap:10px;">',
        '      <img src="/icons/icon-192.png" alt="OWFC Crest" width="40" height="40" style="border-radius:10px;border:1px solid rgba(245,197,24,0.5);">',
        '      <div>',
        '        <div style="font-size:16px;font-weight:700;color:#FFFFFF;">Add OWFC to Home Screen</div>',
        '        <div style="font-size:12px;color:#CBD5E1;">Full-screen club app on iPhone &amp; iPad</div>',
        '      </div>',
        '    </div>',
        '    <button type="button" id="owcc-pwa-ios-close" aria-label="Close instructions" style="min-width:44px;min-height:44px;border:none;border-radius:10px;background:rgba(255,255,255,0.08);color:#FFFFFF;font-size:18px;cursor:pointer;">×</button>',
        '  </div>',
        '  <div class="owcc-pwa-ios-step">',
        '    <span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;background:rgba(245,197,24,0.2);color:#F5C518;flex-shrink:0;">',
        '      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
        '    </span>',
        '    <span><strong>1. Tap Share</strong> in Safari&rsquo;s toolbar.</span>',
        '  </div>',
        '  <div class="owcc-pwa-ios-step">',
        '    <span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;background:rgba(245,197,24,0.2);color:#F5C518;flex-shrink:0;">',
        '      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
        '    </span>',
        '    <span><strong>2. Tap &ldquo;Add to Home Screen&rdquo;</strong>, then tap Add.</span>',
        '  </div>',
        '</div>'
      ].join('');
      document.body.appendChild(modal);

      document.getElementById('owcc-pwa-ios-close').addEventListener('click', function () {
        modal.classList.remove('is-open');
      });
      modal.addEventListener('click', function (e) {
        if (e.target === modal) modal.classList.remove('is-open');
      });
    }
    modal.classList.add('is-open');
  }

  function setupInstallPrompts() {
    if (isStandaloneMode()) return;

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredInstallPrompt = e;
      showInstallBanner('android');
    });

    window.addEventListener('appinstalled', function () {
      deferredInstallPrompt = null;
      var banner = document.getElementById('owcc-pwa-install-banner');
      if (banner) banner.remove();
      syncBottomBannerOffset();
    });

    if (isIosSafari()) {
      setTimeout(function () {
        if (!deferredInstallPrompt) {
          showInstallBanner('ios');
        }
      }, 1200);
    }
  }

  function setupOfflinePill() {
    var pill = document.createElement('div');
    pill.id = 'owcc-pwa-offline-pill';
    pill.setAttribute('role', 'status');
    pill.innerHTML = '<span style="width:8px;height:8px;border-radius:999px;background:#F59E0B;display:inline-block;"></span><span>Offline — viewing cached club data</span>';
    document.body.appendChild(pill);

    function syncOnlineState() {
      if (navigator.onLine === false) {
        pill.classList.add('is-visible');
      } else {
        pill.classList.remove('is-visible');
      }
    }

    window.addEventListener('online', syncOnlineState);
    window.addEventListener('offline', syncOnlineState);
    syncOnlineState();
  }

  function showUpdateToast(worker) {
    if (!worker) return;
    var existing = document.getElementById('owcc-pwa-update-toast');
    if (existing) existing.remove();

    var toast = document.createElement('div');
    toast.id = 'owcc-pwa-update-toast';
    toast.className = 'is-visible';
    toast.setAttribute('role', 'status');
    toast.innerHTML = [
      '<span>OWFC app updated</span>',
      '<button type="button" id="owcc-pwa-update-btn" class="owcc-pwa-push-btn" style="min-height:32px;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:800;">Tap to refresh</button>'
    ].join('');
    document.body.appendChild(toast);

    document.getElementById('owcc-pwa-update-btn').addEventListener('click', function () {
      worker.postMessage({ type: 'SKIP_WAITING' });
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (refreshingForUpdate) return;
      refreshingForUpdate = true;
      window.location.reload();
    });

    window.addEventListener('load', function () {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(function (reg) {
          swRegistration = reg;

          if (reg.waiting && navigator.serviceWorker.controller) {
            showUpdateToast(reg.waiting);
          }

          reg.addEventListener('updatefound', function () {
            var newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', function () {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                showUpdateToast(newWorker);
              }
            });
          });
        })
        .catch(function () {});
    });
  }

  async function getActiveSwRegistration() {
    if (swRegistration) return swRegistration;
    if (!('serviceWorker' in navigator)) return null;
    try {
      var existing = await navigator.serviceWorker.getRegistration('/');
      if (existing) {
        swRegistration = existing;
        return existing;
      }
      var readyReg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 2500); })
      ]);
      if (readyReg) swRegistration = readyReg;
      return readyReg;
    } catch (e) {
      return null;
    }
  }

  function isAdminOnlyUser() {
    return Boolean(
      window.OWCC_AUTH &&
      ((typeof window.OWCC_AUTH.isAdmin === 'function' && window.OWCC_AUTH.isAdmin()) ||
        (typeof window.OWCC_AUTH.isNickAdmin === 'function' && window.OWCC_AUTH.isNickAdmin()))
    );
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatShortTime(isoStr) {
    if (!isoStr) return '';
    try {
      var d = new Date(isoStr);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return '';
    }
  }

  async function buildCaptainAdminHeaders() {
    if (window.OWCC_AUTH && typeof window.OWCC_AUTH._getAdminRequestHeaders === 'function') {
      try {
        return await window.OWCC_AUTH._getAdminRequestHeaders();
      } catch (e) {}
    }
    return { 'Content-Type': 'application/json' };
  }

  function updateAlertsFabUI() {
    var hdrAlertsBadge = document.getElementById('owcc-hdr-alerts-status');
    if (hdrAlertsBadge) {
      hdrAlertsBadge.textContent = pushState.subscribed ? 'On' : 'Off';
      hdrAlertsBadge.style.background = pushState.subscribed ? '#DCFCE7' : '#EFEFEC';
      hdrAlertsBadge.style.color = pushState.subscribed ? '#166534' : '#52525B';
    }
    [
      ['owcc-pwa-alerts-dot', 'owcc-pwa-alerts-label'],
      ['owcc-hdr-alerts-dot', 'owcc-hdr-alerts-label'],
      ['owcc-mob-alerts-dot', 'owcc-mob-alerts-label']
    ].forEach(function (pair) {
      var dot = document.getElementById(pair[0]);
      var label = document.getElementById(pair[1]);
      if (dot) {
        if (pushState.subscribed) dot.classList.add('is-active');
        else dot.classList.remove('is-active');
      }
      if (label) {
        label.textContent = pair[0] === 'owcc-hdr-alerts-dot'
          ? 'Alert settings'
          : (pushState.subscribed ? 'Alerts On' : 'Alerts');
      }
    });
  }

  function isUserLoggedIn(userOverride) {
    return Boolean(userOverride || (window.OWCC_AUTH && window.OWCC_AUTH.currentUser));
  }

  function maybeShowStandalonePushNudge() {
    var existing = document.getElementById('owcc-pwa-push-nudge');
    if (!isUserLoggedIn() || !isStandaloneMode() || !pushState.supported || !pushState.configured ||
        pushState.permission !== 'default' || pushState.subscribed || isPushNudgeDismissedRecently()) {
      if (existing) {
        existing.remove();
        syncBottomBannerOffset();
      }
      return;
    }
    if (existing) return;

    var nudge = document.createElement('div');
    nudge.id = 'owcc-pwa-push-nudge';
    nudge.setAttribute('role', 'region');
    nudge.setAttribute('aria-label', 'Enable OWFC Push Alerts');
    nudge.innerHTML = [
      '<div style="font-size:12px;font-weight:600;color:#F8FAFC;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🔔 Enable Team Sheet &amp; matchday alerts</div>',
      '<div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">',
      '  <button type="button" id="owcc-pwa-nudge-enable" class="owcc-pwa-push-btn" style="min-height:38px;padding:0 12px;border-radius:10px;font-size:12px;font-weight:800;">Enable</button>',
      '  <button type="button" id="owcc-pwa-nudge-close" aria-label="Dismiss alert reminder" style="min-width:44px;min-height:44px;border:none;border-radius:10px;background:transparent;color:#94A3B8;font-size:18px;font-weight:700;cursor:pointer;">×</button>',
      '</div>'
    ].join('');
    document.body.appendChild(nudge);
    syncBottomBannerOffset();

    document.getElementById('owcc-pwa-nudge-enable').addEventListener('click', function () {
      openPushModal();
    });
    document.getElementById('owcc-pwa-nudge-close').addEventListener('click', function () {
      markPushNudgeDismissed();
      nudge.remove();
      syncBottomBannerOffset();
    });
  }

  async function refreshPushStatus() {
    pushState.iosNeedsInstall = isIosDevice() && !isStandaloneMode();
    pushState.supported = isPushSupported();
    pushState.permission = (typeof Notification !== 'undefined' && Notification.permission) ? Notification.permission : 'default';

    pushState.fetchError = false;
    try {
      var resp = await fetch('/api/push', { cache: 'no-store' });
      if (resp.ok) {
        var json = await resp.json();
        pushState.configured = Boolean(json && json.configured);
        pushState.publicKey = (json && json.publicKey) ? String(json.publicKey) : null;
        pushState.subscriberCount = Number(json && json.subscriberCount) || 0;
      } else {
        pushState.fetchError = true;
      }
    } catch (e) {
      pushState.fetchError = true;
    }

    if (pushState.supported) {
      try {
        var reg = await getActiveSwRegistration();
        if (reg && reg.pushManager) {
          var sub = await reg.pushManager.getSubscription();
          pushState.subscription = sub || null;
          pushState.subscribed = Boolean(sub);
        } else {
          pushState.subscription = null;
          pushState.subscribed = false;
        }
      } catch (e) {
        pushState.subscription = null;
        pushState.subscribed = false;
      }
    } else {
      pushState.subscription = null;
      pushState.subscribed = false;
    }

    pushState.loading = false;
    updateAlertsFabUI();
    maybeShowStandalonePushNudge();
    renderPushModalBody();
    syncPushUserLink();
    return Object.assign({}, pushState);
  }

  async function syncPushUserLink(userArg, profileArg) {
    var userId = (userArg && userArg.id) ||
      (window.OWCC_AUTH && typeof window.OWCC_AUTH.getUserId === 'function' ? window.OWCC_AUTH.getUserId() : null);
    if (!userId) {
      lastSyncedUserSubKey = null;
      return;
    }
    if (!pushState.subscribed || !pushState.subscription) return;

    var profile = profileArg || (window.OWCC_AUTH && window.OWCC_AUTH.currentProfile) || null;
    var primaryTeam = (profile && profile.primary_team) ? String(profile.primary_team) : null;
    var syncKey = userId + '::' + (primaryTeam || '') + '::' + pushState.subscription.endpoint;
    if (syncKey === lastSyncedUserSubKey) return;
    lastSyncedUserSubKey = syncKey;

    try {
      var syncHeaders = await buildCaptainAdminHeaders();
      await fetch('/api/push', {
        method: 'POST',
        headers: syncHeaders,
        body: JSON.stringify({
          action: 'subscribe',
          subscription: pushState.subscription.toJSON(),
          topics: loadSavedTopics(),
          userId: userId,
          primaryTeam: primaryTeam
        })
      });
    } catch (e) {
      lastSyncedUserSubKey = null;
    }
  }

  async function loadAdminPushOverview() {
    if (!isAdminOnlyUser()) return null;
    adminOverviewState.loading = true;
    adminOverviewState.error = null;
    renderAdminOverviewPanel();

    try {
      var reqHeaders = await buildCaptainAdminHeaders();
      var resp = await fetch('/api/push', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({ action: 'admin_overview' })
      });
      var json = await resp.json().catch(function () { return {}; });
      if (!resp.ok) {
        throw new Error(json.error || 'Could not load Admin alert insights.');
      }
      adminOverviewState.loading = false;
      adminOverviewState.loaded = true;
      adminOverviewState.error = null;
      adminOverviewState.subscribers = Array.isArray(json.subscribers) ? json.subscribers : [];
      adminOverviewState.recentAlerts = Array.isArray(json.recentAlerts) ? json.recentAlerts : [];
      pushState.subscriberCount = Number(json.subscriberCount) || adminOverviewState.subscribers.length;
      renderAdminOverviewPanel();
      return json;
    } catch (err) {
      adminOverviewState.loading = false;
      adminOverviewState.error = err.message || 'Could not load Admin alert insights.';
      renderAdminOverviewPanel();
      return null;
    }
  }

  function getSelectedTopicsFromModal() {
    var tsEl = document.getElementById('owcc-push-topic-teams');
    var avEl = document.getElementById('owcc-push-topic-avail');
    var fanEl = document.getElementById('owcc-push-topic-fantasy');
    if (!tsEl || !avEl || !fanEl) return loadSavedTopics();
    return {
      teamSheets: Boolean(tsEl.checked),
      availability: Boolean(avEl.checked),
      fantasy: Boolean(fanEl.checked)
    };
  }

  async function subscribeToPush(topicsOverride) {
    var topics = topicsOverride || getSelectedTopicsFromModal();
    saveTopics(topics);

    if (pushState.iosNeedsInstall) {
      throw new Error('Open OWCC from your iPhone Home Screen first to enable push notifications.');
    }
    if (!pushState.supported) {
      throw new Error('Push notifications are not supported on this browser.');
    }
    if (!pushState.configured || !pushState.publicKey) {
      await refreshPushStatus();
      if (!pushState.configured || !pushState.publicKey) {
        throw new Error('Web Push VAPID keys are not configured on Cloudflare Pages yet.');
      }
    }

    var perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    pushState.permission = perm;
    if (perm !== 'granted') {
      throw new Error('Notification permission was blocked or dismissed.');
    }

    var reg = await getActiveSwRegistration();
    if (!reg || !reg.pushManager) {
      throw new Error('Service Worker is not active yet. Reload once and try again.');
    }

    var sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(pushState.publicKey)
      });
    }

    var userId = (window.OWCC_AUTH && typeof window.OWCC_AUTH.getUserId === 'function')
      ? window.OWCC_AUTH.getUserId()
      : null;
    var primaryTeam = (window.OWCC_AUTH && window.OWCC_AUTH.currentProfile && window.OWCC_AUTH.currentProfile.primary_team)
      ? window.OWCC_AUTH.currentProfile.primary_team
      : null;

    var subHeaders = await buildCaptainAdminHeaders();
    var resp = await fetch('/api/push', {
      method: 'POST',
      headers: subHeaders,
      body: JSON.stringify({
        action: 'subscribe',
        subscription: sub.toJSON(),
        topics: topics,
        userId: userId,
        primaryTeam: primaryTeam
      })
    });
    var resJson = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      throw new Error(resJson.error || 'Failed to save push subscription.');
    }

    pushState.subscription = sub;
    pushState.subscribed = true;
    pushState.subscriberCount = Number(resJson.subscriberCount) || pushState.subscriberCount;
    if (userId) {
      lastSyncedUserSubKey = userId + '::' + (primaryTeam || '') + '::' + sub.endpoint;
    }
    updateAlertsFabUI();
    maybeShowStandalonePushNudge();
    renderPushModalBody();
    if (isAdminOnlyUser()) loadAdminPushOverview();
    return resJson;
  }

  async function unsubscribeFromPush() {
    var reg = await getActiveSwRegistration();
    var sub = pushState.subscription || (reg && reg.pushManager ? await reg.pushManager.getSubscription() : null);
    var endpoint = sub ? sub.endpoint : null;
    if (sub) {
      try { await sub.unsubscribe(); } catch (e) {}
    }
    if (endpoint) {
      var unsubHeaders = await buildCaptainAdminHeaders();
      await fetch('/api/push', {
        method: 'POST',
        headers: unsubHeaders,
        body: JSON.stringify({ action: 'unsubscribe', endpoint: endpoint })
      }).catch(function () {});
    }
    pushState.subscription = null;
    pushState.subscribed = false;
    await refreshPushStatus();
  }

  async function sendSelfTestPush() {
    var reg = await getActiveSwRegistration();
    var sub = pushState.subscription || (reg && reg.pushManager ? await reg.pushManager.getSubscription() : null);
    if (!sub) {
      throw new Error('Enable push notifications on this device first.');
    }
    var testHeaders = await buildCaptainAdminHeaders();
    var resp = await fetch('/api/push', {
      method: 'POST',
      headers: testHeaders,
      body: JSON.stringify({ action: 'test_self', endpoint: sub.endpoint })
    });
    var json = await resp.json().catch(function () { return {}; });
    if (resp.status === 410 && json.gone) {
      try { await sub.unsubscribe(); } catch (e) {}
      await refreshPushStatus();
    }
    if (!resp.ok) {
      throw new Error(json.error || 'Failed to send test alert.');
    }
    return json;
  }

  async function sendClubBroadcast(payload) {
    if (!isAdminOnlyUser()) {
      throw new Error('Only Club Admins can send club-wide push alerts.');
    }
    var reqHeaders = await buildCaptainAdminHeaders();
    var resp = await fetch('/api/push', {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({
        action: 'broadcast',
        topic: payload.topic || 'all',
        title: payload.title,
        body: payload.body,
        url: payload.url || '/team-sheets.html'
      })
    });
    var json = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      throw new Error(json.error || 'Failed to send club push alert.');
    }
    await refreshPushStatus();
    await refreshClubMessages();
    if (isAdminOnlyUser()) {
      await loadAdminPushOverview();
    }
    return json;
  }

  function setPushFeedback(id, text, isError) {
    var el = document.getElementById(id);
    if (!el) return;
    if (!text) {
      el.style.display = 'none';
      el.textContent = '';
      return;
    }
    el.style.display = 'block';
    el.textContent = text;
    el.style.color = isError ? '#FCA5A5' : '#86EFAC';
    el.style.background = isError ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.14)';
    el.style.border = isError ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid rgba(16, 185, 129, 0.35)';
  }

  function getStatusSummary() {
    if (pushState.iosNeedsInstall) {
      return {
        badge: '📱 Open from Home Screen first',
        detail: 'Apple iOS requires adding OWCC to your Home Screen before push notifications can be enabled.',
        tone: '#FDE68A'
      };
    }
    if (!pushState.supported) {
      return {
        badge: '⚠️ Not supported on this browser',
        detail: 'Try Chrome on Android/Desktop or Safari on iPhone/iPad (Home Screen app).',
        tone: '#FCA5A5'
      };
    }
    if (pushState.fetchError) {
      return {
        badge: '⚠️ Could not reach alerts service',
        detail: 'Check your internet connection and tap Refresh to try again.',
        tone: '#FCA5A5'
      };
    }
    if (!pushState.configured) {
      if (String(window.location.hostname || '').toLowerCase().startsWith('staging.')) {
        return {
          badge: '🧪 Alerts disabled on Staging',
          detail: 'Push alerts run on owcc-website.pages.dev (or add VAPID keys to Cloudflare Preview settings).',
          tone: '#FDE68A'
        };
      }
      return {
        badge: '⚙️ Waiting for VAPID keys in Cloudflare',
        detail: 'Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to Cloudflare Pages environment settings.',
        tone: '#FDE68A'
      };
    }
    if (pushState.permission === 'denied') {
      return {
        badge: '🔒 Blocked in settings',
        detail: 'Notifications are blocked for this site. Allow notifications in your browser or phone settings.',
        tone: '#FCA5A5'
      };
    }
    if (pushState.subscribed) {
      return {
        badge: '🟢 Alerts Active on This Device',
        detail: 'You will receive lock-screen notifications for the topics checked below.',
        tone: '#6EE7B7'
      };
    }
    return {
      badge: '⚪ Alerts Off',
      detail: 'Turn on push alerts for instant Team Sheet drops and weekend reminders.',
      tone: '#CBD5E1'
    };
  }

  function renderAdminOverviewPanel() {
    var el = document.getElementById('owcc-pwa-admin-overview');
    if (!el || !isAdminOnlyUser()) return;

    var subsList = adminOverviewState.subscribers || [];
    var seenDeviceKeys = {};
    var duplicateCount = 0;
    subsList.forEach(function (s) {
      if (!s || !s.userId) return;
      var k = String(s.userId) + '::' + String(s.platform || 'Web Push');
      if (seenDeviceKeys[k]) duplicateCount += 1;
      else seenDeviceKeys[k] = true;
    });

    var headerRow = [
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">',
      '  <div style="font-size:13px;font-weight:800;color:#F5C518;">🔐 Admin Insights</div>',
      '  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">',
      duplicateCount > 0
        ? '    <button type="button" id="owcc-push-admin-dedupe" style="min-height:32px;padding:4px 10px;border-radius:9px;border:1px solid rgba(244,211,110,0.45);background:rgba(244,211,110,0.16);color:#FDE68A;font-size:11px;font-weight:700;cursor:pointer;">🧹 Clean Duplicates (' + duplicateCount + ')</button>'
        : '',
      '    <button type="button" id="owcc-push-admin-refresh" style="min-height:32px;padding:4px 10px;border-radius:9px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.08);color:#F8FAFC;font-size:11px;font-weight:700;cursor:pointer;">' + (adminOverviewState.loading ? '⏳ Loading...' : '🔄 Refresh') + '</button>',
      '  </div>',
      '</div>'
    ].join('');

    var bodyHtml = '';
    if (adminOverviewState.error) {
      bodyHtml = '<div style="padding:8px 10px;border-radius:10px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.35);color:#FCA5A5;font-size:12px;">' + escapeHtml(adminOverviewState.error) + '</div>';
    } else if (adminOverviewState.loading && !adminOverviewState.loaded) {
      bodyHtml = '<div style="font-size:12px;color:#CBD5E1;padding:6px 0;">Loading subscribed members &amp; alert history...</div>';
    } else {
      var subs = adminOverviewState.subscribers || [];
      var subsHtml = subs.length === 0
        ? '<div style="font-size:12px;color:#94A3B8;">No devices subscribed yet.</div>'
        : subs.map(function (s) {
            var topicBadges = [];
            if (s.topics && s.topics.teamSheets) topicBadges.push('Teams');
            if (s.topics && s.topics.availability) topicBadges.push('Avail');
            if (s.topics && s.topics.fantasy) topicBadges.push('Fantasy');
            var metaParts = [escapeHtml(s.platform || 'Web Push')];
            if (s.primaryTeam) metaParts.push(escapeHtml(s.primaryTeam));
            if (topicBadges.length) metaParts.push(escapeHtml(topicBadges.join(' · ')));
            return [
              '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);margin-top:6px;">',
              '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">',
              '    <span style="font-size:12px;font-weight:700;color:#FFFFFF;">' + escapeHtml(s.name || 'Signed-out device') + '</span>',
              '    <div style="display:flex;align-items:center;gap:6px;">',
              '      <span style="font-size:10px;color:#94A3B8;">' + escapeHtml(formatShortTime(s.updatedAt)) + '</span>',
              s.endpointId
                ? '      <button type="button" class="owcc-push-remove-sub" data-endpoint-id="' + escapeHtml(s.endpointId) + '" style="padding:2px 7px;border-radius:6px;border:1px solid rgba(248,113,113,0.35);background:rgba(239,68,68,0.12);color:#FCA5A5;font-size:10px;font-weight:700;cursor:pointer;">Remove</button>'
                : '',
              '    </div>',
              '  </div>',
              '  <div style="font-size:11px;color:#CBD5E1;margin-top:2px;">' + metaParts.join(' • ') + '</div>',
              '</div>'
            ].join('');
          }).join('');

      var alerts = adminOverviewState.recentAlerts || [];
      var alertsHtml = alerts.length === 0
        ? '<div style="font-size:12px;color:#94A3B8;">No push alerts logged yet.</div>'
        : alerts.slice(0, 8).map(function (a) {
            var srcLabel = a.source === 'team_sheet' ? 'Team Sheet' : 'Broadcast';
            var recList = Array.isArray(a.recipients) ? a.recipients : [];
            var recSummary = recList.length === 0
              ? 'No matching recipients'
              : recList.map(function (r) {
                  return escapeHtml(r.name || 'Signed-out device') + ' (' + escapeHtml(r.platform || 'Web') + (r.delivered ? '' : ' — failed') + ')';
                }).join(', ');
            return [
              '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);margin-top:6px;">',
              '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">',
              '    <span style="font-size:12px;font-weight:700;color:#FFFFFF;">' + escapeHtml(a.title || 'Club Alert') + '</span>',
              '    <span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:999px;background:rgba(245,197,24,0.2);color:#F5C518;">' + escapeHtml(srcLabel) + '</span>',
              '  </div>',
              '  <div style="font-size:11px;color:#94A3B8;margin-top:2px;">' + escapeHtml(formatShortTime(a.sentAt)) + ' • Delivered ' + Number(a.delivered || 0) + '/' + Number(a.targeted || 0) + '</div>',
              '  <div style="font-size:11px;color:#CBD5E1;margin-top:4px;line-height:1.35;"><strong>Sent to:</strong> ' + recSummary + '</div>',
              '</div>'
            ].join('');
          }).join('');

      bodyHtml = [
        '<div style="margin-top:6px;">',
        '  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#94A3B8;">👥 Subscribed Devices (' + subs.length + ')</div>',
        subsHtml,
        '</div>',
        '<div style="margin-top:12px;">',
        '  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#94A3B8;">📜 Recent Sent Alerts</div>',
        alertsHtml,
        '</div>'
      ].join('');
    }

    el.innerHTML = headerRow + bodyHtml;
    var refBtn = document.getElementById('owcc-push-admin-refresh');
    if (refBtn) {
      refBtn.addEventListener('click', function () {
        loadAdminPushOverview();
      });
    }
    var dedupeBtn = document.getElementById('owcc-push-admin-dedupe');
    if (dedupeBtn) {
      dedupeBtn.addEventListener('click', async function () {
        dedupeBtn.disabled = true;
        dedupeBtn.textContent = '⏳ Cleaning...';
        try {
          var reqHeaders = await buildCaptainAdminHeaders();
          var resp = await fetch('/api/push', {
            method: 'POST',
            headers: reqHeaders,
            body: JSON.stringify({ action: 'dedupe_subscribers' })
          });
          var json = await resp.json().catch(function () { return {}; });
          if (!resp.ok) throw new Error(json.error || 'Could not clean duplicate subscriptions.');
          await loadAdminPushOverview();
        } catch (err) {
          adminOverviewState.error = err.message || 'Could not clean duplicate subscriptions.';
          renderAdminOverviewPanel();
        }
      });
    }
    var removeBtns = el.querySelectorAll('.owcc-push-remove-sub');
    for (var ri = 0; ri < removeBtns.length; ri++) {
      (function (btn) {
        btn.addEventListener('click', async function () {
          var eid = btn.getAttribute('data-endpoint-id');
          if (!eid) return;
          btn.disabled = true;
          btn.textContent = '...';
          try {
            var reqHeaders = await buildCaptainAdminHeaders();
            var resp = await fetch('/api/push', {
              method: 'POST',
              headers: reqHeaders,
              body: JSON.stringify({ action: 'remove_subscriber', endpointId: eid })
            });
            var json = await resp.json().catch(function () { return {}; });
            if (!resp.ok) throw new Error(json.error || 'Could not remove device.');
            await loadAdminPushOverview();
          } catch (err) {
            adminOverviewState.error = err.message || 'Could not remove device.';
            renderAdminOverviewPanel();
          }
        });
      })(removeBtns[ri]);
    }
  }

  function renderPushModalBody() {
    var container = document.getElementById('owcc-pwa-push-body');
    if (!container) return;

    var prevDraft = {
      topic: document.getElementById('owcc-push-bc-topic') ? document.getElementById('owcc-push-bc-topic').value : null,
      title: document.getElementById('owcc-push-bc-title') ? document.getElementById('owcc-push-bc-title').value : null,
      body: document.getElementById('owcc-push-bc-body') ? document.getElementById('owcc-push-bc-body').value : null,
      url: document.getElementById('owcc-push-bc-url') ? document.getElementById('owcc-push-bc-url').value : null
    };

    var status = getStatusSummary();
    var topics = loadSavedTopics();
    var canSubscribe = !pushState.iosNeedsInstall && pushState.supported && pushState.configured && pushState.permission !== 'denied';
    var isAdminOnly = isAdminOnlyUser();

    var actionsHtml = '';
    if (pushState.iosNeedsInstall) {
      actionsHtml = '<button type="button" id="owcc-push-show-ios-btn" class="owcc-pwa-push-btn" style="width:100%;">Show How to Add to Home Screen</button>';
    } else if (pushState.subscribed) {
      actionsHtml = [
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">',
        '  <button type="button" id="owcc-push-save-btn" class="owcc-pwa-push-btn">Save Preferences</button>',
        '  <button type="button" id="owcc-push-test-btn" class="owcc-pwa-push-btn">Send Test Alert</button>',
        '</div>',
        '<div style="font-size:11px;color:#94A3B8;margin-top:6px;text-align:center;">Test alerts are only sent to your own device — nobody else will receive them.</div>',
        '<button type="button" id="owcc-push-off-btn" class="owcc-pwa-push-btn" style="width:100%;margin-top:8px;background:rgba(239,68,68,0.14);color:#FCA5A5;border:1px solid rgba(239,68,68,0.3);">Turn Off Notifications</button>'
      ].join('');
    } else if (canSubscribe) {
      actionsHtml = '<button type="button" id="owcc-push-enable-btn" class="owcc-pwa-push-btn" style="width:100%;">Enable Push Notifications</button>';
    }

    var adminHtml = '';
    if (isAdminOnly) {
      adminHtml = [
        '<div style="margin-top:18px;padding-top:16px;border-top:1px solid rgba(245,197,24,0.3);">',
        '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">',
        '    <div style="font-size:13px;font-weight:800;color:#F5C518;">📢 Admin Broadcast</div>',
        '    <span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,0.1);color:#E2E8F0;">' + pushState.subscriberCount + ' subscribed device' + (pushState.subscriberCount === 1 ? '' : 's') + '</span>',
        '  </div>',
        '  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">',
        '    <button type="button" id="owcc-push-preset-avail" style="min-height:36px;padding:6px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.08);color:#F8FAFC;font-size:11px;font-weight:700;cursor:pointer;">📅 Saturday Availability Nudge</button>',
        '    <button type="button" id="owcc-push-preset-fantasy" style="min-height:36px;padding:6px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.08);color:#F8FAFC;font-size:11px;font-weight:700;cursor:pointer;">⏰ Fantasy Transfer Deadline</button>',
        '  </div>',
        '  <div style="display:grid;gap:8px;">',
        '    <select id="owcc-push-bc-topic" class="owcc-pwa-push-input" aria-label="Broadcast Topic">',
        '      <option value="all">Topic: All Subscribers</option>',
        '      <option value="teamSheets">Topic: Team Sheets</option>',
        '      <option value="availability">Topic: Availability Reminders</option>',
        '      <option value="fantasy">Topic: Fantasy Deadlines</option>',
        '    </select>',
        '    <input type="text" id="owcc-push-bc-title" maxlength="100" placeholder="Alert title (e.g. Confirm Weekend Availability)" class="owcc-pwa-push-input" aria-label="Alert title">',
        '    <textarea id="owcc-push-bc-body" rows="2" maxlength="240" placeholder="Message shown on lock screen..." class="owcc-pwa-push-input" aria-label="Alert message"></textarea>',
        '    <input type="text" id="owcc-push-bc-url" value="/team-sheets.html" placeholder="Target path (e.g. /availability.html)" class="owcc-pwa-push-input" aria-label="Destination URL">',
        '    <button type="button" id="owcc-push-bc-send" class="owcc-pwa-push-btn" style="background:#10B981;color:#06281E;">Send Club Push Alert</button>',
        '  </div>',
        '  <div id="owcc-push-bc-feedback" style="display:none;margin-top:8px;padding:8px 10px;border-radius:10px;font-size:12px;font-weight:600;"></div>',
        '  <div id="owcc-pwa-admin-overview" style="margin-top:16px;padding-top:14px;border-top:1px solid rgba(255,255,255,0.12);"></div>',
        '</div>'
      ].join('');
    }

    container.innerHTML = [
      '<div style="padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);">',
      '  <div style="font-size:13px;font-weight:800;color:' + status.tone + ';">' + status.badge + '</div>',
      '  <div style="font-size:12px;color:#CBD5E1;margin-top:4px;line-height:1.4;">' + status.detail + '</div>',
      '</div>',
      '<div style="margin-top:12px;">',
      '  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#94A3B8;margin-bottom:4px;">Alert Topics</div>',
      '  <label class="owcc-pwa-push-toggle">',
      '    <div><div style="font-size:13px;font-weight:700;">🏏 Team Sheets</div><div style="font-size:11px;color:#CBD5E1;">Instant notification when an XI is published</div></div>',
      '    <input type="checkbox" id="owcc-push-topic-teams"' + (topics.teamSheets ? ' checked' : '') + ' style="width:18px;height:18px;accent-color:#F5C518;">',
      '  </label>',
      '  <label class="owcc-pwa-push-toggle">',
      '    <div><div style="font-size:13px;font-weight:700;">📅 Availability Reminders</div><div style="font-size:11px;color:#CBD5E1;">Captain selection nudges &amp; matchday reminders</div></div>',
      '    <input type="checkbox" id="owcc-push-topic-avail"' + (topics.availability ? ' checked' : '') + ' style="width:18px;height:18px;accent-color:#F5C518;">',
      '  </label>',
      '  <label class="owcc-pwa-push-toggle">',
      '    <div><div style="font-size:13px;font-weight:700;">🏆 Fantasy Deadlines</div><div style="font-size:11px;color:#CBD5E1;">Transfer lock &amp; gameweek deadline alerts</div></div>',
      '    <input type="checkbox" id="owcc-push-topic-fantasy"' + (topics.fantasy ? ' checked' : '') + ' style="width:18px;height:18px;accent-color:#F5C518;">',
      '  </label>',
      '</div>',
      '<div style="margin-top:14px;">' + actionsHtml + '</div>',
      '<div id="owcc-push-user-feedback" style="display:none;margin-top:10px;padding:8px 10px;border-radius:10px;font-size:12px;font-weight:600;"></div>',
      adminHtml
    ].join('');

    if (prevDraft.topic && document.getElementById('owcc-push-bc-topic')) {
      document.getElementById('owcc-push-bc-topic').value = prevDraft.topic;
    }
    if (prevDraft.title !== null && document.getElementById('owcc-push-bc-title')) {
      document.getElementById('owcc-push-bc-title').value = prevDraft.title;
    }
    if (prevDraft.body !== null && document.getElementById('owcc-push-bc-body')) {
      document.getElementById('owcc-push-bc-body').value = prevDraft.body;
    }
    if (prevDraft.url !== null && document.getElementById('owcc-push-bc-url')) {
      document.getElementById('owcc-push-bc-url').value = prevDraft.url;
    }
    if (isAdminOnly) {
      renderAdminOverviewPanel();
    }

    var iosBtn = document.getElementById('owcc-push-show-ios-btn');
    if (iosBtn) {
      iosBtn.addEventListener('click', function () {
        closePushModal();
        openIosInstallModal();
      });
    }

    var enableBtn = document.getElementById('owcc-push-enable-btn');
    if (enableBtn) {
      enableBtn.addEventListener('click', async function () {
        enableBtn.disabled = true;
        setPushFeedback('owcc-push-user-feedback', '', false);
        try {
          await subscribeToPush();
          setPushFeedback('owcc-push-user-feedback', 'Push notifications enabled for this device.', false);
        } catch (err) {
          setPushFeedback('owcc-push-user-feedback', err.message || 'Could not enable alerts.', true);
        } finally {
          if (document.body.contains(enableBtn)) enableBtn.disabled = false;
        }
      });
    }

    var saveBtn = document.getElementById('owcc-push-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', async function () {
        saveBtn.disabled = true;
        try {
          await subscribeToPush();
          setPushFeedback('owcc-push-user-feedback', 'Alert preferences saved.', false);
        } catch (err) {
          setPushFeedback('owcc-push-user-feedback', err.message || 'Could not save preferences.', true);
        } finally {
          if (document.body.contains(saveBtn)) saveBtn.disabled = false;
        }
      });
    }

    var testBtn = document.getElementById('owcc-push-test-btn');
    if (testBtn) {
      testBtn.addEventListener('click', async function () {
        testBtn.disabled = true;
        try {
          await sendSelfTestPush();
          setPushFeedback('owcc-push-user-feedback', 'Test notification sent to your device only! Check your lock screen or notification tray.', false);
        } catch (err) {
          setPushFeedback('owcc-push-user-feedback', err.message || 'Test alert failed.', true);
        } finally {
          if (document.body.contains(testBtn)) testBtn.disabled = false;
        }
      });
    }

    var offBtn = document.getElementById('owcc-push-off-btn');
    if (offBtn) {
      offBtn.addEventListener('click', async function () {
        offBtn.disabled = true;
        try {
          await unsubscribeFromPush();
          setPushFeedback('owcc-push-user-feedback', 'Push notifications turned off on this device.', false);
        } catch (err) {
          setPushFeedback('owcc-push-user-feedback', err.message || 'Failed to disable alerts.', true);
        } finally {
          if (document.body.contains(offBtn)) offBtn.disabled = false;
        }
      });
    }

    var presetAvail = document.getElementById('owcc-push-preset-avail');
    if (presetAvail) {
      presetAvail.addEventListener('click', function () {
        document.getElementById('owcc-push-bc-topic').value = 'availability';
        document.getElementById('owcc-push-bc-title').value = '📅 Confirm Weekend Availability';
        document.getElementById('owcc-push-bc-body').value = 'Captains are selecting sides soon — please update your availability for this weekend.';
        document.getElementById('owcc-push-bc-url').value = '/availability.html';
      });
    }

    var presetFantasy = document.getElementById('owcc-push-preset-fantasy');
    if (presetFantasy) {
      presetFantasy.addEventListener('click', function () {
        document.getElementById('owcc-push-bc-topic').value = 'fantasy';
        document.getElementById('owcc-push-bc-title').value = '⏰ Fantasy Transfer Deadline Tonight';
        document.getElementById('owcc-push-bc-body').value = 'Transfers lock at midnight! Check your Starting XI, Captain, and reserves.';
        document.getElementById('owcc-push-bc-url').value = '/fantasy.html';
      });
    }

    var bcSend = document.getElementById('owcc-push-bc-send');
    if (bcSend) {
      bcSend.addEventListener('click', async function () {
        var topicEl = document.getElementById('owcc-push-bc-topic');
        var topicName = topicEl.options[topicEl.selectedIndex].text.replace('Topic: ', '');
        var titleText = document.getElementById('owcc-push-bc-title').value.trim();
        if (!window.confirm('Send this alert to members\' phones now?\n\nTo: ' + topicName + '\nTitle: ' + (titleText || '(none)') + '\n\nIt cannot be called back.')) return;
        bcSend.disabled = true;
        setPushFeedback('owcc-push-bc-feedback', '', false);
        try {
          var summary = await sendClubBroadcast({
            topic: document.getElementById('owcc-push-bc-topic').value,
            title: document.getElementById('owcc-push-bc-title').value,
            body: document.getElementById('owcc-push-bc-body').value,
            url: document.getElementById('owcc-push-bc-url').value
          });
          setPushFeedback(
            'owcc-push-bc-feedback',
            'Sent to ' + summary.delivered + ' of ' + summary.targeted + ' device(s)' + (summary.pruned ? ' (' + summary.pruned + ' expired removed)' : '') + '.',
            false
          );
        } catch (err) {
          setPushFeedback('owcc-push-bc-feedback', err.message || 'Broadcast failed.', true);
        } finally {
          if (document.body.contains(bcSend)) bcSend.disabled = false;
        }
      });
    }
  }

  function ensurePushModal() {
    var modal = document.getElementById('owcc-pwa-push-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'owcc-pwa-push-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'OWCC Push Notification Alerts');
    modal.innerHTML = [
      '<div class="owcc-pwa-push-card">',
      '  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;">',
      '    <div style="display:flex;align-items:center;gap:10px;">',
      '      <img src="/icons/icon-192.png" alt="OWFC Crest" width="38" height="38" style="border-radius:10px;border:1px solid rgba(245,197,24,0.5);">',
      '      <div>',
      '        <div style="font-size:16px;font-weight:800;color:#FFFFFF;">OWCC Club Alerts</div>',
      '        <div style="font-size:11px;color:#CBD5E1;">Team Sheets, Availability &amp; Fantasy</div>',
      '      </div>',
      '    </div>',
      '    <button type="button" id="owcc-pwa-push-close" aria-label="Close alerts modal" style="min-width:44px;min-height:44px;border:none;border-radius:10px;background:rgba(255,255,255,0.08);color:#FFFFFF;font-size:18px;cursor:pointer;">×</button>',
      '  </div>',
      '  <div id="owcc-pwa-push-body"></div>',
      '</div>'
    ].join('');
    document.body.appendChild(modal);

    document.getElementById('owcc-pwa-push-close').addEventListener('click', closePushModal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closePushModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('is-open')) {
        closePushModal();
      }
    });
    return modal;
  }

  function openPushModal() {
    var modal = ensurePushModal();
    renderPushModalBody();
    modal.classList.add('is-open');
    refreshPushStatus();
    if (isAdminOnlyUser()) {
      loadAdminPushOverview();
    }
  }

  function closePushModal() {
    var modal = document.getElementById('owcc-pwa-push-modal');
    if (modal) modal.classList.remove('is-open');
  }

  function loadCachedMessages() {
    try {
      var raw = localStorage.getItem(MESSAGES_CACHE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  function saveCachedMessages(items) {
    try {
      localStorage.setItem(MESSAGES_CACHE_KEY, JSON.stringify(Array.isArray(items) ? items : []));
    } catch (e) {}
  }

  function getMessagesLastReadAt() {
    try {
      return localStorage.getItem(MESSAGES_LAST_READ_KEY) || null;
    } catch (e) {
      return null;
    }
  }

  function setMessagesLastReadAt(isoStr) {
    try {
      if (isoStr) localStorage.setItem(MESSAGES_LAST_READ_KEY, String(isoStr));
    } catch (e) {}
  }

  function computeUnreadCount(items, lastReadAt) {
    var cutoffIso = lastReadAt || new Date(Date.now() - DEFAULT_UNREAD_WINDOW_MS).toISOString();
    var count = 0;
    for (var i = 0; i < (items || []).length; i++) {
      var sentAt = items[i] && items[i].sentAt;
      if (sentAt && String(sentAt) > String(cutoffIso)) {
        count += 1;
      }
    }
    return count;
  }

  function updateMessagesBadges() {
    var count = Number(messagesState.unreadCount) || 0;
    var tabBadge = document.getElementById('owcc-pwa-tab-messages-badge');
    if (tabBadge) {
      if (count > 0) {
        tabBadge.textContent = count > 9 ? '9+' : String(count);
        tabBadge.style.display = 'block';
        tabBadge.setAttribute('aria-label', count + ' unread club message(s)');
      } else {
        tabBadge.style.display = 'none';
      }
    }
    [
      'owcc-pwa-messages-fab-count',
      'owcc-hdr-messages-count',
      'owcc-mob-messages-count'
    ].forEach(function (id) {
      var badgeEl = document.getElementById(id);
      if (!badgeEl) return;
      if (count > 0) {
        badgeEl.textContent = count > 9 ? '9+' : String(count);
        badgeEl.style.display = 'inline-flex';
      } else {
        badgeEl.style.display = 'none';
      }
    });
    var nameUnreadDot = document.getElementById('owcc-hdr-name-unread-dot');
    if (nameUnreadDot) {
      nameUnreadDot.style.display = (isUserLoggedIn() && count > 0) ? 'inline-block' : 'none';
    }
  }

  function markClubMessagesRead() {
    var items = messagesState.items || [];
    var newestIso = (items[0] && items[0].sentAt) ? String(items[0].sentAt) : new Date().toISOString();
    var currentRead = getMessagesLastReadAt();
    var targetIso = (!currentRead || newestIso > currentRead) ? newestIso : currentRead;
    setMessagesLastReadAt(targetIso);
    messagesState.unreadCount = 0;
    updateMessagesBadges();
  }

  function getSafeMessageUrl(rawUrl) {
    var u = String(rawUrl || '').trim();
    if (u.startsWith('/') && !u.startsWith('//')) return u;
    return '/team-sheets.html';
  }

  function getDestinationLabel(url) {
    var clean = String(url || '').split('?')[0].toLowerCase().replace(/\/+$/, '');
    if (clean === '/team-sheets.html' || clean === '/team-sheets') return 'View Team Sheets →';
    if (clean === '/availability.html' || clean === '/availability') return 'Open Availability →';
    if (clean === '/fantasy.html' || clean === '/fantasy') return 'Open Fantasy →';
    if (clean === '/fantasy-winter.html' || clean === '/fantasy-winter') return 'Open Winter Fantasy →';
    return 'Open Page →';
  }

  function renderMessagesModalBody() {
    var container = document.getElementById('owcc-pwa-messages-body');
    if (!container) return;

    if (messagesState.loading && (!messagesState.items || messagesState.items.length === 0)) {
      container.innerHTML = '<div style="padding:20px 8px;text-align:center;font-size:13px;color:#CBD5E1;">Loading club messages...</div>';
      return;
    }

    if (messagesState.error && (!messagesState.items || messagesState.items.length === 0)) {
      container.innerHTML = '<div style="padding:12px;border-radius:12px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.35);color:#FCA5A5;font-size:12px;">' + escapeHtml(messagesState.error) + '</div>';
      return;
    }

    var items = messagesState.items || [];
    if (items.length === 0) {
      container.innerHTML = [
        '<div style="padding:24px 14px;text-align:center;border-radius:14px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);">',
        '  <div style="font-size:28px;margin-bottom:8px;">💬</div>',
        '  <div style="font-size:14px;font-weight:700;color:#FFFFFF;">No Club Messages Yet</div>',
        '  <div style="font-size:12px;color:#CBD5E1;margin-top:6px;line-height:1.45;">Club announcements and Team Sheet updates will appear here in full — even if lock-screen previews are hidden on your phone.</div>',
        '  <button type="button" id="owcc-msg-empty-alerts-btn" class="owcc-pwa-push-btn" style="margin-top:14px;">🔔 Notification Settings</button>',
        '</div>'
      ].join('');
      var emptyBtn = document.getElementById('owcc-msg-empty-alerts-btn');
      if (emptyBtn) {
        emptyBtn.addEventListener('click', function () {
          closeMessagesModal();
          openPushModal();
        });
      }
      return;
    }

    var cutoffIso = messagesState.lastReadBeforeOpen || new Date(Date.now() - DEFAULT_UNREAD_WINDOW_MS).toISOString();
    container.innerHTML = items.map(function (msg) {
      var isBroadcast = msg.source !== 'team_sheet';
      var sourceLabel = isBroadcast ? 'Club Alert' : 'Team Sheet';
      var badgeStyle = isBroadcast
        ? 'background:rgba(245,197,24,0.22);color:#F5C518;border:1px solid rgba(245,197,24,0.45);'
        : 'background:rgba(56,189,248,0.18);color:#7DD3FC;border:1px solid rgba(56,189,248,0.35);';
      var isNew = Boolean(msg.sentAt && String(msg.sentAt) > String(cutoffIso));
      var safeUrl = getSafeMessageUrl(msg.url);
      var ctaLabel = getDestinationLabel(safeUrl);
      var timeText = formatShortTime(msg.sentAt);

      return [
        '<article style="padding:12px 13px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid ' + (isNew ? 'rgba(245,197,24,0.55)' : 'rgba(255,255,255,0.1)') + ';margin-top:10px;">',
        '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">',
        '    <div style="display:flex;align-items:center;gap:6px;">',
        '      <span style="font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;' + badgeStyle + '">' + escapeHtml(sourceLabel) + '</span>',
        (isNew ? '      <span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:#10B981;color:#06281E;">NEW</span>' : ''),
        '    </div>',
        '    <span style="font-size:11px;color:#94A3B8;">' + escapeHtml(timeText) + '</span>',
        '  </div>',
        '  <h3 style="margin:8px 0 4px;font-size:14px;font-weight:800;color:#FFFFFF;line-height:1.3;">' + escapeHtml(msg.title || 'Old Wilsonians CC') + '</h3>',
        (msg.body ? '  <p style="margin:0 0 10px;font-size:13px;color:#E2E8F0;line-height:1.45;white-space:pre-line;">' + escapeHtml(msg.body) + '</p>' : ''),
        '  <a href="' + escapeHtml(safeUrl) + '" style="display:inline-flex;align-items:center;min-height:36px;padding:6px 12px;border-radius:10px;background:rgba(245,197,24,0.16);border:1px solid rgba(245,197,24,0.4);color:#F5C518;font-size:12px;font-weight:700;text-decoration:none;">' + escapeHtml(ctaLabel) + '</a>',
        '</article>'
      ].join('');
    }).join('');
  }

  async function refreshClubMessages() {
    if (!messagesState.loaded && messagesState.items.length === 0) {
      messagesState.items = loadCachedMessages();
      messagesState.unreadCount = computeUnreadCount(messagesState.items, getMessagesLastReadAt());
      updateMessagesBadges();
    }

    messagesState.loading = true;
    messagesState.error = null;
    renderMessagesModalBody();

    try {
      var msgHeaders = await buildCaptainAdminHeaders();
      var resp = await fetch('/api/push?action=messages', { headers: msgHeaders, cache: 'no-store' });
      var json = await resp.json().catch(function () { return {}; });
      if (!resp.ok) {
        throw new Error(json.error || 'Could not load club messages.');
      }
      var list = Array.isArray(json.messages) ? json.messages : [];
      messagesState.items = list;
      messagesState.loaded = true;
      messagesState.loading = false;
      messagesState.error = null;
      saveCachedMessages(list);

      var modal = document.getElementById('owcc-pwa-messages-modal');
      if (modal && modal.classList.contains('is-open')) {
        markClubMessagesRead();
      } else {
        messagesState.unreadCount = computeUnreadCount(list, getMessagesLastReadAt());
        updateMessagesBadges();
      }
      renderMessagesModalBody();
      return list;
    } catch (err) {
      messagesState.loading = false;
      messagesState.error = err.message || 'Offline — showing cached messages.';
      renderMessagesModalBody();
      return messagesState.items;
    }
  }

  function ensureMessagesModal() {
    var modal = document.getElementById('owcc-pwa-messages-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'owcc-pwa-messages-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'OWCC Club Messages');
    modal.innerHTML = [
      '<div class="owcc-pwa-push-card">',
      '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">',
      '    <div style="display:flex;align-items:center;gap:10px;min-width:0;">',
      '      <img src="/icons/icon-192.png" alt="OWFC Crest" width="38" height="38" style="border-radius:10px;border:1px solid rgba(245,197,24,0.5);flex-shrink:0;">',
      '      <div style="min-width:0;">',
      '        <div style="font-size:16px;font-weight:800;color:#FFFFFF;">Club Messages</div>',
      '        <div style="font-size:11px;color:#CBD5E1;">Full club alerts &amp; Team Sheet updates</div>',
      '      </div>',
      '    </div>',
      '    <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">',
      '      <button type="button" id="owcc-pwa-msg-clear" aria-label="Clear all messages" title="Admin: Clear all club messages" style="display:none;min-height:38px;padding:0 10px;border:1.5px solid #F5C518;border-radius:10px;background:#111214;color:#FFFFFF;font-size:11px;font-weight:700;cursor:pointer;">🗑️ Clear</button>',
      '      <button type="button" id="owcc-pwa-msg-refresh" aria-label="Refresh messages" title="Refresh messages" style="min-width:38px;min-height:38px;border:none;border-radius:10px;background:rgba(255,255,255,0.08);color:#FFFFFF;font-size:14px;cursor:pointer;">🔄</button>',
      '      <button type="button" id="owcc-pwa-msg-alerts" aria-label="Alert settings" title="Alert settings" class="owcc-pwa-push-btn" style="min-height:38px;padding:0 10px;border-radius:10px;font-size:11px;font-weight:700;">🔔 Alerts</button>',
      '      <button type="button" id="owcc-pwa-msg-close" aria-label="Close messages" style="min-width:44px;min-height:44px;border:none;border-radius:10px;background:rgba(255,255,255,0.08);color:#FFFFFF;font-size:18px;cursor:pointer;">×</button>',
      '    </div>',
      '  </div>',
      '  <div id="owcc-pwa-messages-body"></div>',
      '</div>'
    ].join('');
    document.body.appendChild(modal);

    document.getElementById('owcc-pwa-msg-close').addEventListener('click', closeMessagesModal);
    var clearBtn = document.getElementById('owcc-pwa-msg-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', async function () {
        if (!window.OWCC_AUTH || typeof window.OWCC_AUTH.isAdmin !== 'function' || !window.OWCC_AUTH.isAdmin()) return;
        if (!window.confirm('Clear all Club Messages for all members? This cannot be undone.')) return;
        clearBtn.disabled = true;
        clearBtn.textContent = 'Clearing...';
        try {
          var reqHeaders = typeof window.OWCC_AUTH._getAdminRequestHeaders === 'function'
            ? await window.OWCC_AUTH._getAdminRequestHeaders()
            : { 'Content-Type': 'application/json' };
          var resp = await fetch('/api/push', {
            method: 'POST',
            headers: reqHeaders,
            body: JSON.stringify({ action: 'clear_messages' })
          });
          var json = await resp.json().catch(function () { return {}; });
          if (!resp.ok) throw new Error(json.error || 'Could not clear messages.');
          messagesState.items = [];
          messagesState.unreadCount = 0;
          saveCachedMessages([]);
          renderMessagesModalBody();
          updateMessagesBadges();
        } catch (err) {
          messagesState.error = err.message || 'Could not clear messages.';
          renderMessagesModalBody();
        } finally {
          clearBtn.disabled = false;
          clearBtn.textContent = '🗑️ Clear';
        }
      });
    }
    document.getElementById('owcc-pwa-msg-refresh').addEventListener('click', function () {
      refreshClubMessages();
    });
    document.getElementById('owcc-pwa-msg-alerts').addEventListener('click', function () {
      closeMessagesModal();
      openPushModal();
    });
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeMessagesModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('is-open')) {
        closeMessagesModal();
      }
    });
    return modal;
  }

  function openMessagesModal() {
    var modal = ensureMessagesModal();
    var clearBtn = document.getElementById('owcc-pwa-msg-clear');
    if (clearBtn) {
      var isAdmin = !!(window.OWCC_AUTH && typeof window.OWCC_AUTH.isAdmin === 'function' && window.OWCC_AUTH.isAdmin());
      clearBtn.style.display = isAdmin ? 'inline-flex' : 'none';
      clearBtn.style.alignItems = 'center';
    }
    messagesState.lastReadBeforeOpen = getMessagesLastReadAt() || new Date(Date.now() - DEFAULT_UNREAD_WINDOW_MS).toISOString();
    if (messagesState.items.length === 0) {
      messagesState.items = loadCachedMessages();
    }
    var tabBtn = document.getElementById('owcc-pwa-tab-messages');
    if (tabBtn) tabBtn.classList.add('is-active');
    renderMessagesModalBody();
    modal.classList.add('is-open');
    markClubMessagesRead();
    refreshClubMessages();
  }

  function closeMessagesModal() {
    var modal = document.getElementById('owcc-pwa-messages-modal');
    if (modal) modal.classList.remove('is-open');
    var tabBtn = document.getElementById('owcc-pwa-tab-messages');
    if (tabBtn) tabBtn.classList.remove('is-active');
  }

  function triggerHeaderLogout() {
    if (typeof window.handlePortalLogout === 'function') {
      window.handlePortalLogout();
    } else if (typeof window.handleFantasySignOut === 'function') {
      window.handleFantasySignOut();
    } else if (window.OWCC_AUTH && typeof window.OWCC_AUTH.signOut === 'function') {
      window.OWCC_AUTH.signOut().then(function () {
        window.location.reload();
      });
    }
  }

  function closeHeaderUserDropdown() {
    var dd = document.getElementById('owcc-user-menu-dropdown');
    if (dd) dd.style.display = 'none';
  }

  function isCaptainOrAdminUser(profileOverride) {
    if (profileOverride && (profileOverride.role === 'admin' || profileOverride.role === 'captain')) {
      return true;
    }
    return Boolean(
      window.OWCC_AUTH &&
      typeof window.OWCC_AUTH.isCaptainOrAdmin === 'function' &&
      window.OWCC_AUTH.isCaptainOrAdmin()
    );
  }

  function updateHeaderCommControlsVisibility(user, profile) {
    var isLoggedIn = isUserLoggedIn(user);
    var isStaff = isLoggedIn && isCaptainOrAdminUser(profile);
    // On pages with the shared badge, supabase-client.js shows and hides the arrow and Admin button
    var hasSharedBadge = Boolean(document.getElementById('user-session-badge'));
    var wrap = document.getElementById('owcc-user-menu-wrap');
    if (wrap) {
      wrap.dataset.loggedIn = isLoggedIn ? '1' : '0';
      var chev = document.getElementById('owcc-hdr-name-chevron');
      if (chev && !hasSharedBadge) chev.style.display = isLoggedIn ? 'inline-block' : 'none';
      if (!isLoggedIn) closeHeaderUserDropdown();
    }
    var isAdminUser = isLoggedIn && isAdminOnlyUser();
    var adminLink = document.getElementById('owcc-hdr-admin-link');
    if (adminLink && !hasSharedBadge) adminLink.style.display = isAdminUser ? 'inline-flex' : 'none';
    var mobAdminLink = document.getElementById('owcc-mob-admin-link');
    if (mobAdminLink) mobAdminLink.style.display = isAdminUser ? 'flex' : 'none';
    var editorialGroup = document.getElementById('owcc-hdr-editorial-group');
    if (editorialGroup) {
      editorialGroup.style.display = isStaff ? 'block' : 'none';
    }
    var nameUnreadDot = document.getElementById('owcc-hdr-name-unread-dot');
    if (nameUnreadDot) {
      var unread = Number(messagesState.unreadCount) || 0;
      nameUnreadDot.style.display = (isLoggedIn && unread > 0) ? 'inline-block' : 'none';
    }
    var mobRow = document.getElementById('owcc-mob-comm-row');
    if (mobRow) {
      mobRow.style.display = isLoggedIn ? 'grid' : 'none';
    }
    var mobEditorial = document.getElementById('owcc-mob-editorial-row');
    if (mobEditorial) {
      mobEditorial.style.display = isStaff ? 'grid' : 'none';
    }
    var tabMsg = document.getElementById('owcc-pwa-tab-messages');
    if (tabMsg) {
      tabMsg.style.display = isLoggedIn ? '' : 'none';
    }
  }

  function setupHeaderCommControls() {
    if (!document.getElementById('owcc-hdr-comm-style')) {
      var st = document.createElement('style');
      st.id = 'owcc-hdr-comm-style';
      st.textContent = [
        '#owcc-user-menu-wrap { position:relative; display:inline-flex; }',
        '#owcc-user-menu-dropdown { display:none; position:absolute; right:0; top:calc(100% + 4px); width:210px; background:#FFFFFF; border:1px solid #D6D6D0; border-radius:16px; box-shadow:0 14px 30px rgba(17,18,20,0.16); padding:6px; z-index:90; }',
        '#owcc-user-menu-dropdown::before { content:""; position:absolute; left:0; right:0; top:-10px; height:12px; }',
        '.owcc-user-menu-item { width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:9px 11px; border-radius:11px; border:none; background:transparent; color:#111214; font-size:12px; font-weight:600; text-align:left; cursor:pointer; transition:background 0.15s ease; }',
        '.owcc-user-menu-item:hover { background:#EFEFEC; }',
        '.owcc-hdr-name-unread-dot { display:none; position:absolute; top:-3px; right:-3px; width:8px; height:8px; border-radius:9999px; background:#22C55E; box-shadow:0 0 0 2px rgba(34,197,94,0.28); flex-shrink:0; }',
        '.owcc-hdr-comm-count { display:none; align-items:center; justify-content:center; min-width:18px; height:18px; padding:0 5px; border-radius:9999px; background:#22C55E; color:#FFFFFF; font-size:10px; font-weight:800; }',
        '.owcc-hdr-alerts-dot { width:7px; height:7px; border-radius:9999px; background:#94A3B8; display:inline-block; flex-shrink:0; }',
        '.owcc-hdr-alerts-dot.is-active { background:#22C55E; box-shadow:0 0 0 2px rgba(34,197,94,0.25); }',
        '.owcc-mob-comm-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:40px; padding:8px 12px; border-radius:12px; background:#111214; color:#FFFFFF; border:2px solid #F5C518; font-size:12px; font-weight:700; cursor:pointer; transition:background 0.15s ease; }',
        '.owcc-mob-comm-btn:hover { background:#3A3D44; }'
      ].join('\n');
      if (document.head) document.head.appendChild(st);
    }

    // 1. Desktop header: dropdown directly under the logged-in user's profile name
    if (!document.getElementById('owcc-user-menu-wrap')) {
      var badgeEl = document.getElementById('user-session-badge') || document.getElementById('header-user-badge');
      if (badgeEl && badgeEl.parentNode) {
        var wrap = document.createElement('div');
        wrap.id = 'owcc-user-menu-wrap';
        badgeEl.parentNode.insertBefore(wrap, badgeEl);
        wrap.appendChild(badgeEl);
        badgeEl.style.cursor = 'pointer';

        // Admins only: one link to the page that lists every admin job
        if (!document.getElementById('owcc-hdr-admin-link')) {
          var adminLink = document.createElement('a');
          adminLink.id = 'owcc-hdr-admin-link';
          adminLink.href = 'admin.html';
          adminLink.style.display = 'none';
          adminLink.textContent = 'Admin';
          wrap.parentNode.insertBefore(adminLink, wrap);
        }

        // Add green unread message dot & chevron on profile name chip
        var nameSpan = document.getElementById('badge-user-name') || document.getElementById('manager-badge-name');
        var dotHost = (nameSpan && nameSpan.parentNode) ? nameSpan.parentNode : badgeEl;
        if (!document.getElementById('owcc-hdr-name-unread-dot')) {
          var greenDot = document.createElement('span');
          greenDot.id = 'owcc-hdr-name-unread-dot';
          greenDot.className = 'owcc-hdr-name-unread-dot';
          greenDot.title = 'New club message';
          if (nameSpan && nameSpan.nextSibling) dotHost.insertBefore(greenDot, nameSpan.nextSibling);
          else dotHost.appendChild(greenDot);
        }
        if (!document.getElementById('owcc-hdr-name-chevron')) {
          var chev = document.createElement('span');
          chev.id = 'owcc-hdr-name-chevron';
          chev.textContent = '▾';
          chev.style.cssText = 'display:none;font-size:10px;opacity:0.7;margin-left:2px;';
          dotHost.appendChild(chev);
        }

        var dd = document.createElement('div');
        dd.id = 'owcc-user-menu-dropdown';
        dd.setAttribute('role', 'menu');
        dd.innerHTML = [
          '<button type="button" id="owcc-hdr-messages-btn" class="owcc-user-menu-item" role="menuitem">',
          '  <span style="display:inline-flex;align-items:center;gap:7px;"><span>💬</span><span>Messages</span></span>',
          '  <span id="owcc-hdr-messages-count" class="owcc-hdr-comm-count"></span>',
          '</button>',
          '<div id="owcc-hdr-editorial-group" style="display:none;">',
          '  <a href="submit-match-report.html" id="owcc-hdr-post-report-btn" class="owcc-user-menu-item" role="menuitem" style="text-decoration:none;">',
          '    <span style="display:inline-flex;align-items:center;gap:7px;"><span>🏏</span><span>Post match report</span></span>',
          '  </a>',
          '  <a href="submit-news.html" id="owcc-hdr-post-article-btn" class="owcc-user-menu-item" role="menuitem" style="text-decoration:none;">',
          '    <span style="display:inline-flex;align-items:center;gap:7px;"><span>📰</span><span>Post new article</span></span>',
          '  </a>',
          '</div>',
          '<button type="button" id="owcc-hdr-alerts-btn" class="owcc-user-menu-item" role="menuitem">',
          '  <span style="display:inline-flex;align-items:center;gap:7px;"><span id="owcc-hdr-alerts-dot" class="owcc-hdr-alerts-dot" aria-hidden="true"></span><span>🔔</span><span id="owcc-hdr-alerts-label">Alert settings</span></span>',
          '  <span id="owcc-hdr-alerts-status" style="font-size:10px;font-weight:800;padding:2px 6px;border-radius:9999px;background:#EFEFEC;color:#52525B;">Off</span>',
          '</button>',
          '<div style="border-top:1px solid #EFEFEC;margin:4px 0;"></div>',
          '<button type="button" id="owcc-hdr-logout-btn" class="owcc-user-menu-item" role="menuitem" style="color:#B91C1C;">',
          '  <span style="display:inline-flex;align-items:center;gap:7px;"><span>🚪</span><span>Log out</span></span>',
          '</button>'
        ].join('');
        wrap.appendChild(dd);

        var closeTimer = null;
        function openDd() {
          if (closeTimer) {
            clearTimeout(closeTimer);
            closeTimer = null;
          }
          dd.style.display = 'block';
        }
        function scheduleCloseDd() {
          if (closeTimer) clearTimeout(closeTimer);
          closeTimer = setTimeout(function () {
            dd.style.display = 'none';
            closeTimer = null;
          }, 380);
        }

        badgeEl.addEventListener('click', function (e) {
          if (!isUserLoggedIn()) return;
          e.preventDefault();
          e.stopPropagation();
          var isOpen = dd.style.display === 'block';
          if (isOpen) {
            if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
            dd.style.display = 'none';
          } else {
            openDd();
          }
        }, true);

        wrap.addEventListener('mouseenter', function () {
          if (isUserLoggedIn()) openDd();
        });
        wrap.addEventListener('mouseleave', scheduleCloseDd);
        dd.addEventListener('mouseenter', function () {
          if (isUserLoggedIn()) openDd();
        });
        dd.addEventListener('mouseleave', scheduleCloseDd);
        document.addEventListener('click', function (e) {
          if (!wrap.contains(e.target)) closeHeaderUserDropdown();
        });

        var msgBtn = document.getElementById('owcc-hdr-messages-btn');
        if (msgBtn) msgBtn.addEventListener('click', function () {
          closeHeaderUserDropdown();
          openMessagesModal();
        });
        var alBtn = document.getElementById('owcc-hdr-alerts-btn');
        if (alBtn) alBtn.addEventListener('click', function () {
          closeHeaderUserDropdown();
          openPushModal();
        });
        var loBtn = document.getElementById('owcc-hdr-logout-btn');
        if (loBtn) loBtn.addEventListener('click', function () {
          closeHeaderUserDropdown();
          triggerHeaderLogout();
        });
      }
    }

    // 2. Mobile menu drawer: place at top of mobile menu for logged-in users
    var mobileMenu = document.getElementById('mobile-menu');
    if (mobileMenu && !document.getElementById('owcc-mob-comm-row')) {
      var mobRow = document.createElement('div');
      mobRow.id = 'owcc-mob-comm-row';
      mobRow.style.cssText = 'display:none; grid-template-columns:1fr 1fr; gap:8px;';
      mobRow.innerHTML = [
        '<button type="button" id="owcc-mob-messages-btn" class="owcc-mob-comm-btn" aria-label="OWCC Club Messages">',
        '  <span aria-hidden="true">💬</span>',
        '  <span>Messages</span>',
        '  <span id="owcc-mob-messages-count" class="owcc-hdr-comm-count"></span>',
        '</button>',
        '<button type="button" id="owcc-mob-alerts-btn" class="owcc-mob-comm-btn" aria-label="OWCC Alert Settings">',
        '  <span id="owcc-mob-alerts-dot" class="owcc-hdr-alerts-dot" aria-hidden="true"></span>',
        '  <span aria-hidden="true">🔔</span>',
        '  <span id="owcc-mob-alerts-label">Alert settings</span>',
        '</button>'
      ].join('');

      var authCard = document.getElementById('mobile-menu-auth-card');
      if (authCard && authCard.parentNode === mobileMenu) {
        mobileMenu.insertBefore(mobRow, authCard.nextSibling);
      } else {
        mobileMenu.insertBefore(mobRow, mobileMenu.firstChild);
      }

      var mobAdmin = document.createElement('a');
      mobAdmin.id = 'owcc-mob-admin-link';
      mobAdmin.href = 'admin.html';
      mobAdmin.className = 'owcc-mob-comm-btn';
      mobAdmin.style.cssText = 'display:none;width:100%;min-height:44px;text-decoration:none;margin-bottom:8px;background:#F5C518;color:#111214;';
      mobAdmin.textContent = 'Admin: approvals and all admin jobs';
      mobileMenu.insertBefore(mobAdmin, mobRow);

      var mobMsgBtn = document.getElementById('owcc-mob-messages-btn');
      if (mobMsgBtn) mobMsgBtn.addEventListener('click', function () {
        if (typeof window.toggleMobileMenu === 'function') window.toggleMobileMenu();
        openMessagesModal();
      });
      var mobAlBtn = document.getElementById('owcc-mob-alerts-btn');
      if (mobAlBtn) mobAlBtn.addEventListener('click', function () {
        if (typeof window.toggleMobileMenu === 'function') window.toggleMobileMenu();
        openPushModal();
      });

      var mobEditorial = document.createElement('div');
      mobEditorial.id = 'owcc-mob-editorial-row';
      mobEditorial.style.cssText = 'display:none; grid-template-columns:1fr 1fr; gap:8px; margin-top:6px;';
      mobEditorial.innerHTML = [
        '<a href="submit-match-report.html" class="owcc-mob-comm-btn" style="text-decoration:none;text-align:center;">',
        '  <span aria-hidden="true">🏏</span>',
        '  <span>Post match report</span>',
        '</a>',
        '<a href="submit-news.html" class="owcc-mob-comm-btn" style="text-decoration:none;text-align:center;">',
        '  <span aria-hidden="true">📰</span>',
        '  <span>Post new article</span>',
        '</a>'
      ].join('');
      if (mobRow.parentNode === mobileMenu) {
        mobileMenu.insertBefore(mobEditorial, mobRow.nextSibling);
      }
    }

    updateHeaderCommControlsVisibility();
    updateAlertsFabUI();
    updateMessagesBadges();
  }

  function setupMessagesFab() {
    // Floating overlay replaced by header navigation controls for logged-in users
  }

  function setupAlertsFab() {
    // Floating overlay replaced by header navigation controls for logged-in users
  }

  function isSocialOrNonPlayingProfile(profile) {
    var pt = String((profile && profile.primary_team) || '').toLowerCase();
    return pt.indexOf('social') !== -1 || pt.indexOf('non-playing') !== -1 || pt.indexOf('parent') !== -1;
  }

  function getStartOnAvailability() {
    try {
      return localStorage.getItem(START_AVAIL_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function setStartOnAvailability(enabled) {
    try {
      if (enabled) localStorage.setItem(START_AVAIL_KEY, '1');
      else localStorage.removeItem(START_AVAIL_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  function maybeRedirectPwaStartToAvailability(user, profile) {
    try {
      if (normalizeRoute(window.location.pathname) !== 'home') return false;
      if (!getStartOnAvailability()) return false;
      if (sessionStorage.getItem(STAY_HOME_SESSION_KEY) === '1') return false;
      if (String(window.location.search || '').indexOf('stay=home') !== -1) return false;
      if (!user) return false;
      if (isSocialOrNonPlayingProfile(profile)) return false;
      window.location.replace('availability.html');
      return true;
    } catch (e) {
      return false;
    }
  }

  function exposePushApi() {
    window.OWCC_PUSH = {
      openModal: openPushModal,
      getState: function () { return Object.assign({}, pushState); },
      subscribe: subscribeToPush,
      unsubscribe: unsubscribeFromPush,
      sendTest: sendSelfTestPush,
      sendBroadcast: sendClubBroadcast,
      refreshStatus: refreshPushStatus,
      loadAdminOverview: loadAdminPushOverview
    };
    window.OWCC_MESSAGES = {
      openModal: openMessagesModal,
      refresh: refreshClubMessages
    };
    window.OWCC_PWA_PREFS = {
      getStartOnAvailability: getStartOnAvailability,
      setStartOnAvailability: setStartOnAvailability,
      isStandalone: isStandaloneMode
    };
  }

  function init() {
    injectStyles();
    buildBottomTabBar();
    setupOfflinePill();
    setupInstallPrompts();
    setupHeaderCommControls();
    exposePushApi();
    registerServiceWorker();
    refreshPushStatus();
    refreshClubMessages();

    if (window.OWCC_AUTH && window.OWCC_AUTH.currentUser) {
      maybeRedirectPwaStartToAvailability(window.OWCC_AUTH.currentUser, window.OWCC_AUTH.currentProfile);
    }

    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('owcc_messages') === '1') {
        params.delete('owcc_messages');
        var qs = params.toString();
        var cleanUrl = window.location.pathname + (qs ? '?' + qs : '') + (window.location.hash || '');
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', cleanUrl);
        }
        openMessagesModal();
      }
    } catch (e) {}

    if (window.OWCC_AUTH && typeof window.OWCC_AUTH.onAuthStateChange === 'function') {
      window.OWCC_AUTH.onAuthStateChange(function (user, profile) {
        updateHeaderCommControlsVisibility(user, profile);
        maybeShowStandalonePushNudge();
        maybeRedirectPwaStartToAvailability(user, profile);
        syncPushUserLink(user, profile);
        var modal = document.getElementById('owcc-pwa-push-modal');
        if (modal && modal.classList.contains('is-open')) {
          renderPushModalBody();
          if (isAdminOnlyUser()) {
            loadAdminPushOverview();
          }
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
