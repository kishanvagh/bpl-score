'use strict';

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
    if (this.isMongo()) {
      const doc = await this.storeCol.findOne({ _id: 'auth' });
      if (doc && doc.salt && doc.pinHash) {
        return {
          salt: doc.salt,
          pinHash: doc.pinHash,
          isDefaultPin: Boolean(doc.isDefaultPin),
          updatedAt: doc.updatedAt
        };
      }
      return null;
    }

    ensureDataDir();
    if (!fs.existsSync(AUTH_FILE)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
      return parsed && parsed.salt && parsed.pinHash ? parsed : null;
    } catch (_) {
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
      return auth;
    }
    writeJsonAtomic(AUTH_FILE, auth);
    return auth;
  }

  // ---- Tournament State ----
  async getState() {
    if (this.isMongo()) {
      const doc = await this.storeCol.findOne({ _id: 'tournament' });
      return doc && doc.data ? doc.data : null;
    }

    ensureDataDir();
    if (!fs.existsSync(STATE_FILE)) return null;
    try {
      return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    } catch (err) {
      console.error('Failed to parse tournament.json:', err.message);
      return null;
    }
  }

  async getStateMeta() {
    if (this.isMongo()) {
      const doc = await this.storeCol.findOne(
        { _id: 'tournament' },
        { projection: { version: 1, updatedAt: 1 } }
      );
      if (!doc) return { hasState: false, version: 0, updatedAt: null };
      return {
        hasState: true,
        version: doc.version || 0,
        updatedAt: doc.updatedAt || null
      };
    }

    const state = await this.getState();
    if (!state) return { hasState: false, version: 0, updatedAt: null };
    return {
      hasState: true,
      version: state.version || 0,
      updatedAt: state.updatedAt || null
    };
  }

  async saveState(nextState) {
    const version = Date.now();
    const updatedAt = new Date().toISOString();
    const wrapped = {
      ...nextState,
      version,
      updatedAt
    };

    if (this.isMongo()) {
      await this.storeCol.replaceOne(
        { _id: 'tournament' },
        { _id: 'tournament', data: wrapped, version, updatedAt },
        { upsert: true }
      );
      return wrapped;
    }

    writeJsonAtomic(STATE_FILE, wrapped);
    return wrapped;
  }

  // ---- Sessions ----
  async createSession(token, expiresAt) {
    if (this.isMongo()) {
      await this.sessionsCol.insertOne({
        _id: token,
        expiresAt,
        expiresAtDate: new Date(expiresAt)
      });
      return;
    }
    this.memSessions.set(token, { expiresAt });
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
    this.memSessions.set(token, { expiresAt });
  }

  async deleteSession(token) {
    if (!token) return;
    if (this.isMongo()) {
      await this.sessionsCol.deleteOne({ _id: token });
      return;
    }
    this.memSessions.delete(token);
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
