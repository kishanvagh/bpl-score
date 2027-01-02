// BPL Turf Cricket Tournament - Real-Time API + SSE Store (with localStorage fallback)
import { createSeedState } from './seed.js';

const LOCAL_STATE_KEY = 'bpl_turf_tournament_state_v1';
const TOKEN_KEY = 'bpl_turf_admin_token_v2';
const AUTH_VER_KEY = 'bpl_turf_admin_auth_ver_v2';
const SESSION_EPOCH_KEY = 'bpl_session_epoch_v2';
const LEGACY_STORAGE_KEYS = [
  'bpl_turf_admin_token_v1',
  'bpl_turf_admin_auth_ver_v1',
  'bpl_turf_admin_pin_v1'
];

function purgeLegacyAuthKeys() {
  try {
    for (const k of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(k);
    }
    sessionStorage.removeItem('bpl_local_admin');
  } catch (_) {}
}

function runSessionEpochReset() {
  purgeLegacyAuthKeys();
  try {
    if (localStorage.getItem(SESSION_EPOCH_KEY) !== '1') {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(AUTH_VER_KEY);
      localStorage.removeItem(LOCAL_STATE_KEY);
      localStorage.setItem(SESSION_EPOCH_KEY, '1');
    }
  } catch (_) {}
}

// Run immediately so every browser clears old sessions/fallback PIN state on first load
runSessionEpochReset();

function readStorage(key) {
  try {
    return localStorage.getItem(key) || '';
  } catch (_) {
    return '';
  }
}

function apiUrl(path) {
  const base = (window.BPL_CONFIG?.API_BASE || '').trim().replace(/\/+$/, '');
  return `${base}${path}`;
}

export const store = {
  state: null,
  mode: 'connecting', // 'server' | 'local'
  storage: 'unknown', // 'mongodb' | 'file' | 'browser'
  connected: false,
  isAdmin: false,
  isDefaultPin: false,
  token: readStorage(TOKEN_KEY),
  authVersion: Number(readStorage(AUTH_VER_KEY)) || 0,
  listeners: new Set(),
  authLockedListeners: new Set(),
  eventSource: null,
  pollTimer: null,
  pollDelayMs: 5000,
  syncBound: false,
  syncingNow: false,

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  },

  onAuthLocked(fn) {
    this.authLockedListeners.add(fn);
    return () => this.authLockedListeners.delete(fn);
  },

  forceLockAdmin(reason = '', { notify = true } = {}) {
    const wasAdmin = this.isAdmin || Boolean(this.token);
    this.isAdmin = false;
    this.token = '';
    this.authVersion = 0;
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(AUTH_VER_KEY);
    } catch (_) {}
    purgeLegacyAuthKeys();
    if (wasAdmin && notify && reason) {
      for (const fn of this.authLockedListeners) {
        try {
          fn(reason);
        } catch (_) {}
      }
    }
    this.emit();
  },

  checkServerAuthVersion(serverAuthVersion, reason = 'Admin PIN was changed. Please log in with the new PIN.') {
    const serverVer = Number(serverAuthVersion) || 0;
    if (!serverVer) return;
    if (this.isAdmin || this.token) {
      if (this.authVersion > 0 && serverVer !== this.authVersion) {
        this.forceLockAdmin(reason, { notify: true });
        return;
      }
      if (!this.authVersion) {
        this.authVersion = serverVer;
        localStorage.setItem(AUTH_VER_KEY, String(serverVer));
      }
    }
  },

  emit() {
    for (const fn of this.listeners) {
      try {
        fn(this.state);
      } catch (err) {
        console.error('Store subscriber error:', err);
      }
    }
  },

  persistLocalSnapshot() {
    try {
      localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.state));
    } catch (_) {
      // Ignore quota errors on mobile browsers with limited storage
    }
  },

  applyIncomingState(incoming, { allowEqual = false } = {}) {
    if (!incoming || typeof incoming !== 'object') return false;
    const incomingVer = Number(incoming.version) || 0;
    const currentVer = Number(this.state?.version) || 0;
    if (currentVer > 0 && incomingVer > 0) {
      if (incomingVer < currentVer) return false;
      if (!allowEqual && incomingVer === currentVer) return false;
    }
    this.state = incoming;
    this.persistLocalSnapshot();
    this.emit();
    return true;
  },

  async init() {
    try {
      const res = await fetch(apiUrl('/api/health'), { cache: 'no-store' });
      if (!res.ok) throw new Error('Server health check failed');
      const health = await res.json();
      this.mode = 'server';
      this.storage = health.storage || 'file';
      this.isDefaultPin = Boolean(health.isDefaultPin);
      if (health.authVersion && this.token) {
        this.checkServerAuthVersion(health.authVersion, '');
      }

      // Load or seed state
      const stateRes = await fetch(apiUrl('/api/state'), { cache: 'no-cache' });
      if (!stateRes.ok) throw new Error('Failed to load tournament state');
      const data = await stateRes.json();
      if (data && data.state) {
        this.state = data.state;
      } else {
        const seed = createSeedState();
        const initRes = await fetch(apiUrl('/api/state/init'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: seed })
        });
        const initData = await initRes.json().catch(() => ({}));
        this.state = initData.state || seed;
      }

      this.persistLocalSnapshot();

      // Verify existing admin token
      if (this.token) {
        const vRes = await fetch(apiUrl('/api/auth/verify'), {
          headers: { 'x-admin-token': this.token },
          cache: 'no-store'
        });
        if (vRes.ok) {
          const vData = await vRes.json();
          this.isAdmin = true;
          this.isDefaultPin = Boolean(vData.isDefaultPin);
          if (vData.authVersion) {
            this.authVersion = Number(vData.authVersion) || 0;
            localStorage.setItem(AUTH_VER_KEY, String(this.authVersion));
          }
        } else {
          this.forceLockAdmin('', { notify: false });
        }
      }

      this.bindLifecycleEvents();
      this.connectSSE();
      this.scheduleFallbackPoll(true);
    } catch (_) {
      // Fallback to localStorage mode
      this.mode = 'local';
      this.storage = 'browser';
      this.connected = false;
      try {
        const raw = localStorage.getItem(LOCAL_STATE_KEY);
        if (raw) {
          this.state = JSON.parse(raw);
        } else {
          this.state = createSeedState();
          this.persistLocalSnapshot();
        }
      } catch (e) {
        this.state = createSeedState();
      }
      this.isDefaultPin = false;
      this.isAdmin = false;
      this.token = '';
      this.authVersion = 0;
      purgeLegacyAuthKeys();
    }
    this.emit();
    return this.state;
  },

  bindLifecycleEvents() {
    if (this.syncBound) return;
    this.syncBound = true;

    // Mobile browsers suspend SSE in the background — sync immediately on return
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.mode === 'server') {
        this.syncIfStale();
        if (!this.eventSource || this.eventSource.readyState === EventSource.CLOSED) {
          this.connectSSE();
        }
      }
    });

    window.addEventListener('online', () => {
      if (this.mode === 'server') {
        this.pollDelayMs = 5000;
        this.syncIfStale();
        this.connectSSE();
      }
    });

    window.addEventListener('offline', () => {
      this.connected = false;
      this.emit();
    });
  },

  async syncIfStale() {
    if (this.mode !== 'server' || this.syncingNow) return false;
    this.syncingNow = true;
    try {
      const metaRes = await fetch(apiUrl('/api/state/version'), { cache: 'no-store' });
      if (!metaRes.ok) return false;
      const meta = await metaRes.json();
      if (meta.authVersion) {
        this.checkServerAuthVersion(meta.authVersion);
      }
      const curVersion = Number(this.state?.version) || 0;
      const serverVersion = Number(meta.version) || 0;
      if (meta.hasState && serverVersion > curVersion) {
        const stRes = await fetch(apiUrl('/api/state'), { cache: 'no-cache' });
        if (!stRes.ok) return false;
        const data = await stRes.json();
        if (data && data.state) {
          this.applyIncomingState(data.state);
        }
      }
      this.pollDelayMs = 5000;
      return true;
    } catch (_) {
      this.pollDelayMs = Math.min(30000, Math.round(this.pollDelayMs * 1.5));
      return false;
    } finally {
      this.syncingNow = false;
    }
  },

  connectSSE() {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    try {
      const es = new EventSource(apiUrl('/api/events'));
      this.eventSource = es;

      es.addEventListener('connected', (ev) => {
        const wasOffline = !this.connected;
        this.connected = true;
        this.pollDelayMs = 5000;
        try {
          const payload = JSON.parse(ev.data || '{}');
          if (payload.authVersion) {
            this.checkServerAuthVersion(payload.authVersion);
          }
          const serverVer = Number(payload.version) || 0;
          const localVer = Number(this.state?.version) || 0;
          if (serverVer > localVer) {
            this.syncIfStale();
          }
        } catch (_) {}
        if (wasOffline) this.emit();
      });

      es.addEventListener('auth_changed', () => {
        // Immediately lock Admin Panel on this device when the PIN is changed anywhere
        this.forceLockAdmin('Admin PIN was changed. Please log in with the new PIN.', { notify: true });
      });

      es.addEventListener('state', (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload && payload.state) {
            this.applyIncomingState(payload.state);
          }
        } catch (err) {
          console.error('Bad SSE state event:', err);
        }
      });

      es.onerror = () => {
        if (this.connected) {
          this.connected = false;
          this.emit();
        }
      };
    } catch (_) {
      this.connected = false;
    }
  },

  scheduleFallbackPoll(reset = false) {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (reset) this.pollDelayMs = 5000;
    // Add jitter so 100 disconnected viewers don't poll in lockstep
    const jitter = Math.floor(Math.random() * 3500);
    this.pollTimer = setTimeout(async () => {
      if (this.mode === 'server' && !this.connected && !document.hidden) {
        await this.syncIfStale();
      }
      this.scheduleFallbackPoll(false);
    }, this.pollDelayMs + jitter);
  },

  async saveState(nextState) {
    const expectedVersion =
      this.state?.version !== undefined && this.state?.version !== null
        ? Number(this.state.version)
        : null;

    this.state = {
      ...nextState,
      updatedAt: new Date().toISOString()
    };
    this.persistLocalSnapshot();
    this.emit();

    if (this.mode === 'server') {
      const res = await fetch(apiUrl('/api/state'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': this.token
        },
        body: JSON.stringify({
          state: this.state,
          expectedVersion
        })
      });
      if (res.status === 401) {
        this.forceLockAdmin('', { notify: false });
        throw new Error('Session expired. Please log in to Admin Panel again.');
      }
      if (res.status === 409) {
        const conflictData = await res.json().catch(() => ({}));
        if (conflictData.state) {
          this.applyIncomingState(conflictData.state, { allowEqual: true });
        }
        const err = new Error(conflictData.error || 'Score was updated elsewhere. Refreshed to latest.');
        err.isConflict = true;
        throw err;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save state to server');
      }
      const data = await res.json();
      if (data.state) {
        this.applyIncomingState(data.state, { allowEqual: true });
      }
    }
    return this.state;
  },

  async login(pin) {
    const clean = String(pin || '').trim();
    if (this.mode === 'server') {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: clean })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Incorrect PIN');
      }
      this.token = data.token;
      this.isAdmin = true;
      this.isDefaultPin = Boolean(data.isDefaultPin);
      this.authVersion = Number(data.authVersion) || 0;
      localStorage.setItem(TOKEN_KEY, this.token);
      if (this.authVersion) {
        localStorage.setItem(AUTH_VER_KEY, String(this.authVersion));
      } else {
        localStorage.removeItem(AUTH_VER_KEY);
      }
      this.emit();
      return true;
    }

    throw new Error('Cannot connect to server. Please check your internet connection and reload the page.');
  },

  async logout() {
    if (this.mode === 'server' && this.token) {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { 'x-admin-token': this.token }
      }).catch(() => {});
    }
    this.forceLockAdmin('', { notify: false });
  },

  async changePin(currentPin, newPin) {
    if (this.mode === 'server') {
      const res = await fetch(apiUrl('/api/auth/change-pin'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': this.token
        },
        body: JSON.stringify({ currentPin, newPin })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not update PIN');
      }
      this.isDefaultPin = false;
      // Lock admin immediately on THIS device too (server already revoked all sessions & notified other devices)
      this.forceLockAdmin('', { notify: false });
      return true;
    }
    throw new Error('Cannot connect to server. Please check your internet connection and reload the page.');
  },

  async resetDemoData() {
    const seed = createSeedState();
    return this.saveState(seed);
  }
};
