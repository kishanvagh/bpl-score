'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const zlib = require('zlib');
const { Database } = require('./db');

const db = new Database();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const PUBLIC_PREFIX = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : `${PUBLIC_DIR}${path.sep}`;

const ENV_PIN = (process.env.ADMIN_PIN || '').trim();
const DEFAULT_PIN = ENV_PIN || 'bpl2026';
const CORS_ORIGIN = (process.env.CORS_ORIGIN || '*').trim();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_TOUCH_INTERVAL_MS = 10 * 60 * 1000; // Only write sliding TTL every 10 min
const MAX_BODY_BYTES = 8 * 1024 * 1024; // 8 MB safety limit
const MAX_SSE_CLIENTS = Number(process.env.MAX_SSE_CLIENTS) || 500;
const GZIP_MIN_BYTES = 1024;

// Brute-force protection for Admin PIN login
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 min
const MAX_LOGIN_ATTEMPTS = 8;
const loginAttempts = new Map(); // ip -> { count, resetAt }

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin'
};

const STATIC_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https: http:",
  "connect-src 'self' https: http:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join('; ');

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.webmanifest']);

function getCorsHeaders(req) {
  const reqOrigin = req?.headers?.origin || '';
  let allowOrigin = '*';
  let extraVary = '';
  if (CORS_ORIGIN && CORS_ORIGIN !== '*') {
    const allowed = CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
    allowOrigin = allowed.includes(reqOrigin) ? reqOrigin : allowed[0] || '*';
    extraVary = 'Origin';
  }
  const headers = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-admin-token, If-None-Match',
    'Access-Control-Expose-Headers': 'ETag',
    'Access-Control-Max-Age': '86400'
  };
  if (extraVary) headers.Vary = extraVary;
  return headers;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

// Active SSE clients watching live scorecards
const sseClients = new Set();

// Cached binary media extracted from team logos & player photos (prevents broadcasting ~320 KB on every ball!)
let mediaCache = new Map(); // key -> { contentType, buffer, etag, dataUrl, url }

// Cached serialized + gzipped /api/state response for fast 100+ viewer fan-out
let statePayloadCache = null; // { version, jsonBuf, gzipBuf, etag, publicState }

function sanitizeMediaKeyPart(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'item';
}

function parseDataImageUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  return {
    contentType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    buffer: Buffer.from(match[2], 'base64')
  };
}

function extractMediaKeyFromUrl(url) {
  if (typeof url !== 'string') return null;
  const m = url.match(/\/api\/media\/([a-zA-Z0-9_-]+)(?:\?|$)/);
  return m ? m[1] : null;
}

function buildPublicStateAndMedia(rawState) {
  if (!rawState || typeof rawState !== 'object') {
    mediaCache = new Map();
    return rawState;
  }

  const nextMedia = new Map();

  const registerImage = (key, value) => {
    if (typeof value !== 'string' || !value.startsWith('data:image/')) {
      return value;
    }
    const existing = mediaCache.get(key);
    if (existing && existing.dataUrl === value) {
      nextMedia.set(key, existing);
      return existing.url;
    }
    const parsed = parseDataImageUrl(value);
    if (!parsed) return value;
    const hash = crypto.createHash('sha1').update(parsed.buffer).digest('hex').slice(0, 10);
    const url = `/api/media/${key}?v=${hash}`;
    nextMedia.set(key, {
      contentType: parsed.contentType,
      buffer: parsed.buffer,
      etag: `"m-${key}-${hash}"`,
      dataUrl: value,
      url
    });
    return url;
  };

  const teams = Array.isArray(rawState.teams)
    ? rawState.teams.map((t, ti) => {
        const teamKey = `team-${sanitizeMediaKeyPart(t.id || ti)}`;
        const logo = registerImage(teamKey, t.logo);
        const players = Array.isArray(t.players)
          ? t.players.map((p, pi) => {
              const playerKey = `player-${sanitizeMediaKeyPart(p.id || `${ti}-${pi}`)}`;
              const photo = registerImage(playerKey, p.photo);
              return photo === p.photo ? p : { ...p, photo };
            })
          : t.players;
        if (logo === t.logo && players === t.players) return t;
        return { ...t, logo, players };
      })
    : rawState.teams;

  mediaCache = nextMedia;
  return teams === rawState.teams ? rawState : { ...rawState, teams };
}

function restoreMediaDataUrls(incomingState) {
  if (!incomingState || !Array.isArray(incomingState.teams)) return incomingState;

  const restoreValue = (val) => {
    const key = extractMediaKeyFromUrl(val);
    if (!key) return val;
    const entry = mediaCache.get(key);
    return entry ? entry.dataUrl : val;
  };

  return {
    ...incomingState,
    teams: incomingState.teams.map((t) => ({
      ...t,
      logo: restoreValue(t.logo),
      players: Array.isArray(t.players)
        ? t.players.map((p) => ({
            ...p,
            photo: restoreValue(p.photo)
          }))
        : t.players
    }))
  };
}

function updateStatePayloadCache(rawState, storageMode) {
  const version = Number(rawState?.version) || 0;
  const publicState = buildPublicStateAndMedia(rawState);
  const body = JSON.stringify({ state: publicState, storage: storageMode });
  const jsonBuf = Buffer.from(body, 'utf8');
  const gzipBuf = jsonBuf.length >= GZIP_MIN_BYTES ? zlib.gzipSync(jsonBuf, { level: 6 }) : null;
  const hash = crypto.createHash('sha1').update(jsonBuf).digest('hex').slice(0, 16);
  const etag = `"st-${version}-${hash}"`;
  statePayloadCache = { version, jsonBuf, gzipBuf, etag, publicState };
  return statePayloadCache;
}

function getClientIp(req) {
  const fwd = req?.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || 'unknown';
}

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry) return { allowed: true };
  if (now > entry.resetAt) {
    loginAttempts.delete(ip);
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    };
  }
  return { allowed: true };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

function cleanupRateLimits() {
  const now = Date.now();
  for (const [ip, entry] of loginAttempts.entries()) {
    if (now > entry.resetAt) loginAttempts.delete(ip);
  }
}

function acceptsGzip(req) {
  const enc = String(req?.headers?.['accept-encoding'] || '');
  return /\bgzip\b/i.test(enc);
}

function appendVary(existing, token) {
  if (!existing) return token;
  const parts = existing.split(',').map((s) => s.trim().toLowerCase());
  return parts.includes(token.toLowerCase()) ? existing : `${existing}, ${token}`;
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function validateStatePayload(state) {
  if (!isPlainObject(state)) return 'State must be a JSON object';
  if ('teams' in state && !Array.isArray(state.teams)) return 'teams must be an array';
  if ('matches' in state && !Array.isArray(state.matches)) return 'matches must be an array';
  if ('tournament' in state && !isPlainObject(state.tournament)) return 'tournament must be an object';
  if ('settings' in state && !isPlainObject(state.settings)) return 'settings must be an object';
  return null;
}

// ---- Password / PIN Hashing (scrypt with legacy sha256 auto-upgrade) ----
function hashPinLegacySha256(pin, salt) {
  return crypto.createHash('sha256').update(`${salt}:${pin}`).digest('hex');
}

function hashPinScrypt(pin, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(pin, salt, 32, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(`scrypt:${derivedKey.toString('hex')}`);
    });
  });
}

function timingSafeEqualHex(aHex, bHex) {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function ensureAuth() {
  const existing = await db.getAuth();
  if (existing) return existing;

  const salt = crypto.randomBytes(16).toString('hex');
  const auth = {
    salt,
    pinHash: await hashPinScrypt(DEFAULT_PIN, salt),
    isDefaultPin: !ENV_PIN,
    authVersion: Date.now(),
    updatedAt: new Date().toISOString()
  };
  await db.saveAuth(auth);
  return auth;
}

async function verifyPin(pin) {
  if (typeof pin !== 'string' || !pin.length) return false;
  const auth = await ensureAuth();
  const stored = String(auth.pinHash || '');

  if (stored.startsWith('scrypt:')) {
    const computed = await hashPinScrypt(pin, auth.salt);
    return timingSafeEqualHex(computed.slice(7), stored.slice(7));
  }

  // Backward compatibility for existing SHA-256 hashes
  const computedLegacy = hashPinLegacySha256(pin, auth.salt);
  const ok = timingSafeEqualHex(computedLegacy, stored);
  if (ok) {
    // Transparently upgrade stored hash to scrypt
    const upgradedHash = await hashPinScrypt(pin, auth.salt);
    await db
      .saveAuth({
        ...auth,
        pinHash: upgradedHash,
        updatedAt: new Date().toISOString()
      })
      .catch(() => {});
  }
  return ok;
}

async function saveNewPin(newPin) {
  const existing = await ensureAuth();
  const salt = crypto.randomBytes(16).toString('hex');
  const nextAuthVersion = Math.max(Date.now(), (Number(existing?.authVersion) || 0) + 1);
  const auth = {
    salt,
    pinHash: await hashPinScrypt(newPin, salt),
    isDefaultPin: false,
    authVersion: nextAuthVersion,
    updatedAt: new Date().toISOString()
  };
  await db.saveAuth(auth);
  return auth;
}

async function createSession(authVersion = null) {
  const ver = authVersion !== null ? Number(authVersion) || 0 : Number((await ensureAuth())?.authVersion) || 0;
  const token = crypto.randomBytes(24).toString('hex');
  await db.createSession(token, Date.now() + SESSION_TTL_MS, ver);
  return token;
}

async function isValidSession(req) {
  const token = req.headers['x-admin-token'];
  if (!token || typeof token !== 'string' || token.length < 16) return false;
  const [session, auth] = await Promise.all([db.getSession(token), ensureAuth()]);
  if (!session) return false;
  const now = Date.now();
  if (now > session.expiresAt) {
    await db.deleteSession(token);
    return false;
  }
  // Reject any token issued before the latest Admin PIN change
  const currentAuthVersion = Number(auth?.authVersion) || 0;
  const sessionAuthVersion = Number(session.authVersion) || 0;
  if (currentAuthVersion > 0 && sessionAuthVersion !== currentAuthVersion) {
    await db.deleteSession(token);
    return false;
  }
  // Sliding expiration throttled to avoid DB writes on every admin request
  const remaining = session.expiresAt - now;
  if (remaining < SESSION_TTL_MS - SESSION_TOUCH_INTERVAL_MS) {
    db.touchSession(token, now + SESSION_TTL_MS).catch(() => {});
  }
  return true;
}

function sendJson(res, status, payload, req = null, extraHeaders = {}) {
  const rawBuf = Buffer.from(JSON.stringify(payload), 'utf8');
  const cors = getCorsHeaders(req);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
    ...cors,
    ...extraHeaders
  };

  if (req && acceptsGzip(req) && rawBuf.length >= GZIP_MIN_BYTES) {
    const gz = zlib.gzipSync(rawBuf, { level: 5 });
    headers['Content-Encoding'] = 'gzip';
    headers.Vary = appendVary(headers.Vary, 'Accept-Encoding');
    headers['Content-Length'] = gz.length;
    res.writeHead(status, headers);
    res.end(gz);
    return;
  }

  headers['Content-Length'] = rawBuf.length;
  res.writeHead(status, headers);
  res.end(rawBuf);
}

function sendCachedState(req, res) {
  const cors = getCorsHeaders(req);
  const etag = statePayloadCache.etag;
  const ifNoneMatch = req.headers['if-none-match'];
  const baseHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    ETag: etag,
    ...SECURITY_HEADERS,
    ...cors
  };
  baseHeaders.Vary = appendVary(baseHeaders.Vary, 'Accept-Encoding');

  if (ifNoneMatch && ifNoneMatch.split(',').map((s) => s.trim()).includes(etag)) {
    res.writeHead(304, baseHeaders);
    res.end();
    return;
  }

  if (statePayloadCache.gzipBuf && acceptsGzip(req)) {
    baseHeaders['Content-Encoding'] = 'gzip';
    baseHeaders['Content-Length'] = statePayloadCache.gzipBuf.length;
    res.writeHead(200, baseHeaders);
    res.end(statePayloadCache.gzipBuf);
    return;
  }

  baseHeaders['Content-Length'] = statePayloadCache.jsonBuf.length;
  res.writeHead(200, baseHeaders);
  res.end(statePayloadCache.jsonBuf);
}

function makeClientError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(makeClientError(413, 'Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(makeClientError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function removeSseClient(entry) {
  if (entry.keepAlive) {
    clearInterval(entry.keepAlive);
    entry.keepAlive = null;
  }
  sseClients.delete(entry);
}

function broadcastEvent(eventName, data) {
  // Serialize once for all 100+ connected viewers
  const msg = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const entry of sseClients) {
    const res = entry.res;
    if (res.destroyed || res.writableEnded) {
      removeSseClient(entry);
      continue;
    }
    try {
      res.write(msg);
    } catch (_) {
      removeSseClient(entry);
    }
  }
}

function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addrs = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addrs.push(iface.address);
      }
    }
  }
  return addrs;
}

async function handleApi(req, res, pathname) {
  // Handle CORS preflight requests (needed when frontend is on Vercel & backend on Render)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...SECURITY_HEADERS, ...getCorsHeaders(req) });
    res.end();
    return;
  }

  try {
    // Health endpoint (served from memory cache — zero DB load on health checks)
    if (pathname === '/api/health' && req.method === 'GET') {
      const [auth, meta] = await Promise.all([ensureAuth(), db.getStateMeta()]);
      return sendJson(res, 200, {
        ok: true,
        storage: db.mode,
        hasState: meta.hasState,
        version: meta.version,
        authVersion: Number(auth.authVersion) || 0,
        isDefaultPin: Boolean(auth.isDefaultPin),
        clients: sseClients.size,
        serverTime: new Date().toISOString()
      }, req);
    }

    // Lightweight version check for fallback polling (served from cache)
    if (pathname === '/api/state/version' && req.method === 'GET') {
      const [meta, auth] = await Promise.all([db.getStateMeta(), ensureAuth()]);
      return sendJson(res, 200, { ...meta, authVersion: Number(auth.authVersion) || 0 }, req);
    }

    // Real-time SSE stream
    if (pathname === '/api/events' && req.method === 'GET') {
      if (sseClients.size >= MAX_SSE_CLIENTS) {
        return sendJson(res, 503, { error: 'Live stream busy. Retrying via polling.' }, req);
      }

      const auth = await ensureAuth();
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...SECURITY_HEADERS,
        ...getCorsHeaders(req)
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      res.write(
        `event: connected\ndata: ${JSON.stringify({
          ts: Date.now(),
          version: statePayloadCache?.version || 0,
          authVersion: Number(auth.authVersion) || 0
        })}\n\n`
      );

      const entry = { res, keepAlive: null };
      sseClients.add(entry);

      entry.keepAlive = setInterval(() => {
        if (res.destroyed || res.writableEnded) {
          removeSseClient(entry);
          return;
        }
        try {
          res.write(': keepalive\n\n');
        } catch (_) {
          removeSseClient(entry);
        }
      }, 20000);
      entry.keepAlive.unref();

      const cleanup = () => removeSseClient(entry);
      req.on('close', cleanup);
      res.on('close', cleanup);
      res.on('error', cleanup);
      return;
    }

    // Serve cached team logos & player photos as immutable binary images (huge win for 100+ viewers)
    if (pathname.startsWith('/api/media/') && req.method === 'GET') {
      const key = pathname.slice('/api/media/'.length).replace(/[^a-zA-Z0-9_-]/g, '');
      const entry = mediaCache.get(key);
      if (!entry) {
        res.writeHead(404, { ...SECURITY_HEADERS, ...getCorsHeaders(req) });
        res.end('Not found');
        return;
      }
      const headers = {
        'Content-Type': entry.contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        ETag: entry.etag,
        ...SECURITY_HEADERS,
        ...getCorsHeaders(req)
      };
      const ifNoneMatch = req.headers['if-none-match'];
      if (ifNoneMatch && ifNoneMatch.split(',').map((s) => s.trim()).includes(entry.etag)) {
        res.writeHead(304, headers);
        res.end();
        return;
      }
      headers['Content-Length'] = entry.buffer.length;
      res.writeHead(200, headers);
      res.end(entry.buffer);
      return;
    }

    // Read public tournament state (lightweight, pre-serialized + gzipped + ETag cached)
    if (pathname === '/api/state' && req.method === 'GET') {
      const state = await db.getState();
      const version = Number(state?.version) || 0;
      if (!statePayloadCache || statePayloadCache.version !== version) {
        updateStatePayloadCache(state, db.mode);
      }
      return sendCachedState(req, res);
    }

    // Full state including embedded base64 photos (Admin-only, for JSON backups)
    if (pathname === '/api/state/full' && req.method === 'GET') {
      if (!(await isValidSession(req))) {
        return sendJson(res, 401, { error: 'Admin authentication required' }, req);
      }
      const raw = await db.getState();
      return sendJson(res, 200, { state: raw, storage: db.mode }, req);
    }

    // Initialize state if database has none yet (first run seeding only)
    if (pathname === '/api/state/init' && req.method === 'POST') {
      const existing = await db.getState();
      if (existing) {
        const cache = updateStatePayloadCache(existing, db.mode);
        return sendJson(res, 200, { state: cache.publicState, initialized: false }, req);
      }
      const body = await readJsonBody(req);
      const validationErr = validateStatePayload(body?.state);
      if (validationErr) {
        return sendJson(res, 400, { error: validationErr }, req);
      }
      try {
        const saved = await db.saveState(body.state, { onlyIfEmpty: true });
        const cache = updateStatePayloadCache(saved, db.mode);
        broadcastEvent('state', { state: cache.publicState });
        return sendJson(res, 201, { state: cache.publicState, initialized: true }, req);
      } catch (err) {
        if (err.code === 'ALREADY_INITIALIZED') {
          const cache = updateStatePayloadCache(err.latestState, db.mode);
          return sendJson(res, 200, { state: cache.publicState, initialized: false }, req);
        }
        throw err;
      }
    }

    // Admin Login (rate-limited)
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const ip = getClientIp(req);
      const rate = checkLoginRateLimit(ip);
      if (!rate.allowed) {
        return sendJson(
          res,
          429,
          { error: `Too many attempts. Try again in ${Math.ceil(rate.retryAfterSec / 60)} min.` },
          req,
          { 'Retry-After': String(rate.retryAfterSec) }
        );
      }

      const body = await readJsonBody(req);
      const pin = String(body.pin || '').trim();
      const valid = await verifyPin(pin);
      if (!valid) {
        recordFailedLogin(ip);
        return sendJson(res, 401, { error: 'Incorrect Admin PIN' }, req);
      }
      clearLoginAttempts(ip);
      const auth = await ensureAuth();
      const authVersion = Number(auth.authVersion) || 0;
      const token = await createSession(authVersion);
      return sendJson(res, 200, {
        ok: true,
        token,
        authVersion,
        isDefaultPin: Boolean(auth.isDefaultPin)
      }, req);
    }

    // Admin Session Check
    if (pathname === '/api/auth/verify' && req.method === 'GET') {
      const ok = await isValidSession(req);
      const auth = await ensureAuth();
      return sendJson(res, ok ? 200 : 401, {
        ok,
        authVersion: Number(auth.authVersion) || 0,
        isDefaultPin: Boolean(auth.isDefaultPin)
      }, req);
    }

    // Admin Logout
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const token = req.headers['x-admin-token'];
      if (token && typeof token === 'string') await db.deleteSession(token);
      return sendJson(res, 200, { ok: true }, req);
    }

    // Admin Change PIN (locks admin on ALL devices immediately — including this one)
    if (pathname === '/api/auth/change-pin' && req.method === 'POST') {
      if (!(await isValidSession(req))) {
        return sendJson(res, 401, { error: 'Admin authentication required' }, req);
      }
      const body = await readJsonBody(req);
      const currentPin = String(body.currentPin || '').trim();
      const newPin = String(body.newPin || '').trim();
      if (!(await verifyPin(currentPin))) {
        return sendJson(res, 403, { error: 'Current PIN is incorrect' }, req);
      }
      if (newPin.length < 4 || newPin.length > 32) {
        return sendJson(res, 400, { error: 'New PIN must be 4 to 32 characters' }, req);
      }
      const updatedAuth = await saveNewPin(newPin);
      await db.deleteAllSessions();
      broadcastEvent('auth_changed', {
        ts: Date.now(),
        authVersion: Number(updatedAuth.authVersion) || 0
      });
      return sendJson(
        res,
        200,
        {
          ok: true,
          isDefaultPin: false,
          loggedOutAll: true,
          authVersion: Number(updatedAuth.authVersion) || 0
        },
        req
      );
    }

    // Update tournament state (Admin only + optimistic concurrency check)
    if (pathname === '/api/state' && req.method === 'PUT') {
      if (!(await isValidSession(req))) {
        return sendJson(res, 401, { error: 'Admin authentication required' }, req);
      }
      const body = await readJsonBody(req);
      const validationErr = validateStatePayload(body?.state);
      if (validationErr) {
        return sendJson(res, 400, { error: validationErr }, req);
      }

      const expectedVersion =
        body.expectedVersion !== undefined && body.expectedVersion !== null
          ? Number(body.expectedVersion)
          : null;
      if (expectedVersion !== null && !Number.isFinite(expectedVersion)) {
        return sendJson(res, 400, { error: 'Invalid expectedVersion' }, req);
      }

      try {
        // Ensure media cache is hydrated before restoring unchanged /api/media/... URLs back to base64
        await db.getState();
        const hydrated = restoreMediaDataUrls(body.state);
        const saved = await db.saveState(hydrated, { expectedVersion });
        const cache = updateStatePayloadCache(saved, db.mode);
        broadcastEvent('state', { state: cache.publicState });
        return sendJson(res, 200, { ok: true, state: cache.publicState }, req);
      } catch (err) {
        if (err.code === 'VERSION_CONFLICT') {
          const cache = updateStatePayloadCache(err.latestState, db.mode);
          return sendJson(
            res,
            409,
            {
              error: err.message,
              code: 'VERSION_CONFLICT',
              state: cache.publicState
            },
            req
          );
        }
        throw err;
      }
    }

    return sendJson(res, 404, { error: 'API route not found' }, req);
  } catch (err) {
    console.error('API error:', pathname, err.message);
    if (err.expose && err.status) {
      return sendJson(res, err.status, { error: err.message }, req);
    }
    return sendJson(res, 500, { error: 'Internal server error' }, req);
  }
}

function sendStaticFile(req, res, filePath, urlObj, isFallbackHtml = false) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const hasVersionQuery = Boolean(urlObj && urlObj.searchParams.has('v'));
  const cacheControl =
    !isFallbackHtml && ext !== '.html' && hasVersionQuery
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';

  fs.stat(filePath, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(isFallbackHtml ? 500 : 404, SECURITY_HEADERS);
      res.end(isFallbackHtml ? 'Server Error' : 'Not found');
      return;
    }

    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': mime,
      'Cache-Control': cacheControl,
      ETag: etag,
      ...SECURITY_HEADERS
    };
    if (ext === '.html') {
      headers['Content-Security-Policy'] = STATIC_CSP;
    }

    const ifNoneMatch = req.headers['if-none-match'];
    if (ifNoneMatch && ifNoneMatch.split(',').map((s) => s.trim()).includes(etag)) {
      res.writeHead(304, headers);
      res.end();
      return;
    }

    const shouldGzip = COMPRESSIBLE_EXTS.has(ext) && stat.size >= GZIP_MIN_BYTES && acceptsGzip(req);
    if (shouldGzip) {
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 6 })).pipe(res);
      return;
    }

    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
}

function serveStatic(req, res, pathname, urlObj) {
  const reqPath = pathname === '/' ? '/index.html' : pathname;
  const normalized = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, normalized);

  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_PREFIX)) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      if (!path.extname(reqPath)) {
        const indexPath = path.join(PUBLIC_DIR, 'index.html');
        sendStaticFile(req, res, indexPath, urlObj, true);
        return;
      }
      res.writeHead(404, SECURITY_HEADERS);
      res.end('Not found');
      return;
    }
    sendStaticFile(req, res, filePath, urlObj, false);
  });
}

async function start() {
  await db.init();
  const [auth, initialState] = await Promise.all([ensureAuth(), db.getState()]);
  updateStatePayloadCache(initialState, db.mode);

  const server = http.createServer((req, res) => {
    let urlObj;
    let pathname;
    try {
      urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      pathname = decodeURIComponent(urlObj.pathname);
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Bad Request');
      return;
    }

    if (pathname.startsWith('/api/')) {
      handleApi(req, res, pathname);
      return;
    }
    serveStatic(req, res, pathname, urlObj);
  });

  // Recommended timeouts for reverse proxies (e.g. Render)
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  server.on('error', (err) => {
    if (err.code === 'EACCES' || err.code === 'EADDRINUSE') {
      console.error(
        `\nCannot start server on ${HOST}:${PORT} (${err.code}).\n` +
        `Port ${PORT} may already be in use. Try setting another port, e.g.:\n` +
        `  PORT=3001 node server.js\n`
      );
    } else {
      console.error('Server error:', err);
    }
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    const lan = getLanAddresses();
    console.log('\n=================================================');
    console.log('  BPL Turf Cricket Tournament Server is LIVE!');
    console.log('=================================================');
    console.log(`  Storage:   ${db.isMongo() ? `MongoDB Atlas (${db.dbName})` : 'Local JSON (data/)'}`);
    console.log(`  Local:     http://localhost:${PORT}`);
    if (lan.length) {
      lan.forEach((ip) => {
        console.log(`  Wi-Fi LAN: http://${ip}:${PORT}`);
      });
    }
    console.log(
      `  Admin PIN: ${auth.isDefaultPin ? `${DEFAULT_PIN} (default — change in Settings)` : ENV_PIN ? '(set via ADMIN_PIN env)' : '(custom PIN saved)'}`
    );
    console.log('=================================================\n');
  });

  // Periodic cleanup for fallback in-memory sessions & rate-limit entries
  setInterval(() => {
    db.cleanupMemorySessions();
    cleanupRateLimits();
  }, 15 * 60 * 1000).unref();

  const shutdown = async () => {
    console.log('\nShutting down gracefully…');
    for (const entry of sseClients) {
      try {
        if (entry.keepAlive) clearInterval(entry.keepAlive);
        entry.res.end();
      } catch (_) {}
    }
    sseClients.clear();
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err);
});

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
