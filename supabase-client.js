// ====================================================================
// OLD WILSONIANS' CRICKET CLUB (OWCC)
// Supabase Authentication, Row-Level Security & Database Client
// ====================================================================

(function(root) {
  'use strict';

  // Default configuration (OWFC Supabase project)
  const DEFAULT_CONFIG = {
    url: 'https://ssixfbneralxkkstdlni.supabase.co',
    anonKey: 'sb_publishable_h5dRQ6NgfqzuwyUzRyQAVQ_GLc8J2Lb'
  };

  // Local storage keys
  const STORAGE_KEY_CONFIG = 'owfc_supabase_config';
  const STORAGE_KEY_LOCAL_USER = 'owfc_local_active_user';
  const STORAGE_KEY_LOCAL_TEAMS = 'owfc_local_fantasy_teams';
  const STORAGE_KEY_LOCAL_AVAIL = 'owfc_local_availability';
  const STORAGE_KEY_LOCAL_REPORTS = 'owfc_local_match_reports';
  const STORAGE_KEY_LOCAL_NEWS = 'owfc_local_news_articles';
  const STORAGE_KEY_AUTH_TIME = 'owfc_auth_session_time';
  const STORAGE_KEY_CACHED_PROFILE = 'owfc_cached_profile';
  const AUTH_SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent PWA session

  // Demo / Fallback Mock Users for instant testing before Supabase project is plugged in
  const MOCK_USERS = [
    {
      id: 'usr-admin-demo',
      email: 'admin@example.invalid',
      full_name: 'Demo Admin',
      role: 'admin',
      primary_team: '4th XI'
    },
    {
      id: 'usr-player-1',
      email: 'player1@example.invalid',
      full_name: 'Demo Player 1',
      role: 'player',
      primary_team: '1st XI'
    },
    {
      id: 'usr-player-2',
      email: 'player2@example.invalid',
      full_name: 'Demo Player 2',
      role: 'player',
      primary_team: '1st XI'
    },
    {
      id: 'usr-player-3',
      email: 'player3@example.invalid',
      full_name: 'Demo Player 3',
      role: 'player',
      primary_team: '1st XI'
    }
  ];

  class OWCCSupabaseService {
    constructor() {
      this.client = null;
      this.config = this.loadConfig();
      this.currentUser = null;
      this.currentProfile = null;
      this.authListeners = [];
      this.autoLogoutTimer = null;
      this.lastActivityTouch = 0;
      this.sessionExpired = false;
      this.sessionReady = false;
      this.authListeners.push(() => this.paintHeaderBadge());
      this.paintHeaderBadgeOnArrival();

      this.initClient();
      this.restoreSession();
      this.initActivityTracking();
    }

    cleanUrl(rawUrl) {
      if (!rawUrl) return '';
      let u = String(rawUrl).trim();
      // If user pasted dashboard link, extract project reference ID
      const dashMatch = u.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
      if (dashMatch) {
        u = 'https://' + dashMatch[1] + '.supabase.co';
      }
      // Remove trailing slashes
      u = u.replace(/\/+$/, '');
      // Strip /rest/v1 or /auth/v1 subpaths if accidentally appended
      u = u.replace(/\/(rest|auth|storage)(\/v\d+)?\/?$/i, '');
      u = u.replace(/\/+$/, '');
      return u;
    }

    sanitizeCredentials(rawUrl, rawKey) {
      let u = (rawUrl || '').trim();
      let k = (rawKey || '').trim();

      // Check if user accidentally swapped fields:
      if ((u.startsWith('sb_') || u.startsWith('eyJ') || !u.startsWith('http')) && k.startsWith('http')) {
        const temp = u;
        u = k;
        k = temp;
      }

      u = this.cleanUrl(u);
      return { url: u, anonKey: k };
    }

    loadConfig() {
      try { localStorage.removeItem(STORAGE_KEY_CONFIG); } catch (e) {}
      return { ...DEFAULT_CONFIG };
    }

    saveConfig() {
      // Custom database overrides disabled for security
      return;
    }

    isConfigured() {
      return Boolean(this.config.url && this.config.anonKey && this.config.url.startsWith('https://'));
    }

    initClient() {
      if (this.isConfigured() && window.supabase) {
        try {
          const selfService = this;
          const ALLOWED_PROXY_AUTH_PATHS = new Set([
            '/auth/v1/token',
            '/auth/v1/otp',
            '/auth/v1/recover',
            '/auth/v1/signup',
            '/auth/v1/user',
            '/auth/v1/logout'
          ]);

          const resilientFetch = async (input, init) => {
            const rawUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
            const method = String((init && init.method) || (input && typeof input !== 'string' && input.method) || 'GET').toUpperCase();
            const isAuthEndpoint = Boolean(selfService.config?.url && rawUrl.startsWith(selfService.config.url + '/auth/v1/'));
            const fetchInit = isAuthEndpoint && init ? { ...init, cache: 'no-store' } : init;

            try {
              return await window.fetch(rawUrl || input, fetchInit);
            } catch (firstErr) {
              // Retry once after brief pause (clears stalled iOS PWA HTTP/TLS sockets)
              await new Promise(r => setTimeout(r, 250));
              try {
                return await window.fetch(rawUrl || input, fetchInit);
              } catch (retryErr) {
                if (isAuthEndpoint) {
                  try {
                    const u = new URL(rawUrl);
                    if (ALLOWED_PROXY_AUTH_PATHS.has(u.pathname)) {
                      const hdrs = new Headers((init && init.headers) || (typeof input !== 'string' ? input.headers : undefined) || {});
                      const rawBody = (init && typeof init.body === 'string') ? init.body : undefined;
                      let parsedBody;
                      if (rawBody) {
                        try { parsedBody = JSON.parse(rawBody); } catch (e) { parsedBody = rawBody; }
                      }
                      const proxyResp = await window.fetch('/api/supabase-auth', {
                        method: 'POST',
                        cache: 'no-store',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          path: u.pathname,
                          method,
                          query: u.search || '',
                          body: parsedBody,
                          authHeader: hdrs.get('authorization') || undefined
                        })
                      });
                      return proxyResp;
                    }
                  } catch (proxyErr) {
                    // Fall through to friendly error below
                  }
                }
                const errMsg = String(retryErr?.message || firstErr?.message || '');
                if (errMsg.toLowerCase().includes('load failed') || errMsg.toLowerCase().includes('failed to fetch')) {
                  throw new Error('Could not reach the sign-in server from your phone. Please check your Wi-Fi or mobile signal and try again.');
                }
                throw retryErr;
              }
            }
          };

          this.client = window.supabase.createClient(this.config.url, this.config.anonKey, {
            global: {
              fetch: resilientFetch
            },
            auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true
            }
          });
          console.log('✅ Supabase Client initialized for OWCC Portal:', this.config.url);

          this.client.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT') {
              this.currentUser = null;
              this.currentProfile = null;
              this._clearCachedProfile();
              this.sessionReady = true;
              this.notifyAuthChange();
              return;
            }
            if (!session || !session.user) return;
            if (event !== 'PASSWORD_RECOVERY' && event !== 'SIGNED_IN' && event !== 'TOKEN_REFRESHED') {
              return;
            }
            const userIdStr = String(session.user.id || '').trim();
            if (event === 'PASSWORD_RECOVERY') {
              this._isUserDeleted(userIdStr).catch(() => false).then(isDeleted => {
                if (isDeleted) {
                  setTimeout(() => { this.signOut(false); }, 0);
                  return;
                }
                window.dispatchEvent(new CustomEvent('owcc:password_recovery', { detail: { session } }));
              });
              return;
            }

            let locallyDeleted = false;
            try {
              const localIds = this.getDeletedProfileIds();
              locallyDeleted = Array.isArray(localIds) && localIds.map(String).includes(userIdStr);
            } catch (e) {}
            if (locallyDeleted) {
              setTimeout(() => { this.signOut(false); }, 0);
              return;
            }

            this.currentUser = session.user;
            this.sessionExpired = false;
            this.sessionReady = true;
            this.recordSessionActivity();

            if (!this.currentProfile || String(this.currentProfile.id) !== userIdStr) {
              this.currentProfile = this._loadCachedProfile(userIdStr) || this._buildFallbackProfile(session.user);
              this.notifyAuthChange();
            }

            this._isUserDeleted(userIdStr).catch(() => false).then(isDeleted => {
              if (isDeleted) {
                setTimeout(() => { this.signOut(false); }, 0);
              }
            });

            this.fetchProfile(session.user.id).then(profile => {
              if (!this.currentUser || String(this.currentUser.id) !== userIdStr) return;
              this.currentProfile = profile;
              this._saveCachedProfile(profile);
              this.notifyAuthChange();
            }).catch(() => {});
          });
        } catch (err) {
          console.error('Failed to initialize Supabase client:', err);
          this.client = null;
        }
      } else {
        this.client = null;
      }
    }

    async _isUserDeleted(userId) {
      const targetId = String(userId || '').trim();
      if (!targetId) return false;
      try {
        const ids = await this.getCentralDeletedProfileIds();
        if (Array.isArray(ids) && ids.map(String).includes(targetId)) {
          return true;
        }
      } catch (e) {}
      try {
        const localIds = this.getDeletedProfileIds();
        return Array.isArray(localIds) && localIds.map(String).includes(targetId);
      } catch (e) {
        return false;
      }
    }

    onAuthStateChange(callback) {
      this.authListeners.push(callback);
      callback(this.currentUser, this.currentProfile);
    }

    onAuthChange(callback) {
      return this.onAuthStateChange(callback);
    }

    notifyAuthChange() {
      this.authListeners.forEach(cb => {
        try { cb(this.currentUser, this.currentProfile); } catch (e) { console.error(e); }
      });
    }

    restoreSession() {
      const sessionTime = parseInt(localStorage.getItem(STORAGE_KEY_AUTH_TIME) || '0', 10);
      const now = Date.now();
      if (sessionTime && (now - sessionTime >= AUTH_SESSION_MAX_AGE_MS)) {
        console.warn('OWCC Auth: Session expired on load after 30 days of inactivity.');
        this.signOut(true);
        return;
      }

      // 1. If Supabase is connected, check real session
      if (this.client) {
        this.client.auth.getSession().then(({ data }) => {
          const session = data && data.session;
          if (session && session.user) {
            const userIdStr = String(session.user.id || '').trim();
            let locallyDeleted = false;
            try {
              const localIds = this.getDeletedProfileIds();
              locallyDeleted = Array.isArray(localIds) && localIds.map(String).includes(userIdStr);
            } catch (e) {}
            if (locallyDeleted) {
              this.signOut(false);
              return;
            }

            this.currentUser = session.user;
            this.currentProfile = this._loadCachedProfile(userIdStr) || this._buildFallbackProfile(session.user);
            this.sessionExpired = false;
            this.sessionReady = true;
            this.recordSessionActivity();
            this.notifyAuthChange();

            this._isUserDeleted(userIdStr).catch(() => false).then(isDeleted => {
              if (isDeleted) {
                this.signOut(false);
              }
            });

            this.fetchProfile(session.user.id).then(profile => {
              if (!this.currentUser || String(this.currentUser.id) !== userIdStr) return;
              this.currentProfile = profile;
              this._saveCachedProfile(profile);
              this.notifyAuthChange();
            }).catch(() => {});
          } else {
            this.checkLocalMockSession();
          }
        }).catch(() => {
          this.checkLocalMockSession();
        });
      } else {
        this.checkLocalMockSession();
      }
    }

    checkLocalMockSession() {
      const savedMock = localStorage.getItem(STORAGE_KEY_LOCAL_USER);
      if (savedMock) {
        try {
          const user = JSON.parse(savedMock);
          this.currentUser = user;
          this.currentProfile = user;
          this.sessionExpired = false;
          this.recordSessionActivity();
        } catch (e) {
          // ignore
        }
      }
      this.sessionReady = true;
      this.notifyAuthChange();
    }

    initActivityTracking() {
      if (typeof window === 'undefined') return;
      const onActivity = () => {
        if (this.currentUser) {
          const now = Date.now();
          if (now - this.lastActivityTouch > 60000) { // throttle touch to once per minute
            this.lastActivityTouch = now;
            this.recordSessionActivity();
          }
        }
      };
      ['mousedown', 'keydown', 'touchstart'].forEach(evt => {
        window.addEventListener(evt, onActivity, { passive: true });
      });
    }

    recordSessionActivity() {
      const now = Date.now();
      localStorage.setItem(STORAGE_KEY_AUTH_TIME, now.toString());
      this.scheduleAutoLogout();
    }

    scheduleAutoLogout() {
      // Sessions persist across days in the PWA via Supabase auto-refresh tokens;
      // avoid scheduling long setTimeouts that can overflow 32-bit int timers.
      if (this.autoLogoutTimer) {
        clearTimeout(this.autoLogoutTimer);
        this.autoLogoutTimer = null;
      }
    }

    // ==========================================
    // AUTHENTICATION METHODS
    // ==========================================

    async signUp(email, password, fullName, primaryTeam = '4th XI', extraProfile = {}) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawOffers = Array.isArray(extraProfile?.offers) ? extraProfile.offers : [];
      const offers = [...new Set(rawOffers.map(o => String(o || '').trim()).filter(Boolean))];
      const otherOffer = offers.includes('Other') ? String(extraProfile?.otherOffer || '').trim() : '';
      const isSocialSignup = /social|non-playing/i.test(String(primaryTeam || '')) || offers.some(o => /social/i.test(String(o)));
      const signupRole = isSocialSignup ? 'social' : 'player';

      if (this.client) {
        const { data, error } = await this.client.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName,
              primary_team: primaryTeam,
              role: signupRole,
              club_offers: offers,
              club_offers_other: otherOffer
            }
          }
        });
        if (error) {
          if (error.message && error.message.toLowerCase().includes('invalid path')) {
            throw new Error('Invalid Supabase Project URL. Please open ⚙️ DB Settings and ensure the Project URL is formatted as https://your-project.supabase.co without trailing slashes or subpaths.');
          }
          throw error;
        }
        if (data && data.user) {
          const deletedIds = await this.getCentralDeletedProfileIds();
          if (deletedIds.includes(String(data.user.id))) {
            try { await this.client.auth.signOut(); } catch (e) {}
            this.currentUser = null;
            this.currentProfile = null;
            throw new Error('This account has been removed by a club administrator.');
          }
          this.currentUser = data.user;
          this.sessionExpired = false;
          try {
            const role = signupRole;
            await this.client.from('profiles').upsert({
              id: data.user.id,
              email: cleanEmail,
              full_name: fullName,
              role: role,
              primary_team: primaryTeam
            }, { onConflict: 'id' });
          } catch (e) {
            // ignore
          }
          if (offers.length > 0 || otherOffer) {
            try {
              await this.saveMemberOffers({
                userId: data.user.id,
                email: cleanEmail,
                fullName,
                primaryTeam,
                offers,
                otherOffer
              });
            } catch (e) {
              console.warn('Non-fatal member offers sync note:', e);
            }
          }
          this.currentProfile = await this.fetchProfile(data.user.id);
          this.sessionReady = true;
          this._saveCachedProfile(this.currentProfile);
          this.recordSessionActivity();
          this.notifyAuthChange();
          fetch('/api/notify-member-signup', {
            method: 'POST',
            headers: await this._getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ userId: data.user.id })
          }).catch(() => {});
        }
        return { user: data.user, session: data.session, emailConfirmationRequired: Boolean(data.user && !data.session) };
      }

      // Fallback Demo Auth Mode
      const newUser = {
        id: 'usr-' + Date.now(),
        email: cleanEmail,
        full_name: fullName,
        role: cleanEmail.includes('admin') || cleanEmail.includes('nickherbert') ? 'admin' : 'player',
        primary_team: primaryTeam,
        club_offers: offers,
        club_offers_other: otherOffer
      };
      if (offers.length > 0 || otherOffer) {
        try {
          await this.saveMemberOffers({
            userId: newUser.id,
            email: newUser.email,
            fullName,
            primaryTeam,
            offers,
            otherOffer
          });
        } catch (e) {}
      }
      this.currentUser = newUser;
      this.currentProfile = newUser;
      this.sessionExpired = false;
      this.sessionReady = true;
      this._saveCachedProfile(newUser);
      localStorage.setItem(STORAGE_KEY_LOCAL_USER, JSON.stringify(newUser));
      this.recordSessionActivity();
      this.notifyAuthChange();
      return { user: newUser, session: { token: 'mock-token' } };
    }

    async signIn(email, password) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (this.client) {
        const { data, error } = await this.client.auth.signInWithPassword({
          email: cleanEmail,
          password
        });
        if (error) {
          if (error.message && error.message.toLowerCase().includes('invalid path')) {
            throw new Error('Invalid Supabase Project URL. Please open ⚙️ DB Settings and ensure the Project URL is formatted as https://your-project.supabase.co without trailing slashes or subpaths.');
          }
          throw error;
        }
        if (data && data.user) {
          const deletedIds = await this.getCentralDeletedProfileIds();
          if (deletedIds.includes(String(data.user.id))) {
            try { await this.client.auth.signOut(); } catch (e) {}
            this.currentUser = null;
            this.currentProfile = null;
            throw new Error('This account has been removed by a club administrator.');
          }
          this.currentUser = data.user;
          this.sessionExpired = false;
          this.sessionReady = true;
          this.currentProfile = await this.fetchProfile(data.user.id);
          this._saveCachedProfile(this.currentProfile);
          this.recordSessionActivity();
          this.notifyAuthChange();
        }
        return { user: data.user, session: data.session, emailConfirmationRequired: Boolean(data.user && !data.session) };
      }

      // Fail closed on live/production domains if Supabase client failed to load
      const host = (typeof window !== 'undefined' && window.location && window.location.hostname) ? window.location.hostname.toLowerCase() : '';
      const isLocalDemo = host === 'localhost' || host === '127.0.0.1' || host === '';
      if (!isLocalDemo) {
        throw new Error('Authentication service unavailable. Please check your connection, refresh the page, and try again.');
      }

      // Local-only Demo Login (never grants admin by email substring)
      const found = MOCK_USERS.find(u => u.email.toLowerCase() === cleanEmail);
      const user = found || {
        id: 'usr-' + btoa(cleanEmail).substring(0, 8),
        email: cleanEmail,
        full_name: cleanEmail.split('@')[0],
        role: 'player',
        primary_team: '4th XI'
      };
      this.currentUser = user;
      this.currentProfile = user;
      this.sessionExpired = false;
      this.sessionReady = true;
      this._saveCachedProfile(user);
      localStorage.setItem(STORAGE_KEY_LOCAL_USER, JSON.stringify(user));
      this.recordSessionActivity();
      this.notifyAuthChange();
      return { user, session: { token: 'mock-token' } };
    }

    async resetPasswordForEmail(email) {
      if (this.client) {
        const cleanOrigin = window.location.origin;
        const cleanPath = window.location.pathname;
        const redirectUrl = cleanOrigin + cleanPath;
        const { data, error } = await this.client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: redirectUrl
        });
        if (error) {
          if (error.message && error.message.toLowerCase().includes('invalid path')) {
            throw new Error('Invalid Supabase Project URL. Please check DB Settings.');
          }
          throw error;
        }
        return data;
      }
      // Fallback demo mode simulation
      return { message: 'Demo reset instructions simulated for ' + email };
    }

    async updatePassword(newPassword) {
      if (this.client) {
        const { data, error } = await this.client.auth.updateUser({
          password: newPassword
        });
        if (error) throw error;
        return data;
      }
      return { message: 'Demo password updated successfully' };
    }

    async signOut(isExpired = false) {
      if (this.autoLogoutTimer) {
        clearTimeout(this.autoLogoutTimer);
        this.autoLogoutTimer = null;
      }
      localStorage.removeItem(STORAGE_KEY_AUTH_TIME);
      if (this.client) {
        try {
          await this.client.auth.signOut();
        } catch (e) {
          // ignore
        }
      }
      this.currentUser = null;
      this.currentProfile = null;
      this._clearCachedProfile();
      this.sessionExpired = Boolean(isExpired);
      this.sessionReady = true;
      localStorage.removeItem(STORAGE_KEY_LOCAL_USER);
      localStorage.removeItem('owcc_player_roster_v2');
      localStorage.removeItem('owcc_player_availability_v2');
      try {
        if (typeof caches !== 'undefined') {
          caches.keys().then((keys) =>
            keys.filter((k) => k.startsWith('owcc-data-')).forEach((k) => caches.delete(k))
          ).catch(() => {});
        }
        if (typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_MEMBER_CACHES' });
        }
      } catch (e) {}
      this.notifyAuthChange();
    }

    switchDemoUser(userId) {
      const found = MOCK_USERS.find(u => u.id === userId);
      if (found) {
        this.currentUser = found;
        this.currentProfile = found;
        this.sessionExpired = false;
        this.sessionReady = true;
        this._saveCachedProfile(found);
        localStorage.setItem(STORAGE_KEY_LOCAL_USER, JSON.stringify(found));
        this.recordSessionActivity();
        this.notifyAuthChange();
      }
    }

    _buildFallbackProfile(user) {
      const meta = (user && user.user_metadata) || {};
      const email = (user && user.email) || '';
      const userId = (user && user.id) || '';
      return {
        id: userId,
        full_name: meta.full_name || email.split('@')[0] || 'Player',
        role: (email.toLowerCase().includes('admin') || email.toLowerCase().includes('nickherbert')) ? 'admin' : 'player',
        primary_team: meta.primary_team || '4th XI'
      };
    }

    _loadCachedProfile(userId) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_CACHED_PROFILE);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && String(parsed.id) === String(userId)) {
          return parsed;
        }
      } catch (e) {}
      return null;
    }

    _saveCachedProfile(profile) {
      if (!profile || !profile.id) return;
      try {
        localStorage.setItem(STORAGE_KEY_CACHED_PROFILE, JSON.stringify(profile));
      } catch (e) {}
    }

    _clearCachedProfile() {
      try {
        localStorage.removeItem(STORAGE_KEY_CACHED_PROFILE);
      } catch (e) {}
    }

    async fetchProfile(userId) {
      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .maybeSingle();
          if (!error && data) {
            this._saveCachedProfile(data);
            return data;
          }
        } catch (err) {
          console.warn('OWCC Auth: fetchProfile fallback due to network error:', err);
        }
      }
      return this._loadCachedProfile(userId) || this._buildFallbackProfile(this.currentUser || { id: userId });
    }

    isAdmin() {
      return Boolean(this.currentProfile && this.currentProfile.role === 'admin');
    }

    isApproved() {
      if (this.isAdmin()) return true;
      return Boolean(this.currentProfile && this.currentProfile.approved === true);
    }

    isCaptain() {
      return Boolean(this.currentProfile && this.currentProfile.role === 'captain');
    }

    isCaptainOrAdmin() {
      return Boolean(this.isAdmin() || this.isCaptain());
    }

    isNickAdmin() {
      return this.isAdmin();
    }

    async adminSetMemberApproved(userId, approved) {
      if (!this.isAdmin()) {
        throw new Error('Access denied: Admin credentials required.');
      }
      const resp = await fetch('/api/member-admin', {
        method: 'POST',
        headers: await this._getAdminRequestHeaders(),
        body: JSON.stringify({ action: 'set_approved', userId, approved: Boolean(approved) })
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json.error || `Failed to update approval (${resp.status})`);
      }
      return json;
    }

    getUserId() {
      return this.currentUser ? this.currentUser.id : null;
    }

    getUserName() {
      return (this.currentProfile && this.currentProfile.full_name) ||
             (this.currentUser && this.currentUser.email) ||
             'Guest Member';
    }

    // ==========================================
    // HEADER NAME BADGE (same on every members' page)
    // ==========================================

    /**
     * Who the header should name. While the saved sign-in is still being checked, this is
     * the member remembered from the last page, so the menu doesn't move when the check ends.
     * It is for display only: use currentUser and currentProfile to decide what someone can do.
     */
    getHeaderProfile() {
      if (this.currentUser) return this.currentProfile || this.currentUser;
      if (this.sessionReady) return null;
      try {
        const hasSavedSession = Boolean(localStorage.getItem(STORAGE_KEY_LOCAL_USER)) ||
          Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
        return hasSavedSession ? JSON.parse(localStorage.getItem(STORAGE_KEY_CACHED_PROFILE)) : null;
      } catch (e) {
        return null;
      }
    }

    /** Fill in the badge as soon as the browser has read the header, before it is first drawn. */
    paintHeaderBadgeOnArrival() {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
      const observer = new MutationObserver(() => {
        // The phone menu is the last part of the header, so by now the badge is complete
        if (!document.getElementById('mobile-menu')) return;
        observer.disconnect();
        this.paintHeaderBadge();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      document.addEventListener('DOMContentLoaded', () => observer.disconnect());
    }

    paintHeaderBadge() {
      const badge = typeof document !== 'undefined' && document.getElementById('user-session-badge');
      if (!badge) return;
      const profile = this.getHeaderProfile();
      const looks = {
        admin: ['⭐', '⭐ Admin', 'bg-amber-400 text-slate-950 font-black'],
        captain: ['🧢', '🧢 Captain', 'bg-blue-100 text-blue-900 font-bold'],
        social: ['👤', '🥂 Social', 'bg-emerald-100 text-emerald-900 font-bold'],
        player: ['👤', '🏏 Player', 'bg-slate-200 text-slate-800 font-bold'],
        guest: ['🔒', 'Locked', 'bg-rose-200 text-rose-900 font-bold']
      };
      const [icon, role, colours] = !profile ? looks.guest : (looks[profile.role] || looks.player);

      document.getElementById('badge-avatar-icon').textContent = icon;
      document.getElementById('badge-user-name').textContent = profile ? (profile.full_name || profile.email || 'Guest Member') : 'Guest';
      const roleEl = document.getElementById('badge-user-role');
      roleEl.textContent = role;
      roleEl.className = `px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap ${colours}`;

      // pwa.js turns the badge into a menu. The parts that take up room are added here, before the page is first drawn.
      let chevron = document.getElementById('owcc-hdr-name-chevron');
      if (!chevron) {
        chevron = document.createElement('span');
        chevron.id = 'owcc-hdr-name-chevron';
        chevron.textContent = '▾';
        chevron.style.cssText = 'font-size:10px;opacity:0.7;margin-left:2px;';
        badge.appendChild(chevron);
      }
      chevron.style.display = profile ? 'inline-block' : 'none';

      let adminLink = document.getElementById('owcc-hdr-admin-link');
      if (!adminLink) {
        adminLink = document.createElement('a');
        adminLink.id = 'owcc-hdr-admin-link';
        adminLink.href = 'admin.html';
        adminLink.textContent = 'Admin';
        badge.parentNode.insertBefore(adminLink, badge);
      }
      adminLink.style.display = profile && profile.role === 'admin' ? 'inline-flex' : 'none';

      const signinBtn = document.getElementById('header-signin-btn');
      if (signinBtn && profile) {
        signinBtn.classList.add('hidden');
        signinBtn.classList.remove('inline-flex');
      }
    }

    // ==========================================
    // USER & MEMBER ADMINISTRATION
    // ==========================================

    async _getAdminRequestHeaders() {
      const headers = { 'Content-Type': 'application/json' };
      let sessionToken = null;
      if (this.client) {
        try {
          const { data } = await this.client.auth.getSession();
          sessionToken = data?.session?.access_token || null;
        } catch (e) {}
      }
      if (sessionToken) {
        headers['Authorization'] = `Bearer ${sessionToken}`;
      }
      return headers;
    }

    async _fetchSystemConfigRowRest(heading) {
      const { url, key } = this._getAvailabilityRestConfig();
      const resp = await fetch(
        `${url}/rest/v1/match_reports?heading=eq.${encodeURIComponent(heading)}&order=created_at.asc&limit=1&select=id,commentary,status,updated_at`,
        {
          headers: { 'apikey': key, 'Authorization': `Bearer ${key}` },
          cache: 'no-store'
        }
      );
      if (!resp.ok) {
        throw new Error(`Supabase config read failed (${resp.status})`);
      }
      const rows = await resp.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    }

    async _saveSystemConfigRowRest(heading, opposition, scoresSummary, serialized, resultStr, existingRow) {
      const { url, key } = this._getAvailabilityRestConfig();
      const nowIso = new Date().toISOString();

      if (existingRow && existingRow.id) {
        const patchResp = await fetch(
          `${url}/rest/v1/match_reports?id=eq.${encodeURIComponent(existingRow.id)}`,
          {
            method: 'PATCH',
            headers: {
              'apikey': key,
              'Authorization': `Bearer ${key}`,
              'Content-Type': 'application/json',
              'Prefer': 'return=representation'
            },
            body: JSON.stringify({
              commentary: serialized,
              result: String(resultStr),
              status: 'config',
              updated_at: nowIso
            })
          }
        );
        if (!patchResp.ok) {
          throw new Error(`Supabase config update failed (${patchResp.status})`);
        }
        const patched = await patchResp.json();
        return patched?.[0] || { updated_at: nowIso };
      }

      const postResp = await fetch(`${url}/rest/v1/match_reports`, {
        method: 'POST',
        headers: {
          'apikey': key,
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          heading,
          team: 'All Teams',
          opposition,
          match_date: '2026-01-01',
          season: 2027,
          venue: 'Hayes Hill',
          result: String(resultStr),
          scores_summary: scoresSummary,
          commentary: serialized,
          author_name: 'OWCC System',
          author_email: 'system@owcc.co.uk',
          status: 'pending'
        })
      });
      if (!postResp.ok) {
        throw new Error(`Supabase config insert failed (${postResp.status})`);
      }
      const created = await postResp.json();
      const createdId = created?.[0]?.id;
      if (createdId) {
        await fetch(`${url}/rest/v1/match_reports?id=eq.${encodeURIComponent(createdId)}`, {
          method: 'PATCH',
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ status: 'config', updated_at: nowIso })
        }).catch(() => {});
      }
      return created?.[0] || { updated_at: nowIso };
    }

    getDeletedProfileIds() {
      try {
        const s = localStorage.getItem('owcc_deleted_profiles');
        return s ? JSON.parse(s) : [];
      } catch (e) {
        return [];
      }
    }

    _parseDeletedIdsCommentary(raw) {
      if (!raw) return [];
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.deletedIds) ? parsed.deletedIds : []);
        return [...new Set(list.map(id => String(id).trim()).filter(Boolean))];
      } catch (e) {
        return [];
      }
    }

    async getCentralDeletedProfileIds() {
      try {
        const headers = await this._getAuthHeaders();
        if (!headers.Authorization) return [];
        const resp = await fetch('/api/member-admin', { headers, cache: 'no-store' });
        if (resp.ok) {
          const json = await resp.json();
          const ids = Array.isArray(json?.deletedIds) ? json.deletedIds.map(String) : [];
          try {
            localStorage.setItem('owcc_deleted_profiles', JSON.stringify(ids));
          } catch (e) {}
          return ids;
        }
      } catch (e) {
        // Fallback to direct Supabase REST for static previews
      }

      try {
        const row = await this._fetchSystemConfigRowRest('__owcc_deleted_profiles__');
        const ids = this._parseDeletedIdsCommentary(row?.commentary);
        try {
          localStorage.setItem('owcc_deleted_profiles', JSON.stringify(ids));
        } catch (e) {}
        return ids;
      } catch (e) {
        return this.getDeletedProfileIds().map(String);
      }
    }

    getMockUsers() {
      try {
        const s = localStorage.getItem('owcc_mock_users');
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (e) {}
      return MOCK_USERS.map(u => ({
        id: u.id,
        email: u.email,
        full_name: u.full_name,
        role: u.role,
        primary_team: u.primary_team,
        created_at: new Date().toISOString()
      }));
    }

    saveMockUsers(users) {
      try {
        localStorage.setItem('owcc_mock_users', JSON.stringify(users));
      } catch (e) {}
    }

    async getAllProfiles() {
      const deletedIds = (await this.getCentralDeletedProfileIds()).map(String);
      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('profiles')
            .select('*')
            .order('created_at', { ascending: false });
          if (!error && data && data.length > 0) {
            return data.filter(p => !deletedIds.includes(String(p.id)) && p.role !== 'inactive');
          }
        } catch (e) {
          console.warn('Live profiles fetch note:', e);
        }
      }
      return this.getMockUsers().filter(u => !deletedIds.includes(String(u.id)));
    }

    _readLocalMemberOffers() {
      try {
        const raw = localStorage.getItem('owcc_member_offers_local');
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    }

    _writeLocalMemberOffers(records) {
      try {
        localStorage.setItem('owcc_member_offers_local', JSON.stringify(records));
      } catch (e) {}
    }

    _normaliseMemberOfferRecord(record) {
      const rawOffers = Array.isArray(record?.offers) ? record.offers : [];
      const offers = [...new Set(rawOffers.map(o => String(o || '').trim()).filter(Boolean))];
      const hasOther = offers.includes('Other');
      return {
        userId: String(record?.userId || '').trim(),
        email: String(record?.email || '').trim().toLowerCase(),
        fullName: String(record?.fullName || '').trim(),
        primaryTeam: String(record?.primaryTeam || '').trim(),
        offers,
        otherOffer: hasOther ? String(record?.otherOffer || '').trim() : '',
        updatedAt: record?.updatedAt || new Date().toISOString()
      };
    }

    async saveMemberOffers(record) {
      const clean = this._normaliseMemberOfferRecord(record);
      if (!clean.email) {
        throw new Error('Member email is required to save club offers.');
      }

      const local = this._readLocalMemberOffers();
      const idx = local.findIndex(r =>
        (clean.userId && r.userId === clean.userId) ||
        (r.email && r.email.toLowerCase() === clean.email)
      );
      if (idx >= 0) local[idx] = clean;
      else local.unshift(clean);
      this._writeLocalMemberOffers(local);

      try {
        const headers = await this._getAuthHeaders({ 'Content-Type': 'application/json' });
        const resp = await fetch('/api/member-offers', {
          method: 'POST',
          headers,
          body: JSON.stringify(clean)
        });
        if (resp.ok) {
          return await resp.json();
        }
        if (resp.status === 400) {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson.error || 'Invalid club offers details.');
        }
      } catch (err) {
        if (err && err.message && !err.message.includes('fetch')) {
          // Propagate validation errors cleanly
          if (err.message.includes('Other') || err.message.includes('email')) throw err;
        }
      }
      return { status: 'ok', success: true, record: clean, fallback: true };
    }

    async getAllMemberOffers() {
      const mergedMap = new Map();
      const addRecord = (raw) => {
        const rec = this._normaliseMemberOfferRecord(raw);
        const key = rec.email || rec.userId;
        if (!key) return;
        mergedMap.set(key, rec);
      };

      for (const localRec of this._readLocalMemberOffers()) {
        addRecord(localRec);
      }

      try {
        const resp = await fetch('/api/member-offers?format=json', {
          headers: await this._getAdminRequestHeaders(),
          cache: 'no-store'
        });
        if (resp.ok) {
          const json = await resp.json();
          const remoteRecords = Array.isArray(json?.records) ? json.records : [];
          for (const rec of remoteRecords) {
            addRecord(rec);
          }
        }
      } catch (e) {
        console.warn('Member offers fetch fallback to local:', e);
      }

      const records = Array.from(mergedMap.values());
      const byUserId = {};
      const byEmail = {};
      for (const rec of records) {
        if (rec.userId) byUserId[rec.userId] = rec;
        if (rec.email) byEmail[rec.email] = rec;
      }
      return { records, byUserId, byEmail };
    }

    async exportMemberOffersCsv() {
      let csvText = '';
      try {
        const resp = await fetch('/api/member-offers?format=csv', {
          headers: await this._getAdminRequestHeaders(),
          cache: 'no-store'
        });
        if (resp.ok) {
          csvText = await resp.text();
        }
      } catch (e) {}

      if (!csvText) {
        const { records } = await this.getAllMemberOffers();
        const escapeCsv = (val) => {
          let str = String(val || '');
          if (/^[=+\-@\t\r]/.test(str.trimStart())) {
            str = `'${str}`;
          }
          return `"${str.replace(/"/g, '""')}"`;
        };
        const header = 'Member Name,Email,Primary Squad / Membership,Club Offers & Skills,Other Details,Updated At\n';
        const rows = records.map(r => [
          escapeCsv(r.fullName),
          escapeCsv(r.email),
          escapeCsv(r.primaryTeam),
          escapeCsv((r.offers || []).join('; ')),
          escapeCsv(r.otherOffer),
          escapeCsv(r.updatedAt)
        ].join(',')).join('\n');
        csvText = header + rows;
      }

      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'owcc-member-skills-database.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return true;
    }

    async adminUpdateProfile(userId, updates) {
      if (!this.isAdmin()) {
        throw new Error('Access denied: Admin credentials required to modify member accounts.');
      }
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
      if (isUuid && this.client) {
        const { data, error } = await this.client
          .from('profiles')
          .update({
            ...updates,
            updated_at: new Date().toISOString()
          })
          .eq('id', userId);
        if (error) throw error;
        return data;
      }

      // Local / Mock user updates
      const mocks = this.getMockUsers();
      const user = mocks.find(u => u.id === userId);
      if (user) {
        Object.assign(user, updates);
        this.saveMockUsers(mocks);
      }
      const memUser = MOCK_USERS.find(u => u.id === userId);
      if (memUser) {
        Object.assign(memUser, updates);
      }
      return true;
    }

    async adminDeleteProfile(userId) {
      if (!this.isAdmin()) {
        throw new Error('Access denied: Admin credentials required to modify member accounts.');
      }

      const targetId = String(userId || '').trim();
      if (!targetId) {
        throw new Error('Missing user account ID.');
      }
      if (targetId === 'usr-admin-nick' || (this.getUserId() && targetId === String(this.getUserId()))) {
        throw new Error('You cannot delete your own active admin account.');
      }

      let deletedIds = [];
      let hardDeletedAuthUser = false;
      let useRestFallback = false;

      try {
        const resp = await fetch('/api/member-admin', {
          method: 'POST',
          headers: await this._getAdminRequestHeaders(),
          body: JSON.stringify({ action: 'delete_profile', userId: targetId })
        });
        if (resp.ok) {
          const json = await resp.json();
          deletedIds = Array.isArray(json?.deletedIds) ? json.deletedIds.map(String) : [];
          hardDeletedAuthUser = Boolean(json?.hardDeletedAuthUser);
        } else if (resp.status === 404) {
          useRestFallback = true;
        } else {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson.error || `Central member deletion failed (${resp.status})`);
        }
      } catch (err) {
        if (!useRestFallback && err && err.name !== 'TypeError') {
          throw err;
        }
        useRestFallback = true;
      }

      if (useRestFallback) {
        const existingRow = await this._fetchSystemConfigRowRest('__owcc_deleted_profiles__');
        deletedIds = this._parseDeletedIdsCommentary(existingRow?.commentary);
        if (!deletedIds.includes(targetId)) {
          deletedIds.push(targetId);
        }
        await this._saveSystemConfigRowRest(
          '__owcc_deleted_profiles__',
          'Member Admin',
          'Deleted Member Profiles Sync',
          JSON.stringify({ deletedIds }),
          String(deletedIds.length),
          existingRow
        );
      }

      // Sync local deleted cache cleanly
      try {
        localStorage.setItem('owcc_deleted_profiles', JSON.stringify(deletedIds));
      } catch (e) {}

      // Best-effort cleanup of central availability, mock users, and remote Supabase rows
      if (typeof this.clearCentralPlayerAvailability === 'function') {
        this.clearCentralPlayerAvailability(targetId, null).catch(() => {});
      }

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId);
      if (isUuid && this.client) {
        try {
          await this.client.from('player_availability').delete().eq('user_id', targetId);
        } catch (e) {
          console.warn('Availability cleanup note:', e);
        }
        try {
          const { error } = await this.client.from('profiles').delete().eq('id', targetId);
          if (error) {
            throw new Error(`Could not delete member profile: ${error.message}`);
          }
        } catch (e) {
          throw e;
        }
      } else {
        const remainingMocks = this.getMockUsers().filter(u => String(u.id) !== targetId);
        this.saveMockUsers(remainingMocks);
        const mIdx = MOCK_USERS.findIndex(u => String(u.id) === targetId);
        if (mIdx !== -1) MOCK_USERS.splice(mIdx, 1);
      }

      return { deleted: true, hardDeletedAuthUser };
    }

    // ==========================================
    // CENTRAL SQUAD ROSTER DELTA SYNC
    // ==========================================

    _parseRosterDeltaCommentary(raw) {
      const fallback = { added: [], removedIds: [] };
      if (!raw) return fallback;
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return {
            added: Array.isArray(parsed.added) ? parsed.added : [],
            removedIds: Array.isArray(parsed.removedIds) ? parsed.removedIds.map(String) : []
          };
        }
      } catch (e) {}
      return fallback;
    }

    async getCentralRosterDelta() {
      try {
        const headers = await this._getAuthHeaders();
        if (!headers.Authorization) return { added: [], removedIds: [], updatedAt: null };
        const resp = await fetch('/api/squad-roster', { headers, cache: 'no-store' });
        if (resp.ok) {
          const json = await resp.json();
          return {
            added: Array.isArray(json?.added) ? json.added : [],
            removedIds: Array.isArray(json?.removedIds) ? json.removedIds.map(String) : [],
            updatedAt: json?.updated_at || null
          };
        }
      } catch (e) {
        // Fallback to direct Supabase REST for static previews
      }

      const row = await this._fetchSystemConfigRowRest('__owcc_squad_roster__');
      const delta = this._parseRosterDeltaCommentary(row?.commentary);
      return {
        added: delta.added,
        removedIds: delta.removedIds,
        updatedAt: row?.updated_at || null
      };
    }

    async _postCentralRoster(payload) {
      let useRestFallback = false;
      try {
        const resp = await fetch('/api/squad-roster', {
          method: 'POST',
          headers: await this._getAdminRequestHeaders(),
          body: JSON.stringify(payload)
        });
        if (resp.ok) {
          const json = await resp.json();
          return {
            added: Array.isArray(json?.added) ? json.added : [],
            removedIds: Array.isArray(json?.removedIds) ? json.removedIds.map(String) : [],
            updatedAt: json?.updated_at || null
          };
        }
        if (resp.status === 404) {
          useRestFallback = true;
        } else {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson.error || `Squad roster sync failed (${resp.status})`);
        }
      } catch (err) {
        if (!useRestFallback && err && err.name !== 'TypeError') {
          throw err;
        }
        useRestFallback = true;
      }

      const existingRow = await this._fetchSystemConfigRowRest('__owcc_squad_roster__');
      const delta = this._parseRosterDeltaCommentary(existingRow?.commentary);
      const action = payload?.action;

      if (action === 'add_player' && payload?.player) {
        const p = payload.player;
        const idStr = String(p.id);
        delta.removedIds = delta.removedIds.filter(id => String(id) !== idStr);
        const idx = delta.added.findIndex(x => String(x.id) === idStr);
        if (idx !== -1) delta.added[idx] = p;
        else delta.added.push(p);
      } else if (action === 'remove_player' && payload?.playerId !== undefined) {
        const pid = String(payload.playerId).trim();
        delta.added = delta.added.filter(x => String(x.id) !== pid);
        if (!delta.removedIds.includes(pid)) delta.removedIds.push(pid);
      } else if (action === 'reset_roster') {
        delta.added = [];
        delta.removedIds = [];
      } else {
        throw new Error('Invalid squad roster action.');
      }

      const savedRow = await this._saveSystemConfigRowRest(
        '__owcc_squad_roster__',
        'Squad Roster',
        'Squad Roster Delta Sync',
        JSON.stringify(delta),
        String(delta.added.length + delta.removedIds.length),
        existingRow
      );

      return {
        added: delta.added,
        removedIds: delta.removedIds,
        updatedAt: savedRow?.updated_at || null
      };
    }

    async addCentralRosterPlayer(player) {
      return await this._postCentralRoster({ action: 'add_player', player });
    }

    async removeCentralRosterPlayer(playerId) {
      return await this._postCentralRoster({ action: 'remove_player', playerId: String(playerId) });
    }

    async resetCentralRoster() {
      return await this._postCentralRoster({ action: 'reset_roster' });
    }

    // ==========================================
    // CENTRAL TEAM SHEETS SYNC
    // ==========================================

    getTodayLondonIso() {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
    }

    getMatchWeekEndSundayIso(matchDateIso) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(matchDateIso || ''))) return null;
      const [y, m, d] = String(matchDateIso).split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
        return null;
      }
      const dow = dt.getUTCDay();
      const daysToSunday = dow === 0 ? 0 : 7 - dow;
      return new Date(Date.UTC(y, m - 1, d + daysToSunday)).toISOString().slice(0, 10);
    }

    isTeamSheetActive(sheet, todayIso = null) {
      if (!sheet || !sheet.matchDate) return false;
      const weekEnd = this.getMatchWeekEndSundayIso(sheet.matchDate);
      if (!weekEnd) return false;
      const today = todayIso || this.getTodayLondonIso();
      return today <= weekEnd;
    }

    _parseTeamSheetsCommentary(raw) {
      if (!raw) return [];
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {}
      return [];
    }

    async getActiveTeamSheets() {
      try {
        const headers = await this._getAuthHeaders();
        if (!headers.Authorization) {
          return { teamSheets: [], latestNotification: null, serverDate: this.getTodayLondonIso(), updatedAt: null };
        }
        const resp = await fetch('/api/team-sheets', { headers, cache: 'no-store' });
        if (resp.ok) {
          const json = await resp.json();
          if (json && Array.isArray(json.teamSheets)) {
            return {
              teamSheets: json.teamSheets,
              latestNotification: json.latestNotification || json.teamSheets[0] || null,
              serverDate: json.serverDate || this.getTodayLondonIso(),
              updatedAt: json.updated_at || null
            };
          }
        }
      } catch (e) {
        // Fallback to direct Supabase REST for static previews
      }

      const todayIso = this.getTodayLondonIso();
      const row = await this._fetchSystemConfigRowRest('__owcc_team_sheets__');
      const active = this._parseTeamSheetsCommentary(row?.commentary)
        .filter(s => this.isTeamSheetActive(s, todayIso))
        .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
      return {
        teamSheets: active,
        latestNotification: active[0] || null,
        serverDate: todayIso,
        updatedAt: row?.updated_at || null
      };
    }

    async _postCentralTeamSheet(payload) {
      if (!this.isCaptainOrAdmin()) {
        throw new Error('Access denied: Only Captains and Club Admins can publish or modify team sheets.');
      }

      let useRestFallback = false;
      try {
        const resp = await fetch('/api/team-sheets', {
          method: 'POST',
          headers: await this._getAdminRequestHeaders(),
          body: JSON.stringify(payload)
        });
        if (resp.ok) {
          const json = await resp.json();
          return {
            teamSheet: json.teamSheet || null,
            teamSheets: Array.isArray(json.teamSheets) ? json.teamSheets : [],
            latestNotification: json.latestNotification || json.teamSheets?.[0] || null,
            pushSummary: json.pushSummary || null,
            updatedAt: json.updated_at || null
          };
        }
        if (resp.status === 404) {
          if (payload?.action === 'notify_team') {
            throw new Error('Push notification endpoint (/api/team-sheets) was not found on this host.');
          }
          useRestFallback = true;
        } else {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson.error || `Team sheet sync failed (${resp.status})`);
        }
      } catch (err) {
        if (payload?.action === 'notify_team') {
          throw err;
        }
        if (!useRestFallback && err && err.name !== 'TypeError') {
          throw err;
        }
        useRestFallback = true;
      }

      const todayIso = this.getTodayLondonIso();
      const existingRow = await this._fetchSystemConfigRowRest('__owcc_team_sheets__');
      let sheets = this._parseTeamSheetsCommentary(existingRow?.commentary)
        .filter(s => this.isTeamSheetActive(s, todayIso));

      const action = payload?.action;
      let savedSheet = null;
      const nowIso = new Date().toISOString();

      if (action === 'publish_team' && payload?.teamSheet) {
        const ts = payload.teamSheet;
        const weekEnd = this.getMatchWeekEndSundayIso(ts.matchDate);
        if (!weekEnd || todayIso > weekEnd) {
          throw new Error('Match date is in a past match week.');
        }
        const safeSlug = String(ts.team || '').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
        const sheetId = ts.id ? String(ts.id) : `ts_${safeSlug}_${ts.matchDate}`;
        savedSheet = {
          ...ts,
          id: sheetId,
          matchWeekEnd: weekEnd,
          publishedBy: payload.publishedBy || this.getUserName(),
          publishedByRole: this.isAdmin() ? 'admin' : 'captain',
          publishedAt: nowIso,
          updatedAt: nowIso
        };
        const idx = sheets.findIndex(
          s => s.id === sheetId || (String(s.team || '').toLowerCase() === String(ts.team || '').toLowerCase() && s.matchDate === ts.matchDate)
        );
        if (idx !== -1) sheets[idx] = savedSheet;
        else sheets.push(savedSheet);
      } else if (action === 'delete_team' && payload?.id) {
        sheets = sheets.filter(s => String(s.id) !== String(payload.id));
      } else {
        throw new Error('Invalid team sheet action.');
      }

      sheets.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
      const savedRow = await this._saveSystemConfigRowRest(
        '__owcc_team_sheets__',
        'Team Sheets',
        'Published Team Sheets Sync',
        JSON.stringify(sheets),
        String(sheets.length),
        existingRow
      );

      return {
        teamSheet: savedSheet,
        teamSheets: sheets,
        latestNotification: sheets[0] || null,
        updatedAt: savedRow?.updated_at || nowIso
      };
    }

    async publishTeamSheet(teamSheet) {
      return await this._postCentralTeamSheet({
        action: 'publish_team',
        teamSheet,
        publishedBy: this.getUserName(),
        sendPush: false
      });
    }

    async notifyTeamSheet(sheetId) {
      return await this._postCentralTeamSheet({
        action: 'notify_team',
        id: String(sheetId)
      });
    }

    async deleteTeamSheet(sheetId) {
      return await this._postCentralTeamSheet({
        action: 'delete_team',
        id: String(sheetId)
      });
    }

    async _postStagingTeamSheet(payload) {
      if (!this.isCaptainOrAdmin()) {
        throw new Error('Access denied: Only Captains and Club Admins can manage team sheet staging.');
      }
      const resp = await fetch('/api/team-sheets', {
        method: 'POST',
        headers: await this._getAdminRequestHeaders(),
        body: JSON.stringify(payload)
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json.error || `Team sheet staging request failed (${resp.status})`);
      }
      return json;
    }

    async getStagedTeamSheets() {
      return await this._postStagingTeamSheet({ action: 'list_staged' });
    }

    async setMatchDayExpectedTeams(matchDate, expectedTeams) {
      return await this._postStagingTeamSheet({
        action: 'set_match_day_teams',
        matchDate,
        expectedTeams
      });
    }

    async saveStagedTeamSheet(teamSheet) {
      return await this._postStagingTeamSheet({
        action: 'save_staged',
        teamSheet
      });
    }

    async moveStagedPlayer({ matchDate, fromSheetId, fromSlot, toTeam, toSlot }) {
      return await this._postStagingTeamSheet({
        action: 'move_staged_player',
        matchDate,
        fromSheetId,
        fromSlot,
        toTeam,
        toSlot
      });
    }

    async removeStagedPlayer(sheetId, slot) {
      return await this._postStagingTeamSheet({
        action: 'remove_staged_player',
        id: String(sheetId),
        slot: Number(slot)
      });
    }

    async setStagedTeamApproval(id, approved) {
      return await this._postStagingTeamSheet({
        action: 'set_staged_approval',
        id: String(id),
        approved: Boolean(approved)
      });
    }

    async deleteStagedTeamSheet(id) {
      return await this._postStagingTeamSheet({
        action: 'delete_staged',
        id: String(id)
      });
    }

    async publishStagedMatchDay(matchDate, options = {}) {
      return await this._postStagingTeamSheet({
        action: 'publish_day',
        matchDate,
        sendPush: options.sendPush !== false
      });
    }

    // ==========================================
    // AVAILABILITY METHODS (CENTRAL CLOUD SYNCED)
    // ==========================================

    _getAvailabilityRestConfig() {
      return {
        url: this.config.url || 'https://ssixfbneralxkkstdlni.supabase.co',
        key: this.config.anonKey || 'sb_publishable_Xe1ad1Bs2v7TAmGC_ZAaxA_8Fq8Bkp9',
        heading: '__owcc_squad_availability__'
      };
    }

    _parseAvailabilityCommentary(raw) {
      if (!raw) return {};
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      } catch (e) {}
      return {};
    }

    _applyAvailabilityActionToMap(map, payload) {
      const allowedStatuses = new Set(['available', 'unavailable', 'maybe', 'unset']);
      const defaultUpdatedBy = String(payload?.updatedBy || this.getUserName() || '').slice(0, 120);
      const mergeOne = (entry) => {
        const playerId = entry?.playerId !== undefined && entry?.playerId !== null ? String(entry.playerId).trim() : '';
        const matchId = entry?.matchId !== undefined && entry?.matchId !== null ? String(entry.matchId).trim() : '';
        const status = String(entry?.status || '').trim();
        if (!playerId || !matchId || !allowedStatuses.has(status)) {
          throw new Error('Invalid availability entry payload.');
        }
        const note = String(entry?.note || '').slice(0, 500);
        const key = `${playerId}_${matchId}`;
        if (status === 'unset' && !note.trim()) {
          delete map[key];
          return;
        }
        map[key] = {
          status,
          note,
          playerId,
          matchId,
          matchDate: String(entry?.matchDate || '').slice(0, 32),
          updatedAt: new Date().toISOString(),
          updatedBy: String(entry?.updatedBy || defaultUpdatedBy).slice(0, 120)
        };
      };

      const action = payload?.action;
      if (action === 'set_entry') {
        mergeOne(payload);
      } else if (action === 'bulk_set' && Array.isArray(payload.entries)) {
        for (const entry of payload.entries) {
          mergeOne(entry);
        }
      } else if (action === 'clear_player') {
        const playerId = payload?.playerId !== undefined && payload?.playerId !== null ? String(payload.playerId).trim() : '';
        if (!playerId) throw new Error('Missing playerId.');
        if (Array.isArray(payload.matchIds) && payload.matchIds.length > 0) {
          for (const mId of payload.matchIds) {
            delete map[`${playerId}_${String(mId).trim()}`];
          }
        } else {
          const prefix = `${playerId}_`;
          for (const k of Object.keys(map)) {
            if (k.startsWith(prefix)) delete map[k];
          }
        }
      } else {
        throw new Error('Unsupported availability action.');
      }
      return map;
    }

    async getAccessToken() {
      try {
        if (this.client?.auth?.getSession) {
          const { data } = await this.client.auth.getSession();
          if (data?.session?.access_token) return data.session.access_token;
        }
      } catch (e) {}
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
            const parsed = JSON.parse(localStorage.getItem(k) || '{}');
            if (parsed?.access_token) return parsed.access_token;
          }
        }
      } catch (e) {}
      return '';
    }

    async _getAuthHeaders(extra = {}) {
      const token = await this.getAccessToken();
      return token ? { ...extra, 'Authorization': `Bearer ${token}` } : { ...extra };
    }

    async getCentralAvailability() {
      try {
        const headers = await this._getAuthHeaders();
        const resp = await fetch('/api/availability', { headers, cache: 'no-store' });
        if (resp.ok) {
          const json = await resp.json();
          if (json && typeof json.availability === 'object') {
            return {
              availability: json.availability || {},
              signedUpCountsByTeam: json.signedUpCountsByTeam || null,
              updatedAt: json.updated_at || null,
              source: 'cloud'
            };
          }
        }
      } catch (e) {
        // Ignore network errors (e.g. local static server without Pages Functions) and try REST fallback
      }

      const { url, key, heading } = this._getAvailabilityRestConfig();
      const restResp = await fetch(
        `${url}/rest/v1/match_reports?heading=eq.${heading}&order=created_at.asc&limit=1&select=id,commentary,updated_at`,
        {
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`
          },
          cache: 'no-store'
        }
      );
      if (!restResp.ok) {
        throw new Error(`Failed to fetch central availability (${restResp.status})`);
      }
      const rows = await restResp.json();
      const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      return {
        availability: this._parseAvailabilityCommentary(row?.commentary),
        updatedAt: row?.updated_at || null,
        source: 'cloud'
      };
    }

    async _postCentralAvailability(payload) {
      let useRestFallback = false;
      try {
        const headers = await this._getAuthHeaders({ 'Content-Type': 'application/json' });
        const resp = await fetch('/api/availability', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });
        if (resp.ok) {
          const json = await resp.json();
          return {
            availability: json.availability || {},
            updatedAt: json.updated_at || null,
            source: 'cloud'
          };
        }
        if (resp.status === 404) {
          useRestFallback = true;
        } else {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson.error || `Availability sync failed (${resp.status})`);
        }
      } catch (err) {
        if (!useRestFallback && err && err.name !== 'TypeError') {
          throw err;
        }
        useRestFallback = true;
      }

      // Direct Supabase REST fallback for local static preview without /api/availability
      const { url, key, heading } = this._getAvailabilityRestConfig();
      const getResp = await fetch(
        `${url}/rest/v1/match_reports?heading=eq.${heading}&order=created_at.asc&limit=1&select=id,commentary,updated_at`,
        {
          headers: { 'apikey': key, 'Authorization': `Bearer ${key}` },
          cache: 'no-store'
        }
      );
      if (!getResp.ok) {
        throw new Error(`Supabase availability read failed (${getResp.status})`);
      }
      const rows = await getResp.json();
      const existingRow = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      const currentMap = this._parseAvailabilityCommentary(existingRow?.commentary);
      this._applyAvailabilityActionToMap(currentMap, payload);

      const serialized = JSON.stringify(currentMap);
      const countStr = String(Object.keys(currentMap).length);
      const nowIso = new Date().toISOString();

      if (existingRow && existingRow.id) {
        const patchResp = await fetch(
          `${url}/rest/v1/match_reports?id=eq.${encodeURIComponent(existingRow.id)}`,
          {
            method: 'PATCH',
            headers: {
              'apikey': key,
              'Authorization': `Bearer ${key}`,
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
          throw new Error(`Supabase availability update failed (${patchResp.status})`);
        }
        const patched = await patchResp.json();
        return {
          availability: currentMap,
          updatedAt: patched?.[0]?.updated_at || nowIso,
          source: 'cloud'
        };
      }

      const postResp = await fetch(`${url}/rest/v1/match_reports`, {
        method: 'POST',
        headers: {
          'apikey': key,
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          heading,
          team: 'All Teams',
          opposition: 'Availability Calendar',
          match_date: '2026-01-01',
          season: 2027,
          venue: 'Hayes Hill',
          result: countStr,
          scores_summary: 'Squad Availability Sync',
          commentary: serialized,
          author_name: 'OWCC System',
          author_email: 'system@owcc.co.uk',
          status: 'pending'
        })
      });
      if (!postResp.ok) {
        throw new Error(`Supabase availability insert failed (${postResp.status})`);
      }
      const created = await postResp.json();
      const createdId = created?.[0]?.id;
      if (createdId) {
        await fetch(`${url}/rest/v1/match_reports?id=eq.${encodeURIComponent(createdId)}`, {
          method: 'PATCH',
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ status: 'config', updated_at: nowIso })
        }).catch(() => {});
      }
      return {
        availability: currentMap,
        updatedAt: created?.[0]?.updated_at || nowIso,
        source: 'cloud'
      };
    }

    async setCentralAvailabilityEntry(playerId, matchId, matchDate, status, note = '') {
      return await this._postCentralAvailability({
        action: 'set_entry',
        playerId: String(playerId),
        matchId: String(matchId),
        matchDate: String(matchDate || ''),
        status,
        note: String(note || ''),
        updatedBy: this.getUserName()
      });
    }

    async bulkSetCentralAvailability(entries) {
      return await this._postCentralAvailability({
        action: 'bulk_set',
        entries: Array.isArray(entries) ? entries : [],
        updatedBy: this.getUserName()
      });
    }

    async clearCentralPlayerAvailability(playerId, matchIds = null) {
      return await this._postCentralAvailability({
        action: 'clear_player',
        playerId: String(playerId),
        matchIds: Array.isArray(matchIds) ? matchIds.map(String) : null,
        updatedBy: this.getUserName()
      });
    }

    async getSquadAvailability(team = 'all') {
      try {
        const res = await this.getCentralAvailability();
        if (res && res.availability) {
          localStorage.setItem(STORAGE_KEY_LOCAL_AVAIL, JSON.stringify(res.availability));
          return res.availability;
        }
      } catch (e) {
        console.warn('Central availability fallback to local cache:', e.message);
      }
      const stored = localStorage.getItem(STORAGE_KEY_LOCAL_AVAIL);
      return stored ? JSON.parse(stored) : {};
    }

    async saveMyAvailability(matchId, matchDate, status, note = '') {
      if (!this.currentUser) {
        throw new Error('You must be signed in to update your availability.');
      }

      const userId = String(this.currentUser.id);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);

      try {
        const res = await this.setCentralAvailabilityEntry(userId, matchId, matchDate, status, note);
        return res.availability[`${userId}_${matchId}`] || null;
      } catch (e) {
        if (isUuid && this.client) {
          const { data, error } = await this.client
            .from('player_availability')
            .upsert({
              user_id: userId,
              match_id: String(matchId),
              match_date: String(matchDate),
              status: status,
              note: note,
              updated_at: new Date().toISOString()
            }, { onConflict: 'user_id,match_id' });
          if (error) throw error;
          return data;
        }
        throw e;
      }
    }

    async adminOverrideAvailability(targetUserId, matchId, matchDate, status, note = '', assignedTeam = '') {
      if (!this.isAdmin()) {
        throw new Error('Access denied: Admin credentials required to override other players.');
      }

      const idStr = String(targetUserId);
      const res = await this.setCentralAvailabilityEntry(idStr, matchId, matchDate, status, note);
      return res.availability[`${idStr}_${matchId}`] || null;
    }

    // ==========================================
    // FANTASY CRICKET LEAGUE METHODS (CLOUD SYNCHRONIZED)
    // ==========================================

    async getLeaderboard() {
      let cloudTeams = [];

      // 1. Fetch from Cloudflare Serverless /api/fantasy-teams
      try {
        const resp = await fetch('/api/fantasy-teams?t=' + Date.now(), { cache: 'no-store' });
        if (resp.ok) {
          const data = await resp.json();
          if (data && Array.isArray(data.teams)) {
            cloudTeams = data.teams;
          }
        }
      } catch (e) {
        // ignore
      }

      // 2. Direct Supabase REST fallback if /api/fantasy-teams did not respond
      if (cloudTeams.length === 0) {
        try {
          const supaUrl = this.config.url || 'https://ssixfbneralxkkstdlni.supabase.co';
          const supaKey = this.config.anonKey || 'sb_publishable_Xe1ad1Bs2v7TAmGC_ZAaxA_8Fq8Bkp9';
          const supaResp = await fetch(`${supaUrl}/rest/v1/match_reports?heading=eq.__owcc_standard_fantasy_teams__&select=id,season,commentary`, {
            headers: {
              'apikey': supaKey,
              'Authorization': `Bearer ${supaKey}`
            },
            cache: 'no-store'
          });
          if (supaResp.ok) {
            const rows = await supaResp.json();
            if (rows && rows.length > 0 && rows[0].commentary) {
              const parsed = JSON.parse(rows[0].commentary);
              if (Array.isArray(parsed)) cloudTeams = parsed;
            }
          }
        } catch (e) {
          // ignore
        }
      }

      // 3. Also check fantasy_teams in Supabase if client is active
      let dbTeams = [];
      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('fantasy_teams')
            .select('*, profiles(full_name, email, primary_team)')
            .order('total_points', { ascending: false });
          if (!error && data && Array.isArray(data)) {
            dbTeams = data.map(t => ({
              id: t.id,
              userId: t.user_id,
              teamName: t.team_name,
              managerName: (t.profiles && t.profiles.full_name) || t.manager_name,
              captainId: t.captain_id,
              viceCaptainId: t.vice_captain_id,
              totalPoints: t.total_points || 0,
              gameweekPoints: t.gameweek_points || 0,
              players: t.players,
              updated_at: t.updated_at
            }));
          }
        } catch (e) {
          // ignore
        }
      }

      // 4. Merge cloudTeams and dbTeams cleanly (no duplicates)
      const combinedMap = new Map();

      // Seed with cloudTeams first
      cloudTeams.forEach(t => {
        const key = t.id || t.userId || (t.teamName ? t.teamName.trim().toLowerCase() : Math.random().toString());
        combinedMap.set(key, t);
      });

      // Merge dbTeams (match by id, userId, or teamName)
      dbTeams.forEach(t => {
        let matchedKey = null;
        for (const [k, v] of combinedMap.entries()) {
          if ((t.id && v.id === t.id) || (t.userId && v.userId === t.userId) || (t.teamName && v.teamName && t.teamName.trim().toLowerCase() === v.teamName.trim().toLowerCase())) {
            matchedKey = k;
            break;
          }
        }
        if (matchedKey) {
          const existing = combinedMap.get(matchedKey);
          combinedMap.set(matchedKey, { ...existing, ...t });
        } else {
          const key = t.id || t.userId || (t.teamName ? t.teamName.trim().toLowerCase() : Math.random().toString());
          combinedMap.set(key, t);
        }
      });

      let teams = Array.from(combinedMap.values());

      // 5. Fallback local store if both cloud and db returned empty
      if (teams.length === 0) {
        const stored = localStorage.getItem(STORAGE_KEY_LOCAL_TEAMS);
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length > 0) teams = parsed;
          } catch (e) {}
        }
      }

      // 6. Sort and set rankings & isUserTeam
      teams.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
      const currentUserId = this.currentUser ? this.currentUser.id : null;
      const currentUserName = this.getUserName() ? this.getUserName().trim().toLowerCase() : '';

      teams.forEach((t, i) => {
        t.rank = i + 1;
        const matchesUser = Boolean(
          (currentUserId && t.userId && String(t.userId) === String(currentUserId)) ||
          (currentUserName && t.managerName && t.managerName.trim().toLowerCase() === currentUserName)
        );
        t.isUserTeam = matchesUser;
      });

      localStorage.setItem(STORAGE_KEY_LOCAL_TEAMS, JSON.stringify(teams));
      return teams;
    }

    async getMyFantasyTeam() {
      if (!this.currentUser) return null;
      const userId = this.currentUser.id;
      const userName = this.getUserName() ? this.getUserName().trim().toLowerCase() : '';

      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('fantasy_teams')
            .select('*')
            .eq('user_id', userId)
            .maybeSingle();
          if (!error && data) return data;
        } catch (e) {}
      }

      // Check shared cloud leaderboard list
      const list = await this.getLeaderboard();
      return list.find(t => 
        (t.userId && String(t.userId) === String(userId)) || 
        (userName && t.managerName && t.managerName.trim().toLowerCase() === userName)
      ) || null;
    }

    async saveMyFantasyTeam(teamData) {
      if (!this.currentUser) {
        throw new Error('You must be signed in to create or update your fantasy team.');
      }

      if (teamData && teamData.competition && /^(winter|junior)/i.test(String(teamData.competition))) {
        console.warn('[Fantasy Sync] Ignoring saveMyFantasyTeam call for non-Summer competition:', teamData.competition);
        return null;
      }

      const userId = this.currentUser.id;
      const managerName = this.getUserName();

      const teamObj = {
        id: teamData.id || ('ft-' + (userId || Date.now())),
        userId: userId,
        teamName: teamData.teamName || `${managerName}'s XI`,
        managerName: managerName,
        captainId: String(teamData.captainId || ''),
        viceCaptainId: String(teamData.viceCaptainId || ''),
        players: teamData.players || [],
        totalPoints: teamData.totalPoints !== undefined ? teamData.totalPoints : 0,
        gameweekPoints: teamData.gameweekPoints !== undefined ? teamData.gameweekPoints : 0,
        updated_at: new Date().toISOString()
      };

      // 1. Try Supabase fantasy_teams table if user has an active authenticated session
      if (this.client) {
        try {
          const payload = {
            user_id: userId,
            team_name: teamObj.teamName,
            manager_name: managerName,
            captain_id: teamObj.captainId,
            vice_captain_id: teamObj.viceCaptainId,
            players: teamObj.players,
            updated_at: teamObj.updated_at
          };
          await this.client
            .from('fantasy_teams')
            .upsert(payload, { onConflict: 'user_id' });
        } catch (e) {
          console.warn('[Fantasy Sync] Direct Supabase fantasy_teams upsert skipped/failed:', e.message);
        }
      }

      // 2. Broadcast to Cloudflare Pages serverless API /api/fantasy-teams
      const headers = await this._getAuthHeaders({ 'Content-Type': 'application/json' });
      const apiResp = await fetch('/api/fantasy-teams', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'upsert_team',
          team: teamObj
        })
      });
      if (!apiResp.ok) {
        const errBody = await apiResp.json().catch(() => ({}));
        throw new Error(errBody.error || `Fantasy save failed (${apiResp.status}). Your team was not saved.`);
      }

      // 3. Also patch directly to Supabase match_reports config row
      await this._broadcastStandardTeamToSupabaseConfig(teamObj);

      // 4. Update local storage
      const list = await this.getLeaderboard();
      const idx = list.findIndex(t => t.userId === userId || (t.teamName && t.teamName.toLowerCase() === teamObj.teamName.toLowerCase()));
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...teamObj, isUserTeam: true };
      } else {
        list.push({ ...teamObj, isUserTeam: true });
      }
      list.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
      list.forEach((t, i) => { t.rank = i + 1; });
      localStorage.setItem(STORAGE_KEY_LOCAL_TEAMS, JSON.stringify(list));

      return teamObj;
    }

    async _broadcastStandardTeamToSupabaseConfig(teamObj) {
      const supaUrl = this.config.url || 'https://ssixfbneralxkkstdlni.supabase.co';
      const key = this.config.anonKey || 'sb_publishable_Xe1ad1Bs2v7TAmGC_ZAaxA_8Fq8Bkp9';
      try {
        const resp = await fetch(`${supaUrl}/rest/v1/match_reports?heading=eq.__owcc_standard_fantasy_teams__&select=id,commentary`, {
          headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
        });
        if (!resp.ok) return;
        const rows = await resp.json();
        if (!rows || rows.length === 0) return;

        let teams = [];
        try { teams = JSON.parse(rows[0].commentary) || []; } catch (e) {}

        const idx = teams.findIndex(t => 
          (teamObj.id && t.id === teamObj.id) || 
          (teamObj.userId && t.userId === teamObj.userId) || 
          (teamObj.teamName && t.teamName && t.teamName.trim().toLowerCase() === teamObj.teamName.trim().toLowerCase())
        );
        if (idx !== -1) {
          teams[idx] = { ...teams[idx], ...teamObj };
        } else {
          teams.push(teamObj);
        }

        teams.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
        teams.forEach((t, i) => { t.rank = i + 1; });

        await fetch(`${supaUrl}/rest/v1/match_reports?heading=eq.__owcc_standard_fantasy_teams__`, {
          method: 'PATCH',
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ commentary: JSON.stringify(teams) })
        });
      } catch (err) {
        console.warn('[Fantasy Sync] Direct Supabase match_reports patch failed:', err);
      }
    }

    async _broadcastStandardPointsToSupabaseConfig(teamId, totalPts, gwPts) {
      const supaUrl = this.config.url || 'https://ssixfbneralxkkstdlni.supabase.co';
      const key = this.config.anonKey || 'sb_publishable_Xe1ad1Bs2v7TAmGC_ZAaxA_8Fq8Bkp9';
      try {
        const resp = await fetch(`${supaUrl}/rest/v1/match_reports?heading=eq.__owcc_standard_fantasy_teams__&select=id,commentary`, {
          headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
        });
        if (!resp.ok) return;
        const rows = await resp.json();
        if (!rows || rows.length === 0) return;

        let teams = [];
        try { teams = JSON.parse(rows[0].commentary) || []; } catch (e) {}

        const found = teams.find(t => t.id === teamId);
        if (found) {
          found.totalPoints = totalPts;
          found.gameweekPoints = gwPts;
          teams.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
          teams.forEach((t, i) => { t.rank = i + 1; });

          await fetch(`${supaUrl}/rest/v1/match_reports?heading=eq.__owcc_standard_fantasy_teams__`, {
            method: 'PATCH',
            headers: {
              'apikey': key,
              'Authorization': `Bearer ${key}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ commentary: JSON.stringify(teams) })
          });
        }
      } catch (err) {
        console.warn('[Fantasy Sync] Direct Supabase match_reports points patch failed:', err);
      }
    }

    async _broadcastStandardTeamDeleteToSupabaseConfig(teamId) {
      const supaUrl = this.config.url || 'https://ssixfbneralxkkstdlni.supabase.co';
      const key = this.config.anonKey || 'sb_publishable_Xe1ad1Bs2v7TAmGC_ZAaxA_8Fq8Bkp9';
      try {
        const resp = await fetch(`${supaUrl}/rest/v1/match_reports?heading=eq.__owcc_standard_fantasy_teams__&select=id,commentary`, {
          headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
        });
        if (!resp.ok) return;
        const rows = await resp.json();
        if (!rows || rows.length === 0) return;

        let teams = [];
        try { teams = JSON.parse(rows[0].commentary) || []; } catch (e) {}

        teams = teams.filter(t => t.id !== teamId);
        teams.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
        teams.forEach((t, i) => { t.rank = i + 1; });

        await fetch(`${supaUrl}/rest/v1/match_reports?heading=eq.__owcc_standard_fantasy_teams__`, {
          method: 'PATCH',
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ commentary: JSON.stringify(teams) })
        });
      } catch (err) {
        console.warn('[Fantasy Sync] Direct Supabase match_reports delete patch failed:', err);
      }
    }

    async adminUpdateFantasyPoints(teamId, totalPts, gwPts) {
      if (!this.isAdmin()) {
        throw new Error('Access denied: Admin credentials required to update fantasy points.');
      }

      // 1. Update fantasy_teams table if client available
      if (this.client) {
        try {
          await this.client
            .from('fantasy_teams')
            .update({
              total_points: totalPts,
              gameweek_points: gwPts,
              updated_at: new Date().toISOString()
            })
            .eq('id', teamId);
        } catch (e) {
          console.warn('[Fantasy Sync] Direct db points update skipped/failed:', e.message);
        }
      }

      // 2. Broadcast to Cloudflare Pages serverless API
      try {
        const headers = await this._getAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/fantasy-teams', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'update_points',
            teamId: teamId,
            totalPoints: totalPts,
            gameweekPoints: gwPts
          })
        });
      } catch (e) {
        console.warn('[Fantasy Sync] /api/fantasy-teams update_points failed:', e.message);
      }

      // 3. Patch directly to Supabase match_reports config row
      await this._broadcastStandardPointsToSupabaseConfig(teamId, totalPts, gwPts);

      // 4. Update local store
      const teams = await this.getLeaderboard();
      const found = teams.find(t => t.id === teamId);
      if (found) {
        found.totalPoints = totalPts;
        found.gameweekPoints = gwPts;
        teams.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
        teams.forEach((t, i) => { t.rank = i + 1; });
        localStorage.setItem(STORAGE_KEY_LOCAL_TEAMS, JSON.stringify(teams));
      }
      return found;
    }

    async adminDeleteFantasyTeam(teamId) {
      if (!this.isAdmin()) {
        throw new Error('Access denied: Admin credentials required to delete fantasy teams.');
      }

      // 1. Delete from fantasy_teams table if client available
      if (this.client) {
        try {
          await this.client
            .from('fantasy_teams')
            .delete()
            .eq('id', teamId);
        } catch (e) {
          console.warn('[Fantasy Sync] Direct db delete skipped/failed:', e.message);
        }
      }

      // 2. Broadcast to Cloudflare Pages serverless API
      try {
        const headers = await this._getAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/fantasy-teams', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'delete_team',
            teamId: teamId
          })
        });
      } catch (e) {
        console.warn('[Fantasy Sync] /api/fantasy-teams delete_team failed:', e.message);
      }

      // 3. Patch directly to Supabase match_reports config row
      await this._broadcastStandardTeamDeleteToSupabaseConfig(teamId);

      // 4. Update local store
      let teams = await this.getLeaderboard();
      teams = teams.filter(t => t.id !== teamId);
      teams.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
      teams.forEach((t, i) => { t.rank = i + 1; });
      localStorage.setItem(STORAGE_KEY_LOCAL_TEAMS, JSON.stringify(teams));
      return true;
    }

    // ==========================================
    // MATCH REPORTS & ARCHIVES (SUBMISSIONS & APPROVALS)
    // ==========================================

    _getLocalReports() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_LOCAL_REPORTS);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return [];
    }

    _saveLocalReports(reports) {
      localStorage.setItem(STORAGE_KEY_LOCAL_REPORTS, JSON.stringify(reports));
    }

    inferOutcome(result, opposition = '', heading = '') {
      const r = String(result || '').toLowerCase();
      const h = String(heading || '').toLowerCase();
      const opp = String(opposition || '').toLowerCase().trim();
      const combined = `${r} ${h}`;

      if (combined.includes('lost') || combined.includes('lose') || combined.includes('defeat')) return 'lose';
      if (combined.includes('drawn') || combined.includes('draw') || combined.includes('tie') || combined.includes('tied') || combined.includes('abandon') || combined.includes('cancel')) return 'draw';

      if (opp && (r.includes(`${opp} won`) || r.includes(`${opp} win`) || h.includes(`${opp} win`) || h.includes(`${opp} won`))) {
        return 'lose';
      }
      if (r.includes('won') || r.includes('win')) return 'win';
      return 'win';
    }

    _stripOutcomeTag(text) {
      return String(text || '').replace(/\s*\[\[outcome:(win|lose|draw)\]\]\s*/gi, ' ').trim();
    }

    _normalizeReportRecord(rep) {
      if (!rep || typeof rep !== 'object') return rep;
      const rawScores = String(rep.scores_summary || '');
      const rawComm = String(rep.commentary || '');
      const tagMatch = rawScores.match(/\[\[outcome:(win|lose|draw)\]\]/i) || rawComm.match(/\[\[outcome:(win|lose|draw)\]\]/i);
      const explicitOutcome = rep.outcome ? String(rep.outcome).toLowerCase() : (tagMatch ? tagMatch[1].toLowerCase() : '');
      const cleanScores = this._stripOutcomeTag(rawScores);
      const cleanComm = this._stripOutcomeTag(rawComm);
      const resolvedOutcome = (explicitOutcome === 'win' || explicitOutcome === 'lose' || explicitOutcome === 'draw')
        ? explicitOutcome
        : this.inferOutcome(rep.result, rep.opposition, rep.heading);
      return {
        ...rep,
        scores_summary: cleanScores,
        commentary: cleanComm,
        outcome: resolvedOutcome
      };
    }

    getReportOutcome(rep) {
      if (rep && rep.outcome) {
        const o = String(rep.outcome).toLowerCase();
        if (o === 'win' || o === 'lose' || o === 'draw') return o;
      }
      const norm = this._normalizeReportRecord(rep);
      return norm ? norm.outcome : this.inferOutcome(rep ? rep.result : '');
    }

    async submitMatchReport(reportData) {
      if (!reportData.heading || !reportData.heading.trim()) {
        throw new Error('Please provide a match report heading / title.');
      }
      if (!reportData.result || !reportData.result.trim()) {
        throw new Error('Please provide the match result (e.g. Won by 4 wickets).');
      }
      if (!reportData.commentary || !reportData.commentary.trim()) {
        throw new Error('Please enter the match commentary / write-up.');
      }
      if (!reportData.match_date) {
        throw new Error('Please enter the match date.');
      }

      const matchDateStr = String(reportData.match_date).trim();
      const season = reportData.season ? parseInt(reportData.season, 10) : parseInt(matchDateStr.split('-')[0], 10);
      const outcome = (reportData.outcome || this.inferOutcome(reportData.result)).toLowerCase();

      const payload = {
        heading: reportData.heading.trim(),
        team: reportData.team || '1st XI',
        opposition: (reportData.opposition || '').trim(),
        match_date: matchDateStr,
        season: isNaN(season) ? new Date().getFullYear() : season,
        venue: reportData.venue || 'Hayes Hill',
        outcome: outcome,
        result: reportData.result.trim(),
        scores_summary: (reportData.scores_summary || '').trim(),
        commentary: reportData.commentary.trim(),
        author_name: (reportData.author_name || this.getUserName() || 'Club Member').trim(),
        author_email: (reportData.author_email || (this.currentUser && this.currentUser.email) || '').trim(),
        status: 'pending',
        submitted_by: this.getUserId() || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      if (this.client) {
        try {
          let insertPayload = { ...payload, id: crypto.randomUUID() };
          let res = await this.client
            .from('match_reports')
            .insert([insertPayload]);

          // Fallback if live Supabase table does not yet have 'outcome' column
          if (res.error && res.error.message && res.error.message.includes('outcome')) {
            console.warn('Supabase match_reports lacks "outcome" column, embedding outcome tag and retrying...');
            delete insertPayload.outcome;
            const baseScores = this._stripOutcomeTag(insertPayload.scores_summary);
            insertPayload.scores_summary = baseScores ? `${baseScores} [[outcome:${outcome}]]` : `[[outcome:${outcome}]]`;
            res = await this.client
              .from('match_reports')
              .insert([insertPayload]);
          }

          if (!res.error) {
            return {
              success: true,
              id: insertPayload.id,
              report: this._normalizeReportRecord(insertPayload),
              message: 'Match report submitted successfully. It will be reviewed by the club editor before publishing.'
            };
          }
          if (res.error) {
            throw new Error(res.error.message || 'Could not submit match report to database.');
          }
        } catch (err) {
          throw err;
        }
      }

      // Fallback local store
      const local = this._getLocalReports();
      const newEntry = {
        ...payload,
        id: 'rep-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6)
      };
      local.unshift(newEntry);
      this._saveLocalReports(local);
      return {
        success: true,
        id: newEntry.id,
        report: newEntry,
        message: 'Match report submitted successfully. It will be reviewed by the club editor before publishing.'
      };
    }

    async getPublishedMatchReports({ team = 'all', season = 'all', search = '', limit = 50, offset = 0 } = {}) {
      if (this.client) {
        try {
          let query = this.client
            .from('match_reports')
            .select('id, heading, team, opposition, match_date, season, venue, result, scores_summary, commentary, author_name, status, approved_by, approved_at, created_at, updated_at')
            .eq('status', 'published')
            .order('match_date', { ascending: false });

          if (team && team !== 'all') {
            query = query.eq('team', team);
          }
          if (season && season !== 'all') {
            query = query.eq('season', parseInt(season, 10));
          }
          if (search && search.trim()) {
            query = query.or(`heading.ilike.%${search.trim()}%,commentary.ilike.%${search.trim()}%,opposition.ilike.%${search.trim()}%`);
          }
          query = query.range(offset, offset + limit - 1);

          const { data, error } = await query;
          if (!error && data) {
            return data
              .filter(r => !(r.heading || '').startsWith('__owcc_'))
              .map(r => this._normalizeReportRecord(r));
          }
        } catch (err) {
          console.warn('Supabase getPublishedMatchReports fallback to local storage:', err);
        }
      }

      // Fallback local store
      let list = this._getLocalReports().filter(r => r.status === 'published');
      if (team && team !== 'all') {
        list = list.filter(r => r.team === team);
      }
      if (season && season !== 'all') {
        const sNum = parseInt(season, 10);
        list = list.filter(r => r.season === sNum);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(r => 
          (r.heading && r.heading.toLowerCase().includes(q)) ||
          (r.commentary && r.commentary.toLowerCase().includes(q)) ||
          (r.opposition && r.opposition.toLowerCase().includes(q)) ||
          (r.author_name && r.author_name.toLowerCase().includes(q))
        );
      }
      list.sort((a, b) => new Date(b.match_date) - new Date(a.match_date));
      return list.slice(offset, offset + limit);
    }

    async _syncLocalPendingReports() {
      if (!this.client) return;
      try {
        const local = this._getLocalReports();
        const pendingLocal = local.filter(r => r.status === 'pending' && (typeof r.id === 'string' && r.id.startsWith('rep-')));
        if (pendingLocal.length === 0) return;

        for (const report of pendingLocal) {
          const { id, ...dbPayload } = report;
          let insertPayload = { ...dbPayload };
          if (!insertPayload.outcome) {
            insertPayload.outcome = this.inferOutcome(insertPayload.result);
          }
          let res = await this.client.from('match_reports').insert([insertPayload]).select();
          if (res.error && res.error.message && res.error.message.includes('outcome')) {
            delete insertPayload.outcome;
            res = await this.client.from('match_reports').insert([insertPayload]).select();
          }
          if (!res.error && res.data && res.data.length > 0) {
            const updatedLocal = this._getLocalReports().filter(r => r.id !== id);
            this._saveLocalReports(updatedLocal);
          }
        }
      } catch (err) {
        // Silently ignore if table doesn't exist yet
      }
    }

    async getPendingMatchReports() {
      let combined = [];
      let publishedHeadings = new Set();
      if (this.client) {
        try {
          await this._syncLocalPendingReports();
          const { data, error } = await this.client
            .from('match_reports')
            .select('*')
            .order('created_at', { ascending: false });
          if (!error && data) {
            data.forEach(item => {
              if ((item.heading || '').startsWith('__owcc_')) return;
              if (item.status === 'published') {
                publishedHeadings.add(item.heading);
              } else if (item.status === 'pending') {
                combined.push(this._normalizeReportRecord(item));
              }
            });
          }
        } catch (err) {
          console.warn('Supabase getPendingMatchReports fallback:', err);
        }
      }

      // Check local reports and reconcile any that are already published
      const localReports = this._getLocalReports();
      let localModified = false;
      const localPending = [];
      for (const r of localReports) {
        if (r.status === 'pending') {
          if (publishedHeadings.has(r.heading)) {
            r.status = 'published';
            localModified = true;
          } else {
            localPending.push(r);
          }
        }
      }
      if (localModified) {
        this._saveLocalReports(localReports);
      }

      for (const lp of localPending) {
        if (!combined.some(c => c.id === lp.id || (c.heading === lp.heading && c.match_date === lp.match_date))) {
          combined.push(lp);
        }
      }
      return combined.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }

    async approveMatchReport(reportId) {
      let updatedReport = null;
      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('match_reports')
            .update({
              status: 'published',
              approved_at: new Date().toISOString(),
              approved_by: this.getUserId() || null,
              updated_at: new Date().toISOString()
            })
            .eq('id', reportId)
            .select();
          if (!error && data && data.length > 0) {
            updatedReport = data[0];
          }
        } catch (err) {
          console.warn('Supabase approveMatchReport fallback:', err);
        }
      }

      // Always update local cache so it never reappears in pending
      const list = this._getLocalReports();
      const found = list.find(r => r.id === reportId || (updatedReport && r.heading === updatedReport.heading));
      if (found) {
        found.status = 'published';
        found.approved_at = new Date().toISOString();
        this._saveLocalReports(list);
        return updatedReport || found;
      }
      if (updatedReport) return updatedReport;
      throw new Error('Report not found with ID: ' + reportId);
    }

    async rejectMatchReport(reportId) {
      let rejectedReport = null;
      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('match_reports')
            .update({
              status: 'rejected',
              updated_at: new Date().toISOString()
            })
            .eq('id', reportId)
            .select();
          if (!error && data && data.length > 0) {
            rejectedReport = data[0];
          }
        } catch (err) {
          console.warn('Supabase rejectMatchReport fallback:', err);
        }
      }

      // Always update local cache
      const list = this._getLocalReports();
      const found = list.find(r => r.id === reportId || (rejectedReport && r.heading === rejectedReport.heading));
      if (found) {
        found.status = 'rejected';
        this._saveLocalReports(list);
        return rejectedReport || found;
      }
      if (rejectedReport) return rejectedReport;
      throw new Error('Report not found with ID: ' + reportId);
    }

    async deleteMatchReport(reportId) {
      if (this.client) {
        try {
          await this.client
            .from('match_reports')
            .delete()
            .eq('id', reportId);
        } catch (err) {
          console.warn('Supabase deleteMatchReport fallback:', err);
        }
      }

      // Always remove from local cache permanently
      let list = this._getLocalReports();
      list = list.filter(r => r.id !== reportId);
      this._saveLocalReports(list);
      return true;
    }

    async updateMatchReport(reportId, updates) {
      if (!this.isAdmin()) {
        throw new Error('Only Club Admins can edit match reports.');
      }
      const outcome = (updates.outcome || this.inferOutcome(updates.result, updates.opposition, updates.heading)).toLowerCase();
      const cleanScores = this._stripOutcomeTag(updates.scores_summary || '');
      const cleanComm = this._stripOutcomeTag(updates.commentary || '');
      const matchDateStr = String(updates.match_date || '').trim();
      const season = updates.season ? parseInt(updates.season, 10) : (matchDateStr ? parseInt(matchDateStr.split('-')[0], 10) : new Date().getFullYear());

      const payload = {
        heading: String(updates.heading || '').trim(),
        team: updates.team || '1st XI',
        opposition: String(updates.opposition || '').trim(),
        match_date: matchDateStr,
        season: isNaN(season) ? new Date().getFullYear() : season,
        venue: updates.venue || 'Hayes Hill',
        outcome: outcome,
        result: String(updates.result || '').trim(),
        scores_summary: cleanScores,
        commentary: cleanComm,
        updated_at: new Date().toISOString()
      };

      let updatedRow = null;
      if (this.client) {
        try {
          let dbPayload = { ...payload };
          let res = await this.client
            .from('match_reports')
            .update(dbPayload)
            .eq('id', reportId)
            .select();

          if (res.error && res.error.message && res.error.message.includes('outcome')) {
            delete dbPayload.outcome;
            dbPayload.scores_summary = cleanScores ? `${cleanScores} [[outcome:${outcome}]]` : `[[outcome:${outcome}]]`;
            res = await this.client
              .from('match_reports')
              .update(dbPayload)
              .eq('id', reportId)
              .select();
          }

          if (res.error) throw res.error;
          if (res.data && res.data.length > 0) {
            updatedRow = this._normalizeReportRecord(res.data[0]);
          }
        } catch (err) {
          console.warn('Supabase updateMatchReport error:', err);
          throw err;
        }
      }

      const local = this._getLocalReports();
      const idx = local.findIndex(r => r.id === reportId);
      if (idx !== -1) {
        local[idx] = { ...local[idx], ...payload };
        this._saveLocalReports(local);
        if (!updatedRow) updatedRow = this._normalizeReportRecord(local[idx]);
      }
      return updatedRow || { id: reportId, ...payload };
    }

    async clearAllPendingReports() {
      if (this.client) {
        try {
          await this.client
            .from('match_reports')
            .delete()
            .eq('status', 'pending')
            .not('heading', 'like', '__owcc_%');
        } catch (err) {
          console.warn('Supabase clearAllPendingReports fallback:', err);
        }
      }
      let list = this._getLocalReports();
      list = list.filter(r => r.status !== 'pending');
      this._saveLocalReports(list);
      return true;
    }

    // ==========================================
    // NEWS ARTICLES (SUBMISSIONS & APPROVALS)
    // ==========================================

    _getLocalNewsArticles() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_LOCAL_NEWS);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return [];
    }

    _saveLocalNewsArticles(articles) {
      localStorage.setItem(STORAGE_KEY_LOCAL_NEWS, JSON.stringify(articles));
    }

    async submitNewsArticle(articleData) {
      if (!articleData.heading || !articleData.heading.trim()) {
        throw new Error('Please provide an article headline.');
      }
      if (!articleData.content || !articleData.content.trim()) {
        throw new Error('Please enter the article story / content.');
      }

      const payload = {
        heading: articleData.heading.trim(),
        subheading: (articleData.subheading || '').trim(),
        category: articleData.category || 'general',
        article_date: articleData.article_date || new Date().toISOString().split('T')[0],
        author_name: (articleData.author_name || this.getUserName() || 'Club Press').trim(),
        author_email: (articleData.author_email || (this.currentUser && this.currentUser.email) || '').trim(),
        content: articleData.content.trim(),
        image_url: (articleData.image_url || '').trim(),
        image_caption: (articleData.image_caption || '').trim(),
        status: 'pending',
        submitted_by: this.getUserId() || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      if (this.client) {
        try {
          payload.id = crypto.randomUUID();
          const { error } = await this.client
            .from('news_articles')
            .insert([payload]);
          if (!error) {
            return {
              success: true,
              id: payload.id,
              article: payload,
              message: 'News article submitted successfully. It will be reviewed by the club editor before publishing.'
            };
          }
          if (error) {
            throw new Error(error.message || 'Could not submit news article to database.');
          }
        } catch (err) {
          throw err;
        }
      }

      // Fallback local store
      const local = this._getLocalNewsArticles();
      const newEntry = {
        ...payload,
        id: 'news-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6)
      };
      local.unshift(newEntry);
      this._saveLocalNewsArticles(local);
      return {
        success: true,
        id: newEntry.id,
        article: newEntry,
        message: 'News article submitted successfully. It will be reviewed by the club editor before publishing.'
      };
    }

    async getPublishedNewsArticles({ category = 'all', search = '', limit = 50, offset = 0 } = {}) {
      if (this.client) {
        try {
          let query = this.client
            .from('news_articles')
            .select('id, heading, subheading, category, article_date, author_name, image_url, image_caption, content, status, approved_by, approved_at, created_at, updated_at')
            .eq('status', 'published')
            .order('article_date', { ascending: false });

          if (category && category !== 'all') {
            query = query.eq('category', category);
          }
          if (search && search.trim()) {
            query = query.or(`heading.ilike.%${search.trim()}%,subheading.ilike.%${search.trim()}%,content.ilike.%${search.trim()}%`);
          }
          query = query.range(offset, offset + limit - 1);

          const { data, error } = await query;
          if (!error && data) {
            return data
              .filter(r => !(r.heading || '').startsWith('__owcc_'))
              .map(r => this._normalizeReportRecord(r));
          }
        } catch (err) {
          console.warn('Supabase getPublishedNewsArticles fallback to local storage:', err);
        }
      }

      // Fallback local store
      let list = this._getLocalNewsArticles().filter(r => r.status === 'published');
      if (category && category !== 'all') {
        list = list.filter(r => r.category === category);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(r =>
          (r.heading && r.heading.toLowerCase().includes(q)) ||
          (r.subheading && r.subheading.toLowerCase().includes(q)) ||
          (r.content && r.content.toLowerCase().includes(q)) ||
          (r.author_name && r.author_name.toLowerCase().includes(q))
        );
      }
      list.sort((a, b) => new Date(b.article_date || b.created_at) - new Date(a.article_date || a.created_at));
      return list.slice(offset, offset + limit);
    }

    async _syncLocalPendingNewsArticles() {
      if (!this.client) return;
      try {
        const local = this._getLocalNewsArticles();
        const pendingLocal = local.filter(r => r.status === 'pending' && (typeof r.id === 'string' && r.id.startsWith('news-')));
        if (pendingLocal.length === 0) return;

        for (const article of pendingLocal) {
          const { id, ...dbPayload } = article;
          const { data, error } = await this.client.from('news_articles').insert([dbPayload]).select();
          if (!error && data && data.length > 0) {
            const updatedLocal = this._getLocalNewsArticles().filter(r => r.id !== id);
            this._saveLocalNewsArticles(updatedLocal);
          }
        }
      } catch (err) {
        // Silently ignore if table doesn't exist yet
      }
    }

    async getPendingNewsArticles() {
      let combined = [];
      let publishedHeadings = new Set();
      if (this.client) {
        try {
          await this._syncLocalPendingNewsArticles();
          const { data, error } = await this.client
            .from('news_articles')
            .select('*')
            .order('created_at', { ascending: false });
          if (!error && data) {
            data.forEach(item => {
              if ((item.heading || '').startsWith('__owcc_')) return;
              if (item.status === 'published') {
                publishedHeadings.add(item.heading);
              } else if (item.status === 'pending') {
                combined.push(this._normalizeReportRecord(item));
              }
            });
          }
        } catch (err) {
          console.warn('Supabase getPendingNewsArticles fallback:', err);
        }
      }

      // Check local articles and reconcile any that are already published
      const localArticles = this._getLocalNewsArticles();
      let localModified = false;
      const localPending = [];
      for (const a of localArticles) {
        if (a.status === 'pending') {
          if (publishedHeadings.has(a.heading)) {
            a.status = 'published';
            localModified = true;
          } else {
            localPending.push(a);
          }
        }
      }
      if (localModified) {
        this._saveLocalNewsArticles(localArticles);
      }

      for (const lp of localPending) {
        if (!combined.some(c => c.id === lp.id || (c.heading === lp.heading && c.article_date === lp.article_date))) {
          combined.push(lp);
        }
      }
      return combined.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }

    async approveNewsArticle(articleId) {
      let updatedArticle = null;
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(articleId || ''));
      if (this.client && isUuid) {
        const { data, error } = await this.client
          .from('news_articles')
          .update({
            status: 'published',
            approved_at: new Date().toISOString(),
            approved_by: this.getUserId() || null,
            updated_at: new Date().toISOString()
          })
          .eq('id', articleId)
          .select();
        if (error) {
          throw new Error(error.message || 'Failed to approve news article in database.');
        }
        if (data && data.length > 0) {
          updatedArticle = data[0];
        }
      }

      // Always update local cache so it never reappears in pending
      const list = this._getLocalNewsArticles();
      const found = list.find(r => r.id === articleId || (updatedArticle && r.heading === updatedArticle.heading));
      if (found) {
        found.status = 'published';
        found.approved_at = new Date().toISOString();
        this._saveLocalNewsArticles(list);
        return updatedArticle || found;
      }
      if (updatedArticle) return updatedArticle;
      throw new Error('Article not found with ID: ' + articleId);
    }

    async rejectNewsArticle(articleId) {
      let rejectedArticle = null;
      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('news_articles')
            .update({
              status: 'rejected',
              updated_at: new Date().toISOString()
            })
            .eq('id', articleId)
            .select();
          if (!error && data && data.length > 0) {
            rejectedArticle = data[0];
          }
        } catch (err) {
          console.warn('Supabase rejectNewsArticle fallback:', err);
        }
      }

      // Always update local cache
      const list = this._getLocalNewsArticles();
      const found = list.find(r => r.id === articleId || (rejectedArticle && r.heading === rejectedArticle.heading));
      if (found) {
        found.status = 'rejected';
        this._saveLocalNewsArticles(list);
        return rejectedArticle || found;
      }
      if (rejectedArticle) return rejectedArticle;
      throw new Error('Article not found with ID: ' + articleId);
    }

    async deleteNewsArticle(articleId) {
      if (this.client) {
        try {
          await this.client
            .from('news_articles')
            .delete()
            .eq('id', articleId);
        } catch (err) {
          console.warn('Supabase deleteNewsArticle fallback:', err);
        }
      }

      // Always remove from local cache permanently
      let list = this._getLocalNewsArticles();
      list = list.filter(r => r.id !== articleId);
      this._saveLocalNewsArticles(list);
      return true;
    }

    async updateNewsArticle(articleId, updates) {
      if (!this.isAdmin()) {
        throw new Error('Only Club Admins can edit news articles.');
      }
      const payload = {
        heading: String(updates.heading || '').trim(),
        subheading: String(updates.subheading || '').trim(),
        category: updates.category || 'general',
        article_date: updates.article_date || new Date().toISOString().split('T')[0],
        content: String(updates.content || '').trim(),
        image_url: String(updates.image_url || '').trim(),
        image_caption: String(updates.image_caption || '').trim(),
        updated_at: new Date().toISOString()
      };

      let updatedRow = null;
      if (this.client) {
        try {
          const { data, error } = await this.client
            .from('news_articles')
            .update(payload)
            .eq('id', articleId)
            .select();
          if (error) throw error;
          if (data && data.length > 0) updatedRow = data[0];
        } catch (err) {
          console.warn('Supabase updateNewsArticle error:', err);
          throw err;
        }
      }

      const local = this._getLocalNewsArticles();
      const idx = local.findIndex(a => a.id === articleId);
      if (idx !== -1) {
        local[idx] = { ...local[idx], ...payload };
        this._saveLocalNewsArticles(local);
        if (!updatedRow) updatedRow = local[idx];
      }
      return updatedRow || { id: articleId, ...payload };
    }

    async clearAllPendingNewsArticles() {
      if (this.client) {
        try {
          await this.client
            .from('news_articles')
            .delete()
            .eq('status', 'pending');
        } catch (err) {
          console.warn('Supabase clearAllPendingNewsArticles fallback:', err);
        }
      }
      let list = this._getLocalNewsArticles();
      list = list.filter(r => r.status !== 'pending');
      this._saveLocalNewsArticles(list);
      return true;
    }
  }

  // Export singleton to global window (both OWFC_AUTH and OWCC_AUTH aliases)
  const authService = new OWCCSupabaseService();
  root.OWFC_AUTH = authService;
  root.OWCC_AUTH = authService;
  root.OWCC_MOCK_USERS = MOCK_USERS;

})(window);
