const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, dataDir } = require('./db');

const PORT = process.env.PORT || 3000;
const PAGE_SIZE = 10;
const AUTH_TTL = 30 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE = 'confess_session';
const CSRF_COOKIE = 'confess_csrf';
const REACTIONS = ['love', 'support', 'feel_you', 'heartbroken'];
const REPORT_REASONS = ['inappropriate', 'harassment', 'hate', 'spam', 'personal_info', 'threat'];

// ---------- Admin token (env var, or generated once and kept in data/) ----------
let ADMIN_TOKEN = process.env.ADMIN_TOKEN;
if (!ADMIN_TOKEN) {
  const file = path.join(dataDir, 'admin-token.txt');
  if (fs.existsSync(file)) ADMIN_TOKEN = fs.readFileSync(file, 'utf8').trim();
  else {
    ADMIN_TOKEN = crypto.randomBytes(18).toString('base64url');
    fs.writeFileSync(file, ADMIN_TOKEN, { mode: 0o600 });
  }
}

// ---------- Helpers ----------
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const hash = (s) => sha(s).toString('hex');
const safeEqual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const now = () => Date.now();
const chars = (s) => [...s].length;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (message, status = 400) => { throw new HttpError(status, message); };
const wrap = (fn) => (req, res, next) => {
  try { const out = fn(req, res); if (out !== undefined) res.json(out); } catch (e) { next(e); }
};
const pid = (req, key = 'id') => {
  const n = Number(req.params[key]);
  if (!Number.isInteger(n) || n < 1) bad('Not found.', 404);
  return n;
};

const hits = new Map();
function limit(key, max, windowMs) {
  const t = now();
  const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) { hits.set(key, arr); bad('You are doing that too fast. Try again in a moment.', 429); }
  arr.push(t);
  hits.set(key, arr);
}
setInterval(() => {
  const t = now();
  for (const [k, v] of hits) if (!v.length || t - v[v.length - 1] > 3600e3) hits.delete(k);
}, 600e3).unref();

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const hasPhone = (s) => (s.match(/\+?\d[\d\s().-]{7,}\d/g) || []).some((m) => m.replace(/\D/g, '').length >= 9);

function cleanText(v, min, max, label) {
  if (typeof v !== 'string') bad(`${label} is required.`);
  const s = v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().replace(/\n{3,}/g, '\n\n');
  const n = chars(s);
  if (n < min) bad(min === 1 ? `${label} can't be empty.` : `${label} needs at least ${min} characters.`);
  if (n > max) bad(`${label} can be at most ${max} characters.`);
  if (EMAIL.test(s) || hasPhone(s)) bad('Remove email addresses and phone numbers before posting. They could identify you.', 422);
  return s;
}

function cleanUsername(v) {
  if (typeof v !== 'string') bad('Choose a username to continue.');
  const username = v.normalize('NFKC').replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  const n = chars(username);
  if (n < 2 || n > 30) bad('Your username needs to be 2 to 30 characters.');
  return { username, key: username.toLowerCase() };
}

function validatePassword(password) {
  if (typeof password !== 'string' || chars(password) < 12 || chars(password) > 128) {
    bad('Use a password between 12 and 128 characters.');
  }
}

const scryptOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function hashSecret(value) {
  const salt = crypto.randomBytes(16);
  const digest = crypto.scryptSync(value, salt, 64, scryptOptions);
  return `scrypt$32768$8$1$${salt.toString('base64url')}$${digest.toString('base64url')}`;
}
function verifySecret(value, encoded) {
  const parts = typeof encoded === 'string' ? encoded.split('$') : [];
  if (parts.length !== 6 || parts[0] !== 'scrypt' || parts[1] !== '32768' || parts[2] !== '8' || parts[3] !== '1') return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = crypto.scryptSync(value, salt, expected.length, scryptOptions);
  return crypto.timingSafeEqual(actual, expected);
}
const DUMMY_SECRET_HASH = hashSecret(crypto.randomBytes(32).toString('base64url'));

// ---------- App ----------
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  });
  next();
});
app.use(express.json({ limit: '20kb' }));
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin || origin !== `${req.protocol}://${req.get('host')}`) return res.status(403).json({ error: 'This request could not be verified.' });
  next();
});

// ---------- Auth ----------
const authSessionByHash = db.prepare(`
  SELECT a.id AS auth_session_id, a.csrf_hash, a.user_id, a.expires_at,
         s.display_name, u.username
  FROM auth_sessions a
  JOIN sessions s ON s.id = a.user_id
  JOIN accounts u ON u.id = a.user_id
  WHERE a.token_hash = ? AND a.expires_at > ?
`);
const sessionByHash = db.prepare('SELECT id, display_name FROM sessions WHERE token_hash = ?');
const secureCookies = process.env.NODE_ENV === 'production';
function cookieValue(req, name) {
  const cookies = (req.get('cookie') || '').split(';');
  const part = cookies.find((item) => item.trim().startsWith(name + '='));
  if (!part) return '';
  try { return decodeURIComponent(part.trim().slice(name.length + 1)); } catch { return ''; }
}
function setCookie(res, name, value, { httpOnly = false, maxAge = AUTH_TTL } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', `Max-Age=${Math.floor(maxAge / 1000)}`, 'SameSite=Lax'];
  if (httpOnly) parts.push('HttpOnly');
  if (secureCookies) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}
function clearAuthCookies(res) {
  setCookie(res, SESSION_COOKIE, '', { httpOnly: true, maxAge: 0 });
  setCookie(res, CSRF_COOKIE, '', { maxAge: 0 });
}
function storeAuthSession(userId, token, csrfToken, createdAt) {
  db.prepare('INSERT INTO auth_sessions (token_hash, csrf_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .run(hash(token), hash(csrfToken), userId, createdAt, createdAt + AUTH_TTL);
}
function setAuthCookies(res, token, csrfToken) {
  setCookie(res, SESSION_COOKIE, token, { httpOnly: true });
  setCookie(res, CSRF_COOKIE, csrfToken);
}
function issueAuthSession(userId, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  storeAuthSession(userId, token, csrfToken, now());
  setAuthCookies(res, token, csrfToken);
}
function auth(req, res, next) {
  try {
    const token = cookieValue(req, SESSION_COOKIE);
    const s = token && authSessionByHash.get(hash(token), now());
    if (!s) { clearAuthCookies(res); bad('Your session has ended. Please sign in again.', 401); }
    const csrfToken = cookieValue(req, CSRF_COOKIE);
    const csrfValid = csrfToken && safeEqual(hash(csrfToken), s.csrf_hash);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!csrfValid || !safeEqual(csrfToken, req.get('x-csrf-token') || ''))) {
      bad('This request could not be verified. Refresh and try again.', 403);
    }
    req.session = { id: s.user_id, name: s.display_name, username: s.username, authSessionId: s.auth_session_id, csrfToken: csrfValid ? csrfToken : '' };
    if (req.method !== 'GET') limit('w' + s.user_id, 40, 60e3);
    next();
  } catch (e) { next(e); }
}
function rotateCsrf(req, res) {
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  db.prepare('UPDATE auth_sessions SET csrf_hash = ? WHERE id = ?').run(hash(csrfToken), req.session.authSessionId);
  setCookie(res, CSRF_COOKIE, csrfToken);
  return csrfToken;
}
function adminAuth(req, res, next) {
  try {
    const t = req.get('x-admin-token') || '';
    if (!t || !safeEqual(t, ADMIN_TOKEN)) bad('Invalid moderator token.', 401);
    next();
  } catch (e) { next(e); }
}

// ---------- Public ----------
app.get('/api/categories', wrap(() => ({ items: db.prepare('SELECT slug, label, emoji FROM categories ORDER BY sort').all() })));
app.get('/api/config', wrap(() => ({ contactEmail: process.env.CONTACT_EMAIL || '' })));

app.post('/api/auth/register', wrap((req, res) => {
  limit('register-ip:' + req.ip, 5, 3600e3);
  const { username, key } = cleanUsername(req.body && req.body.username);
  const { password, confirmPassword, legacyToken } = req.body || {};
  validatePassword(password);
  if (password !== confirmPassword) bad('Passwords do not match.');
  if (db.prepare('SELECT 1 FROM accounts WHERE username_key = ?').get(key)) bad('That username is already taken.', 409);

  let legacy = null;
  if (legacyToken != null) {
    if (typeof legacyToken !== 'string' || legacyToken.length < 20 || legacyToken.length > 128) bad('The previous anonymous profile could not be verified.', 400);
    legacy = sessionByHash.get(hash(legacyToken));
    if (!legacy) bad('The previous anonymous profile could not be verified.', 400);
    if (db.prepare('SELECT 1 FROM accounts WHERE id = ?').get(legacy.id)) bad('That anonymous profile is already linked to an account.', 409);
  }

  const recoveryCode = crypto.randomBytes(24).toString('base64url');
  const passwordHash = hashSecret(password);
  const recoveryHash = hashSecret(recoveryCode);
  const sessionToken = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  const createdAt = now();
  try {
    const userId = db.transaction(() => {
      let id;
      if (legacy) {
        db.prepare('UPDATE sessions SET display_name = ? WHERE id = ?').run(username, legacy.id);
        id = legacy.id;
      } else {
        const unusedTokenHash = hash(crypto.randomBytes(32).toString('base64url'));
        const created = db.prepare('INSERT INTO sessions (token_hash, display_name, created_at) VALUES (?, ?, ?)')
          .run(unusedTokenHash, username, now());
        id = Number(created.lastInsertRowid);
      }
      db.prepare('INSERT INTO accounts (id, username, username_key, password_hash, recovery_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, username, key, passwordHash, recoveryHash, createdAt);
      storeAuthSession(id, sessionToken, csrfToken, createdAt);
      return id;
    })();
    setAuthCookies(res, sessionToken, csrfToken);
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') bad('That username is already taken.', 409);
    throw e;
  }
  return { name: username, username, recoveryCode };
}));

app.post('/api/auth/login', wrap((req, res) => {
  const { username, key } = cleanUsername(req.body && req.body.username);
  const password = typeof req.body.password === 'string' && req.body.password.length <= 128 ? req.body.password : '';
  const userKey = hash(key).slice(0, 24);
  limit('login-ip:' + req.ip, 10, 15 * 60e3);
  limit('login-user:' + userKey, 8, 15 * 60e3);
  const account = db.prepare('SELECT id, username, password_hash FROM accounts WHERE username_key = ?').get(key);
  if (!verifySecret(password, account ? account.password_hash : DUMMY_SECRET_HASH)) bad('Username or password is incorrect.', 401);
  issueAuthSession(account.id, res);
  return { name: account.username, username: account.username };
}));

app.post('/api/auth/recover', wrap((req, res) => {
  const { username, key } = cleanUsername(req.body && req.body.username);
  const { recoveryCode, newPassword, confirmPassword } = req.body || {};
  limit('recover-ip:' + req.ip, 5, 15 * 60e3);
  limit('recover-user:' + hash(key).slice(0, 24), 5, 60 * 60e3);
  validatePassword(newPassword);
  if (newPassword !== confirmPassword) bad('Passwords do not match.');
  const account = db.prepare('SELECT id, recovery_hash FROM accounts WHERE username_key = ?').get(key);
  const code = typeof recoveryCode === 'string' && recoveryCode.length <= 128 ? recoveryCode.trim() : '';
  if (!verifySecret(code, account ? account.recovery_hash : DUMMY_SECRET_HASH)) bad('Username or recovery code is incorrect.', 400);
  db.transaction(() => {
    db.prepare('UPDATE accounts SET password_hash = ? WHERE id = ?').run(hashSecret(newPassword), account.id);
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(account.id);
  })();
  clearAuthCookies(res);
  return { ok: true };
}));

app.post('/api/auth/logout', auth, wrap((req, res) => {
  db.prepare('DELETE FROM auth_sessions WHERE id = ?').run(req.session.authSessionId);
  clearAuthCookies(res);
  return { ok: true };
}));

app.get('/api/auth/session', auth, wrap((req, res) => {
  if (!req.session.csrfToken) rotateCsrf(req, res);
  return { name: req.session.name, username: req.session.username };
}));

app.get('/api/me', auth, wrap((req) => ({ name: req.session.name, username: req.session.username })));
app.patch('/api/me', auth, wrap((req) => {
  const { username, key } = cleanUsername(req.body && req.body.username);
  try {
    db.transaction(() => {
      db.prepare('UPDATE accounts SET username = ?, username_key = ? WHERE id = ?').run(username, key, req.session.id);
      db.prepare('UPDATE sessions SET display_name = ? WHERE id = ?').run(username, req.session.id);
    })();
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') bad('That username is already taken.', 409);
    throw e;
  }
  return { name: username, username };
}));

app.post('/api/me/password', auth, wrap((req) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  const account = db.prepare('SELECT password_hash FROM accounts WHERE id = ?').get(req.session.id);
  if (typeof currentPassword !== 'string' || !verifySecret(currentPassword, account.password_hash)) bad('Current password is incorrect.');
  validatePassword(newPassword);
  if (newPassword !== confirmPassword) bad('Passwords do not match.');
  db.transaction(() => {
    db.prepare('UPDATE accounts SET password_hash = ? WHERE id = ?').run(hashSecret(newPassword), req.session.id);
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ? AND id != ?').run(req.session.id, req.session.authSessionId);
  })();
  return { ok: true };
}));

app.post('/api/me/recovery-code', auth, wrap((req) => {
  const { currentPassword } = req.body || {};
  const account = db.prepare('SELECT password_hash FROM accounts WHERE id = ?').get(req.session.id);
  if (typeof currentPassword !== 'string' || !verifySecret(currentPassword, account.password_hash)) bad('Current password is incorrect.');
  const recoveryCode = crypto.randomBytes(24).toString('base64url');
  db.prepare('UPDATE accounts SET recovery_hash = ? WHERE id = ?').run(hashSecret(recoveryCode), req.session.id);
  return { recoveryCode };
}));

// ---------- Confessions ----------
const SELECT = `
SELECT c.id, c.category, c.body, c.created_at, c.edited_at, s.display_name AS author,
  (c.session_id = @me) AS mine,
  (SELECT COUNT(*) FROM reactions r WHERE r.confession_id = c.id) AS total,
  (SELECT COUNT(*) FROM reactions r WHERE r.confession_id = c.id AND r.type = 'love') AS r_love,
  (SELECT COUNT(*) FROM reactions r WHERE r.confession_id = c.id AND r.type = 'support') AS r_support,
  (SELECT COUNT(*) FROM reactions r WHERE r.confession_id = c.id AND r.type = 'feel_you') AS r_feel_you,
  (SELECT COUNT(*) FROM reactions r WHERE r.confession_id = c.id AND r.type = 'heartbroken') AS r_heartbroken,
  (SELECT COUNT(*) FROM comments m WHERE m.confession_id = c.id AND m.status = 'visible') AS comments,
  (SELECT type FROM reactions r WHERE r.confession_id = c.id AND r.session_id = @me) AS my_reaction
FROM confessions c JOIN sessions s ON s.id = c.session_id`;

const ORDER = {
  newest: 'c.created_at DESC, c.id DESC',
  liked: 'total DESC, c.created_at DESC, c.id DESC',
};

const shape = (r) => ({
  id: r.id, category: r.category, body: r.body, author: r.author,
  createdAt: r.created_at, editedAt: r.edited_at, mine: !!r.mine,
  reactions: { love: r.r_love, support: r.r_support, feel_you: r.r_feel_you, heartbroken: r.r_heartbroken },
  total: r.total, comments: r.comments, myReaction: r.my_reaction || null,
});

function list(me, { where = [], params = {}, order = ORDER.newest, page = 1 }) {
  page = Math.max(1, Math.min(1000, parseInt(page, 10) || 1));
  const sql = `${SELECT} WHERE ${["c.status = 'visible'", ...where].join(' AND ')} ORDER BY ${order} LIMIT @limit OFFSET @offset`;
  const rows = db.prepare(sql).all({ ...params, me, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE });
  return { items: rows.slice(0, PAGE_SIZE).map(shape), hasMore: rows.length > PAGE_SIZE };
}
function one(me, id) {
  const r = db.prepare(`${SELECT} WHERE c.id = @id AND c.status = 'visible'`).get({ me, id });
  if (!r) bad('That story is not available.', 404);
  return shape(r);
}
const categoryExists = db.prepare('SELECT 1 FROM categories WHERE slug = ?');

app.get('/api/confessions', auth, wrap((req) => {
  const { sort, category, q, page } = req.query;
  const where = [];
  const params = {};
  if (category) {
    if (typeof category !== 'string' || !categoryExists.get(category)) bad('Unknown category.');
    where.push('c.category = @category');
    params.category = category;
  }
  if (q) {
    const term = String(q).trim().slice(0, 80);
    if (term) {
      where.push("c.body LIKE @q ESCAPE '\\'");
      params.q = `%${term.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
    }
  }
  return list(req.session.id, { where, params, order: sort === 'newest' ? ORDER.newest : ORDER.liked, page });
}));

app.get('/api/confessions/:id', auth, wrap((req) => one(req.session.id, pid(req))));

app.post('/api/confessions', auth, wrap((req) => {
  const body = cleanText(req.body && req.body.body, 10, 1000, 'Your confession');
  const category = req.body.category;
  if (typeof category !== 'string' || !categoryExists.get(category)) bad('Choose a category.');
  const r = db.prepare('INSERT INTO confessions (session_id, category, body, created_at) VALUES (?, ?, ?, ?)').run(req.session.id, category, body, now());
  return one(req.session.id, Number(r.lastInsertRowid));
}));

function ownConfession(req) {
  const id = pid(req);
  const row = db.prepare("SELECT session_id FROM confessions WHERE id = ? AND status = 'visible'").get(id);
  if (!row) bad('That story is not available.', 404);
  if (row.session_id !== req.session.id) bad('You can only change your own confessions.', 403);
  return id;
}

app.put('/api/confessions/:id', auth, wrap((req) => {
  const id = ownConfession(req);
  const body = cleanText(req.body && req.body.body, 10, 1000, 'Your confession');
  const category = req.body.category;
  if (typeof category !== 'string' || !categoryExists.get(category)) bad('Choose a category.');
  db.prepare('UPDATE confessions SET body = ?, category = ?, edited_at = ? WHERE id = ?').run(body, category, now(), id);
  return one(req.session.id, id);
}));

app.delete('/api/confessions/:id', auth, wrap((req) => {
  db.prepare('DELETE FROM confessions WHERE id = ?').run(ownConfession(req));
  return { ok: true };
}));

// ---------- Reactions ----------
app.put('/api/confessions/:id/reaction', auth, wrap((req) => {
  const id = pid(req);
  const type = req.body && req.body.type;
  if (!REACTIONS.includes(type)) bad('Unknown reaction.');
  one(req.session.id, id);
  db.prepare(`INSERT INTO reactions (confession_id, session_id, type, created_at) VALUES (?, ?, ?, ?)
              ON CONFLICT (confession_id, session_id) DO UPDATE SET type = excluded.type`).run(id, req.session.id, type, now());
  return one(req.session.id, id);
}));
app.delete('/api/confessions/:id/reaction', auth, wrap((req) => {
  const id = pid(req);
  one(req.session.id, id);
  db.prepare('DELETE FROM reactions WHERE confession_id = ? AND session_id = ?').run(id, req.session.id);
  return one(req.session.id, id);
}));

// ---------- Comments ----------
const shapeComment = (r, me) => ({
  id: r.id, confessionId: r.confession_id, parentId: r.parent_id, body: r.body,
  author: r.author, createdAt: r.created_at, mine: r.session_id === me,
});

app.get('/api/confessions/:id/comments', auth, wrap((req) => {
  const id = pid(req);
  one(req.session.id, id);
  const rows = db.prepare(`SELECT m.*, s.display_name AS author FROM comments m JOIN sessions s ON s.id = m.session_id
                           WHERE m.confession_id = ? AND m.status = 'visible' ORDER BY m.created_at ASC, m.id ASC`).all(id);
  return { items: rows.map((r) => shapeComment(r, req.session.id)) };
}));

app.post('/api/confessions/:id/comments', auth, wrap((req) => {
  const id = pid(req);
  one(req.session.id, id);
  const body = cleanText(req.body && req.body.body, 1, 500, 'Your comment');
  let parentId = null;
  if (req.body.parentId != null) {
    const p = db.prepare("SELECT id, parent_id FROM comments WHERE id = ? AND confession_id = ? AND status = 'visible'").get(Number(req.body.parentId), id);
    if (!p) bad('The comment you are replying to is gone.', 404);
    parentId = p.parent_id || p.id; // replies stay one level deep
  }
  const r = db.prepare('INSERT INTO comments (confession_id, session_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?)').run(id, req.session.id, parentId, body, now());
  const row = db.prepare('SELECT m.*, s.display_name AS author FROM comments m JOIN sessions s ON s.id = m.session_id WHERE m.id = ?').get(r.lastInsertRowid);
  return shapeComment(row, req.session.id);
}));

app.delete('/api/comments/:id', auth, wrap((req) => {
  const id = pid(req);
  const row = db.prepare('SELECT session_id FROM comments WHERE id = ?').get(id);
  if (!row) bad('Comment not found.', 404);
  if (row.session_id !== req.session.id) bad('You can only delete your own comments.', 403);
  db.prepare('DELETE FROM comments WHERE id = ?').run(id);
  return { ok: true };
}));

// ---------- My activity ----------
app.get('/api/me/confessions', auth, wrap((req) =>
  list(req.session.id, { where: ['c.session_id = @me'], page: req.query.page })));

app.get('/api/me/reactions', auth, wrap((req) =>
  list(req.session.id, {
    where: ['c.id IN (SELECT confession_id FROM reactions WHERE session_id = @me)'],
    order: '(SELECT created_at FROM reactions r WHERE r.confession_id = c.id AND r.session_id = @me) DESC',
    page: req.query.page,
  })));

app.get('/api/me/comments', auth, wrap((req) => {
  const page = Math.max(1, Math.min(1000, parseInt(req.query.page, 10) || 1));
  const rows = db.prepare(`SELECT m.id, m.confession_id, m.body, m.created_at, c.body AS confession_body
      FROM comments m JOIN confessions c ON c.id = m.confession_id
      WHERE m.session_id = ? AND m.status = 'visible' AND c.status = 'visible'
      ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`).all(req.session.id, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
  return {
    items: rows.slice(0, PAGE_SIZE).map((r) => ({ id: r.id, confessionId: r.confession_id, body: r.body, createdAt: r.created_at, confessionSnippet: [...r.confession_body].slice(0, 90).join('') })),
    hasMore: rows.length > PAGE_SIZE,
  };
}));

app.get('/api/me/activity-summary', auth, wrap((req) => {
  const me = req.session.id;
  const stats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM confessions c
        WHERE c.session_id = @me AND c.status = 'visible') AS confessions,
      (SELECT COUNT(*) FROM reactions r JOIN confessions c ON c.id = r.confession_id
        WHERE c.session_id = @me AND c.status = 'visible' AND r.session_id != @me) AS reactions_received,
      (SELECT COUNT(*) FROM comments m JOIN confessions c ON c.id = m.confession_id
        WHERE c.session_id = @me AND c.status = 'visible' AND m.status = 'visible' AND m.session_id != @me) AS comments_received
  `).get({ me });
  const recent = db.prepare(`
    SELECT event_type AS type, confession_id AS confessionId, body, created_at AS createdAt, reaction_type AS reactionType
    FROM (
      SELECT 'published' AS event_type, c.id AS confession_id, c.body, c.created_at, NULL AS reaction_type
      FROM confessions c
      WHERE c.session_id = @me AND c.status = 'visible'
      UNION ALL
      SELECT 'received_reaction', c.id, c.body, r.created_at, r.type
      FROM reactions r JOIN confessions c ON c.id = r.confession_id
      WHERE c.session_id = @me AND c.status = 'visible' AND r.session_id != @me
      UNION ALL
      SELECT 'received_comment', c.id, m.body, m.created_at, NULL
      FROM comments m JOIN confessions c ON c.id = m.confession_id
      WHERE c.session_id = @me AND c.status = 'visible' AND m.status = 'visible' AND m.session_id != @me
      UNION ALL
      SELECT 'commented', c.id, m.body, m.created_at, NULL
      FROM comments m JOIN confessions c ON c.id = m.confession_id
      WHERE m.session_id = @me AND m.status = 'visible' AND c.status = 'visible'
      UNION ALL
      SELECT 'reacted', c.id, c.body, r.created_at, r.type
      FROM reactions r JOIN confessions c ON c.id = r.confession_id
      WHERE r.session_id = @me AND c.status = 'visible'
    )
    ORDER BY createdAt DESC
    LIMIT 6
  `).all({ me });
  return {
    stats: {
      confessions: stats.confessions,
      reactionsReceived: stats.reactions_received,
      commentsReceived: stats.comments_received,
    },
    recent,
  };
}));

// ---------- Reports & moderation ----------
app.post('/api/reports', auth, wrap((req) => {
  const { targetType, targetId, reason } = req.body || {};
  if (!['confession', 'comment'].includes(targetType)) bad('Unknown report target.');
  if (!REPORT_REASONS.includes(reason)) bad('Choose a reason for the report.');
  const id = Number(targetId);
  const exists = targetType === 'confession'
    ? db.prepare("SELECT 1 FROM confessions WHERE id = ? AND status = 'visible'").get(id)
    : db.prepare("SELECT 1 FROM comments WHERE id = ? AND status = 'visible'").get(id);
  if (!exists) bad('That content is no longer available.', 404);
  const details = req.body.details ? String(req.body.details).replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, 300) : null;
  db.prepare('INSERT OR IGNORE INTO reports (target_type, target_id, reason, details, reporter_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(targetType, id, reason, details || null, req.session.id, now());
  return { ok: true };
}));

app.get('/api/admin/reports', adminAuth, wrap(() => {
  const groups = db.prepare(`SELECT target_type, target_id, COUNT(*) AS n, MIN(created_at) AS first_at
      FROM reports WHERE status = 'open' GROUP BY target_type, target_id ORDER BY n DESC, first_at ASC`).all();
  const items = [];
  for (const g of groups) {
    const content = g.target_type === 'confession'
      ? db.prepare(`SELECT c.body, c.category, s.display_name AS author FROM confessions c JOIN sessions s ON s.id = c.session_id WHERE c.id = ? AND c.status = 'visible'`).get(g.target_id)
      : db.prepare(`SELECT m.body, m.confession_id, s.display_name AS author FROM comments m JOIN sessions s ON s.id = m.session_id WHERE m.id = ? AND m.status = 'visible'`).get(g.target_id);
    if (!content) { // already deleted by its author or removed
      db.prepare("UPDATE reports SET status = 'closed' WHERE target_type = ? AND target_id = ? AND status = 'open'").run(g.target_type, g.target_id);
      continue;
    }
    const reports = db.prepare("SELECT reason, details, created_at FROM reports WHERE target_type = ? AND target_id = ? AND status = 'open' ORDER BY created_at").all(g.target_type, g.target_id);
    items.push({ targetType: g.target_type, targetId: g.target_id, count: g.n, content, reports });
  }
  return { items };
}));

app.post('/api/admin/resolve', adminAuth, wrap((req) => {
  const { targetType, targetId, action } = req.body || {};
  const id = Number(targetId);
  if (!['confession', 'comment'].includes(targetType) || !Number.isInteger(id)) bad('Invalid target.');
  if (!['remove', 'dismiss'].includes(action)) bad('Invalid action.');
  db.transaction(() => {
    if (action === 'remove') {
      if (targetType === 'confession') db.prepare("UPDATE confessions SET status = 'removed' WHERE id = ?").run(id);
      else db.prepare("UPDATE comments SET status = 'removed' WHERE id = ? OR parent_id = ?").run(id, id);
    }
    db.prepare("UPDATE reports SET status = ? WHERE target_type = ? AND target_id = ? AND status = 'open'")
      .run(action === 'remove' ? 'actioned' : 'dismissed', targetType, id);
  })();
  return { ok: true };
}));

// ---------- Static & errors ----------
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin.html')));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return res.status(400).json({ error: 'That request could not be read.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Try again.' });
});

app.listen(PORT, () => {
  console.log(`Unsaid running at http://localhost:${PORT}`);
  console.log(`Moderation: http://localhost:${PORT}/admin  (token: ${process.env.ADMIN_TOKEN ? '[from ADMIN_TOKEN]' : ADMIN_TOKEN})`);
});
