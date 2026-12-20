// BPL Turf Cricket Tournament - Real-Time API + SSE Store (with localStorage fallback)
import { createSeedState } from './seed.js';

const LOCAL_STATE_KEY = 'bpl_turf_tournament_state_v1';
const LOCAL_PIN_KEY = 'bpl_turf_admin_pin_v1';
const TOKEN_KEY = 'bpl_turf_admin_token_v1';
const DEFAULT_PIN = 'bpl2026';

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
  isDefaultPin: true,
  token: localStorage.getItem(TOKEN_KEY) || '',
  listeners: new Set(),
  eventSource: null,
  pollTimer: null,

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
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

  async init() {
    try {
      const res = await fetch(apiUrl('/api/health'), { cache: 'no-store' });
      if (!res.ok) throw new Error('Server health check failed');
      const health = await res.json();
      this.mode = 'server';
      this.storage = health.storage || 'file';
      this.isDefaultPin = Boolean(health.isDefaultPin);

      // Load or seed state
      const stateRes = await fetch(apiUrl('/api/state'), { cache: 'no-store' });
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
        const initData = await initRes.json();
        this.state = initData.state || seed;
      }

      // Mirror snapshot locally for quick offline glance
      try {
        localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.state));
      } catch (_) {}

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
        } else {
          this.token = '';
          this.isAdmin = false;
          localStorage.removeItem(TOKEN_KEY);
        }
      }

      this.connectSSE();
      this.startFallbackPolling();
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
          localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.state));
        }
      } catch (e) {
        this.state = createSeedState();
      }
      this.isDefaultPin = !localStorage.getItem(LOCAL_PIN_KEY);
      if (sessionStorage.getItem('bpl_local_admin') === '1') {
        this.isAdmin = true;
      }
    }
    this.emit();
    return this.state;
  },

  connectSSE() {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    try {
      const es = new EventSource(apiUrl('/api/events'));
      this.eventSource = es;

      es.addEventListener('connected', () => {
        this.connected = true;
        this.emit();
      });

      es.addEventListener('state', (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload && payload.state) {
            this.state = payload.state;
            try {
              localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.state));
            } catch (_) {}
            this.emit();
          }
        } catch (err) {
          console.error('Bad SSE state event:', err);
        }
      });

      es.onerror = () => {
        this.connected = false;
        this.emit();
      };
    } catch (_) {
      this.connected = false;
    }
  },

  startFallbackPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(async () => {
      if (this.mode !== 'server' || this.connected || document.hidden) return;
      try {
        const metaRes = await fetch(apiUrl('/api/state/version'), { cache: 'no-store' });
        if (!metaRes.ok) return;
        const meta = await metaRes.json();
        const curVersion = this.state?.version || 0;
        if (meta.hasState && meta.version && meta.version !== curVersion) {
          const stRes = await fetch(apiUrl('/api/state'), { cache: 'no-store' });
          if (!stRes.ok) return;
          const data = await stRes.json();
          if (data && data.state) {
            this.state = data.state;
            try {
              localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.state));
            } catch (_) {}
            this.emit();
          }
        }
      } catch (_) {}
    }, 5000);
  },

  async saveState(nextState) {
    this.state = {
      ...nextState,
      updatedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.state));
    } catch (_) {}
    this.emit();

    if (this.mode === 'server') {
      const res = await fetch(apiUrl('/api/state'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': this.token
        },
        body: JSON.stringify({ state: this.state })
      });
      if (res.status === 401) {
        this.isAdmin = false;
        this.token = '';
        localStorage.removeItem(TOKEN_KEY);
        this.emit();
        throw new Error('Session expired. Please log in to Admin Panel again.');
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save state to server');
      }
      const data = await res.json();
      if (data.state) {
        this.state = data.state;
        this.emit();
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
      localStorage.setItem(TOKEN_KEY, this.token);
      this.emit();
      return true;
    }

    const stored = localStorage.getItem(LOCAL_PIN_KEY) || DEFAULT_PIN;
    if (clean !== stored) {
      throw new Error('Incorrect Admin PIN');
    }
    this.isAdmin = true;
    sessionStorage.setItem('bpl_local_admin', '1');
    this.emit();
    return true;
  },

  async logout() {
    if (this.mode === 'server' && this.token) {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { 'x-admin-token': this.token }
      }).catch(() => {});
    }
    this.isAdmin = false;
    this.token = '';
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem('bpl_local_admin');
    this.emit();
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
      this.emit();
      return true;
    }
    const stored = localStorage.getItem(LOCAL_PIN_KEY) || DEFAULT_PIN;
    if (currentPin !== stored) throw new Error('Current PIN is incorrect');
    if (String(newPin).length < 4) throw new Error('New PIN must be at least 4 characters');
    localStorage.setItem(LOCAL_PIN_KEY, String(newPin));
    this.isDefaultPin = false;
    this.emit();
    return true;
  },

  async resetDemoData() {
    const seed = createSeedState();
    return this.saveState(seed);
  }
};
