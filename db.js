'use strict';

const dns = require('dns');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'tournament.json');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');

function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('Warning: could not read .env file:', err.message);
  }
}

loadDotEnv();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDataDir();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

class Database {
  constructor() {
    this.uri = (process.env.MONGODB_URI || '').trim();
    this.dbName = (process.env.MONGODB_DB || 'bpl_tournament').trim();
    this.mode = 'file'; // 'mongodb' | 'file'
    this.client = null;
    this.db = null;
    this.storeCol = null;
    this.sessionsCol = null;
    this.memSessions = new Map();
    // In-memory read caches to avoid hitting MongoDB Atlas on every viewer request
    this.stateCache = undefined; // undefined = not loaded yet; null = empty DB
    this.metaCache = null;
    this.authCache = undefined;
  }

  async init() {
    if (!this.uri) {
      ensureDataDir();
      this.mode = 'file';
      console.log('Storage: Local JSON files (set MONGODB_URI in .env to use MongoDB Atlas)');
      return this.mode;
    }

    let MongoClient;
    try {
      ({ MongoClient } = require('mongodb'));
    } catch (_) {
      throw new Error(
        'MONGODB_URI is set, but the "mongodb" package is not installed. Run "npm install" first.'
      );
    }

    // Work around Node.js on Windows falling back to 127.0.0.1 (e.g. with Cloudflare WARP),
    // which causes mongodb+srv:// SRV lookups to fail with querySrv ECONNREFUSED.
    if (this.uri.startsWith('mongodb+srv://')) {
      const envDns = (process.env.DNS_SERVERS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const currentDns = dns.getServers();
      if (envDns.length > 0) {
        dns.setServers(envDns);
      } else if (
        currentDns.length === 0 ||
        currentDns.every((addr) => addr === '127.0.0.1' || addr === '::1')
      ) {
        dns.setServers(['1.1.1.1', '8.8.8.8']);
      }
    }

    this.client = new MongoClient(this.uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000
    });
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    this.storeCol = this.db.collection('app_store');
    this.sessionsCol = this.db.collection('admin_sessions');

    // Auto-expire sessions in MongoDB
    await this.sessionsCol
      .createIndex({ expiresAtDate: 1 }, { expireAfterSeconds: 0 })
      .catch(() => {});

    this.mode = 'mongodb';
    console.log(`Storage: Connected to MongoDB Atlas (database: ${this.dbName})`);
    return this.mode;
  }

  isMongo() {
    return this.mode === 'mongodb';
  }

  // ---- Auth ----
  async getAuth() {
    if (this.authCache !== undefined) {
      return this.authCache;
    }

    if (this.isMongo()) {
      const doc = await this.storeCol.findOne({ _id: 'auth' });
      if (doc && doc.salt && doc.pinHash) {
        this.authCache = {
          salt: doc.salt,
          pinHash: doc.pinHash,
          isDefaultPin: Boolean(doc.isDefaultPin),
          authVersion: Number(doc.authVersion) || 0,
          updatedAt: doc.updatedAt
        };
        return this.authCache;
      }
      this.authCache = null;
      return null;
    }

    ensureDataDir();
    if (!fs.existsSync(AUTH_FILE)) {
      this.authCache = null;
      return null;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
      this.authCache = parsed && parsed.salt && parsed.pinHash ? parsed : null;
      return this.authCache;
    } catch (_) {
      this.authCache = null;
      return null;
    }
  }

  async saveAuth(auth) {
    if (this.isMongo()) {
      await this.storeCol.replaceOne(
        { _id: 'auth' },
        { _id: 'auth', ...auth },
        { upsert: true }
      );
      this.authCache = { ...auth };
      return auth;
    }
    writeJsonAtomic(AUTH_FILE, auth);
    this.authCache = { ...auth };
    return auth;
  }

  // ---- Tournament State ----
  async getState({ forceRefresh = false } = {}) {
    if (!forceRefresh && this.stateCache !== undefined) {
      return this.stateCache;
    }

    let state = null;
    if (this.isMongo()) {
      const doc = await this.storeCol.findOne({ _id: 'tournament' });
      state = doc && doc.data ? doc.data : null;
    } else {
      ensureDataDir();
      if (fs.existsSync(STATE_FILE)) {
        try {
          state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        } catch (err) {
          console.error('Failed to parse tournament.json:', err.message);
          state = null;
        }
      }
    }

    this.stateCache = state;
    this.metaCache = state
      ? {
          hasState: true,
          version: Number(state.version) || 0,
          updatedAt: state.updatedAt || null
        }
      : { hasState: false, version: 0, updatedAt: null };
    return state;
  }

  async getStateMeta() {
    if (this.metaCache) {
      return this.metaCache;
    }
    await this.getState();
    return this.metaCache || { hasState: false, version: 0, updatedAt: null };
  }

  async saveState(nextState, { expectedVersion = null, onlyIfEmpty = false } = {}) {
    const current = await this.getState();
    const currentVersion = Number(current?.version) || 0;

    if (onlyIfEmpty && current) {
      const err = new Error('Tournament state is already initialized');
      err.status = 409;
      err.code = 'ALREADY_INITIALIZED';
      err.latestState = current;
      throw err;
    }

    if (expectedVersion !== null && expectedVersion !== undefined && Number(expectedVersion) !== currentVersion) {
      const err = new Error('State was updated by another admin. Refreshed with the latest score.');
      err.status = 409;
      err.code = 'VERSION_CONFLICT';
      err.latestState = current;
      throw err;
    }

    const version = Math.max(Date.now(), currentVersion + 1);
    const updatedAt = new Date().toISOString();
    const wrapped = {
      ...nextState,
      version,
      updatedAt
    };

    if (this.isMongo()) {
      const filter = { _id: 'tournament' };
      if (expectedVersion !== null && expectedVersion !== undefined && current) {
        filter.version = Number(expectedVersion);
        const res = await this.storeCol.replaceOne(
          filter,
          { _id: 'tournament', data: wrapped, version, updatedAt }
        );
        if (res.matchedCount === 0) {
          const latest = await this.getState({ forceRefresh: true });
          const err = new Error('State was updated by another admin. Refreshed with the latest score.');
          err.status = 409;
          err.code = 'VERSION_CONFLICT';
          err.latestState = latest;
          throw err;
        }
      } else {
        await this.storeCol.replaceOne(
          filter,
          { _id: 'tournament', data: wrapped, version, updatedAt },
          { upsert: true }
        );
      }
    } else {
      writeJsonAtomic(STATE_FILE, wrapped);
    }

    this.stateCache = wrapped;
    this.metaCache = { hasState: true, version, updatedAt };
    return wrapped;
  }

  // ---- Sessions ----
  async createSession(token, expiresAt, authVersion = 0) {
    if (this.isMongo()) {
      await this.sessionsCol.insertOne({
        _id: token,
        expiresAt,
        expiresAtDate: new Date(expiresAt),
        authVersion: Number(authVersion) || 0
      });
      return;
    }
    this.memSessions.set(token, { expiresAt, authVersion: Number(authVersion) || 0 });
  }

  async getSession(token) {
    if (!token) return null;
    if (this.isMongo()) {
      return this.sessionsCol.findOne({ _id: token });
    }
    return this.memSessions.get(token) || null;
  }

  async touchSession(token, expiresAt) {
    if (this.isMongo()) {
      await this.sessionsCol.updateOne(
        { _id: token },
        { $set: { expiresAt, expiresAtDate: new Date(expiresAt) } }
      );
      return;
    }
    const existing = this.memSessions.get(token);
    if (existing) {
      this.memSessions.set(token, { ...existing, expiresAt });
    }
  }

  async deleteSession(token) {
    if (!token) return;
    if (this.isMongo()) {
      await this.sessionsCol.deleteOne({ _id: token });
      return;
    }
    this.memSessions.delete(token);
  }

  async deleteAllSessions() {
    if (this.isMongo()) {
      await this.sessionsCol.deleteMany({});
      return;
    }
    this.memSessions.clear();
  }

  cleanupMemorySessions() {
    const now = Date.now();
    for (const [token, s] of this.memSessions.entries()) {
      if (now > s.expiresAt) this.memSessions.delete(token);
    }
  }

  async close() {
    if (this.client) {
      await this.client.close().catch(() => {});
      this.client = null;
    }
  }
}

module.exports = { Database };
