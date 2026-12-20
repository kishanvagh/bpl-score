'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { Database } = require('./db');

const db = new Database();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const ENV_PIN = (process.env.ADMIN_PIN || '').trim();
const DEFAULT_PIN = ENV_PIN || 'bpl2026';
const CORS_ORIGIN = (process.env.CORS_ORIGIN || '*').trim();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_BODY_BYTES = 8 * 1024 * 1024; // 8 MB safety limit

function getCorsHeaders(req) {
  const reqOrigin = req?.headers?.origin || '';
  let allowOrigin = '*';
  if (CORS_ORIGIN && CORS_ORIGIN !== '*') {
    const allowed = CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
    allowOrigin = allowed.includes(reqOrigin) ? reqOrigin : allowed[0] || '*';
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-admin-token',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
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

function hashPin(pin, salt) {
  return crypto.createHash('sha256').update(`${salt}:${pin}`).digest('hex');
}

async function ensureAuth() {
  const existing = await db.getAuth();
  if (existing) return existing;

  const salt = crypto.randomBytes(16).toString('hex');
  const auth = {
    salt,
    pinHash: hashPin(DEFAULT_PIN, salt),
    isDefaultPin: !ENV_PIN,
    updatedAt: new Date().toISOString()
  };
  await db.saveAuth(auth);
  return auth;
}

async function verifyPin(pin) {
  if (typeof pin !== 'string' || !pin.length) return false;
  const auth = await ensureAuth();
  const computed = Buffer.from(hashPin(pin, auth.salt), 'hex');
  const expected = Buffer.from(auth.pinHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

async function saveNewPin(newPin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const auth = {
    salt,
    pinHash: hashPin(newPin, salt),
    isDefaultPin: false,
    updatedAt: new Date().toISOString()
  };
  await db.saveAuth(auth);
  return auth;
}

async function createSession() {
  const token = crypto.randomBytes(24).toString('hex');
  await db.createSession(token, Date.now() + SESSION_TTL_MS);
  return token;
}

async function isValidSession(req) {
  const token = req.headers['x-admin-token'];
  if (!token || typeof token !== 'string') return false;
  const session = await db.getSession(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    await db.deleteSession(token);
    return false;
  }
  // Sliding expiration
  await db.touchSession(token, Date.now() + SESSION_TTL_MS).catch(() => {});
  return true;
}

function sendJson(res, status, payload, req = null) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...getCorsHeaders(req),
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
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
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function broadcastEvent(eventName, data) {
  const msg = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(msg);
    } catch (_) {
      sseClients.delete(client);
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
    res.writeHead(204, getCorsHeaders(req));
    res.end();
    return;
  }

  try {
    // Health endpoint
    if (pathname === '/api/health' && req.method === 'GET') {
      const [auth, meta] = await Promise.all([ensureAuth(), db.getStateMeta()]);
      return sendJson(res, 200, {
        ok: true,
        storage: db.mode,
        hasState: meta.hasState,
        version: meta.version,
        isDefaultPin: Boolean(auth.isDefaultPin),
        clients: sseClients.size,
        serverTime: new Date().toISOString()
      }, req);
    }

    // Lightweight version check for fallback polling
    if (pathname === '/api/state/version' && req.method === 'GET') {
      const meta = await db.getStateMeta();
      return sendJson(res, 200, meta, req);
    }

    // Real-time SSE stream
    if (pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...getCorsHeaders(req)
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      sseClients.add(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
        } catch (_) {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
      });
      return;
    }

    // Read public tournament state
    if (pathname === '/api/state' && req.method === 'GET') {
      const state = await db.getState();
      return sendJson(res, 200, { state, storage: db.mode }, req);
    }

    // Initialize state if database has none yet (first run seeding)
    if (pathname === '/api/state/init' && req.method === 'POST') {
      const existing = await db.getState();
      if (existing) {
        return sendJson(res, 200, { state: existing, initialized: false }, req);
      }
      const body = await readJsonBody(req);
      if (!body || !body.state || typeof body.state !== 'object') {
        return sendJson(res, 400, { error: 'Missing state object' }, req);
      }
      const saved = await db.saveState(body.state);
      broadcastEvent('state', { state: saved });
      return sendJson(res, 201, { state: saved, initialized: true }, req);
    }

    // Admin Login
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const pin = String(body.pin || '').trim();
      const valid = await verifyPin(pin);
      if (!valid) {
        return sendJson(res, 401, { error: 'Incorrect Admin PIN' }, req);
      }
      const token = await createSession();
      const auth = await ensureAuth();
      return sendJson(res, 200, {
        ok: true,
        token,
        isDefaultPin: Boolean(auth.isDefaultPin)
      }, req);
    }

    // Admin Session Check
    if (pathname === '/api/auth/verify' && req.method === 'GET') {
      const ok = await isValidSession(req);
      const auth = await ensureAuth();
      return sendJson(res, ok ? 200 : 401, {
        ok,
        isDefaultPin: Boolean(auth.isDefaultPin)
      }, req);
    }

    // Admin Logout
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const token = req.headers['x-admin-token'];
      if (token) await db.deleteSession(token);
      return sendJson(res, 200, { ok: true }, req);
    }

    // Admin Change PIN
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
      await saveNewPin(newPin);
      return sendJson(res, 200, { ok: true, isDefaultPin: false }, req);
    }

    // Update tournament state (Admin only)
    if (pathname === '/api/state' && req.method === 'PUT') {
      if (!(await isValidSession(req))) {
        return sendJson(res, 401, { error: 'Admin authentication required' }, req);
      }
      const body = await readJsonBody(req);
      if (!body || !body.state || typeof body.state !== 'object') {
        return sendJson(res, 400, { error: 'Invalid state payload' }, req);
      }
      const saved = await db.saveState(body.state);
      broadcastEvent('state', { state: saved });
      return sendJson(res, 200, { ok: true, state: saved }, req);
    }

    return sendJson(res, 404, { error: 'API route not found' }, req);
  } catch (err) {
    console.error('API error:', pathname, err.message);
    return sendJson(res, 500, { error: err.message || 'Server error' }, req);
  }
}

function serveStatic(req, res, pathname) {
  const reqPath = pathname === '/' ? '/index.html' : pathname;
  const normalized = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, normalized);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      if (!path.extname(reqPath)) {
        const indexPath = path.join(PUBLIC_DIR, 'index.html');
        fs.readFile(indexPath, (readErr, data) => {
          if (readErr) {
            res.writeHead(500);
            res.end('Server Error');
            return;
          }
          res.writeHead(200, {
            'Content-Type': MIME_TYPES['.html'],
            'Cache-Control': 'no-cache',
            'X-Content-Type-Options': 'nosniff'
          });
          res.end(data);
        });
        return;
      }
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

async function start() {
  await db.init();
  const auth = await ensureAuth();

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    if (pathname.startsWith('/api/')) {
      handleApi(req, res, pathname);
      return;
    }
    serveStatic(req, res, pathname);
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

  // Periodic cleanup for fallback in-memory sessions
  setInterval(() => db.cleanupMemorySessions(), 60 * 60 * 1000).unref();

  const shutdown = async () => {
    console.log('\nShutting down gracefully…');
    for (const client of sseClients) {
      try {
        client.end();
      } catch (_) {}
    }
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
