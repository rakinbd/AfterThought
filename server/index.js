require('dotenv').config();

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { connect, dataDir, getDb, nextId, withTransaction } = require('./db');

const PORT = process.env.PORT || 3000;
const PAGE_SIZE = 10;
const AUTH_TTL = 30 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE = 'confess_session';
const CSRF_COOKIE = 'confess_csrf';
const REACTIONS = ['love', 'support', 'feel_you', 'haha', 'heartbroken', 'really'];
const REPORT_REASONS = ['inappropriate', 'harassment', 'hate', 'spam', 'personal_info', 'threat'];

try {
  fs.mkdirSync(dataDir, { recursive: true });
} catch { /* read-only filesystem on serverless */ }

const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'adminrakin1436618';

let ADMIN_TOKEN = process.env.ADMIN_TOKEN;
if (!ADMIN_TOKEN) {
  const file = path.join(dataDir, 'admin-token.txt');
  try {
    if (fs.existsSync(file)) ADMIN_TOKEN = fs.readFileSync(file, 'utf8').trim();
    else {
      ADMIN_TOKEN = crypto.randomBytes(18).toString('base64url');
      fs.writeFileSync(file, ADMIN_TOKEN, { mode: 0o600 });
    }
  } catch {
    ADMIN_TOKEN = crypto.randomBytes(18).toString('base64url');
  }
}

const sha = (s) => crypto.createHash('sha256').update(s).digest();
const hash = (s) => sha(s).toString('hex');
const safeEqual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const now = () => Date.now();
const chars = (s) => [...s].length;

class HttpError extends Error {
  constructor(status, message, retryAfter = null) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
const bad = (message, status = 400, retryAfter = null) => { throw new HttpError(status, message, retryAfter); };
const wrap = (fn) => (req, res, next) => {
  Promise.resolve()
    .then(() => fn(req, res))
    .then((out) => { if (out !== undefined && !res.headersSent) res.json(out); })
    .catch(next);
};
const pid = (req, key = 'id') => {
  const n = Number(req.params[key]);
  if (!Number.isInteger(n) || n < 1) bad('Not found.', 404);
  return n;
};
const isDuplicateKey = (error) => error && error.code === 11000;

const hits = new Map();
function checkRateLimit(key, max, windowMs) {
  const t = now();
  const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) {
    hits.set(key, arr);
    const retryAfter = Math.max(1, Math.ceil((arr[0] + windowMs - t) / 1000));
    return { allowed: false, remaining: 0, retryAfter, resetAt: Math.ceil((arr[0] + windowMs) / 1000) };
  }
  arr.push(t);
  hits.set(key, arr);
  return { allowed: true, remaining: Math.max(0, max - arr.length), retryAfter: 0, resetAt: Math.ceil((arr[0] + windowMs) / 1000) };
}
function limit(key, max, windowMs) {
  const res = checkRateLimit(key, max, windowMs);
  if (!res.allowed) bad('You are doing that too fast. Try again in a moment.', 429, res.retryAfter);
}
function rateLimit({ keyPrefix, max, windowMs, message = 'Too many requests. Please slow down and try again shortly.' }) {
  return (req, res, next) => {
    const status = checkRateLimit(`${keyPrefix}:${req.ip}`, max, windowMs);
    res.set({
      'X-RateLimit-Limit': String(max),
      'X-RateLimit-Remaining': String(status.remaining),
      'X-RateLimit-Reset': String(status.resetAt),
    });
    if (!status.allowed) {
      res.set('Retry-After', String(status.retryAfter));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
setInterval(() => {
  const t = now();
  for (const [k, v] of hits) if (!v.length || t - v[v.length - 1] > 3600e3) hits.delete(k);
}, 600e3).unref();

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const URL_SPAM = /(?:https?:\/\/|www\.|\bt\.me\/|\b[a-z0-9-]{2,}\.(?:com|net|org|io|xyz|tk|gg|ly)\b)/i;
const PROFANITY = /\b(?:nigger|nigga|faggot|fag|retard|kys|kill\s+yourself|chutiya|madarchod|bhenchod|motherfucker|cocksucker)\b/i;
const hasPhone = (s) => (s.match(/\+?\d[\d\s().-]{7,}\d/g) || []).some((m) => m.replace(/\D/g, '').length >= 9);

function cleanText(v, min, max, label) {
  if (typeof v !== 'string') bad(`${label} is required.`);
  const s = v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().replace(/\n{3,}/g, '\n\n');
  const n = chars(s);
  if (n < min) bad(min === 1 ? `${label} can't be empty.` : `${label} needs at least ${min} characters.`);
  if (n > max) bad(`${label} can be at most ${max} characters.`);
  if (EMAIL.test(s) || hasPhone(s)) bad('Remove email addresses and phone numbers before posting. They could identify you.', 422);
  if (URL_SPAM.test(s)) bad('External links and ads are not allowed per Community Guidelines.', 422);
  if (PROFANITY.test(s)) bad('Please keep your message respectful and free of abusive language.', 422);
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
  if (typeof password !== 'string' || chars(password) < 4 || chars(password) > 128) {
    bad('Use a password between 4 and 128 characters.');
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
let connectPromise = null;
function ensureConnected() {
  if (!connectPromise) connectPromise = connect().catch((err) => { connectPromise = null; throw err; });
  return connectPromise;
}

app.use('/api', (req, res, next) => {
  ensureConnected().then(() => next()).catch(next);
});

app.use(express.json({ limit: '512kb' }));
app.use('/api', rateLimit({ keyPrefix: 'api-ip', max: 120, windowMs: 60e3 }));
app.use('/api/admin', rateLimit({ keyPrefix: 'admin-ip', max: 60, windowMs: 60e3 }));
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin || origin !== `${req.protocol}://${req.get('host')}`) return res.status(403).json({ error: 'This request could not be verified.' });
  next();
});

function cookieValue(req, name) {
  const cookies = (req.get('cookie') || '').split(';');
  const part = cookies.find((item) => item.trim().startsWith(name + '='));
  if (!part) return '';
  try { return decodeURIComponent(part.trim().slice(name.length + 1)); } catch { return ''; }
}
const secureCookies = process.env.NODE_ENV === 'production';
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
async function storeAuthSession(userId, token, csrfToken, createdAt, session) {
  const id = await nextId('auth_sessions', { session });
  await getDb().collection('auth_sessions').insertOne({
    id,
    tokenHash: hash(token),
    csrfHash: hash(csrfToken),
    userId,
    createdAt,
    expiresAt: createdAt + AUTH_TTL,
  }, { session });
}
function setAuthCookies(res, token, csrfToken) {
  setCookie(res, SESSION_COOKIE, token, { httpOnly: true });
  setCookie(res, CSRF_COOKIE, csrfToken);
}
async function issueAuthSession(userId, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  await withTransaction((session) => storeAuthSession(userId, token, csrfToken, now(), session));
  setAuthCookies(res, token, csrfToken);
}
const ipGeoCache = new Map();
function clientIp(req) {
  const fwd = (req.get('x-forwarded-for') || '').split(',')[0].trim();
  const raw = fwd || req.ip || '';
  return raw.replace(/^::ffff:/, '');
}
function isPrivateIp(ip) {
  return !ip || ip === '127.0.0.1' || ip === '::1' || ip.startsWith('10.') || ip.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}
async function detectCountry(req) {
  const hdrCode = (req.get('cf-ipcountry') || req.get('x-vercel-ip-country') || req.get('x-country-code') || req.get('cloudfront-viewer-country') || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(hdrCode) && hdrCode !== 'XX') {
    let country = hdrCode;
    try { country = new Intl.DisplayNames(['en'], { type: 'region' }).of(hdrCode) || hdrCode; } catch { /* ignore */ }
    return { country, countryCode: hdrCode, locationApprox: true };
  }
  const ip = clientIp(req);
  if (isPrivateIp(ip)) return { country: 'Local / Private Network', countryCode: 'LOCAL', locationApprox: true };
  if (ipGeoCache.has(ip)) return ipGeoCache.get(ip);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, { signal: ctrl.signal });
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    if (data && data.country_name && data.country_code) {
      const geo = { country: String(data.country_name), countryCode: String(data.country_code).toUpperCase(), locationApprox: true };
      ipGeoCache.set(ip, geo);
      return geo;
    }
  } catch { /* fallback */ }
  const fallback = { country: 'Unknown', countryCode: 'UNK', locationApprox: true };
  ipGeoCache.set(ip, fallback);
  return fallback;
}
function requireNotBlocked(req) {
  if (req.session && req.session.blocked) {
    bad('Your account has been suspended from posting and commenting.', 403);
  }
}

function auth(req, res, next) {
  Promise.resolve().then(async () => {
    const token = cookieValue(req, SESSION_COOKIE);
    const authSession = token && await getDb().collection('auth_sessions').findOne({
      tokenHash: hash(token),
      expiresAt: { $gt: now() },
    });
    if (!authSession) {
      clearAuthCookies(res);
      bad('Your session has ended. Please sign in again.', 401);
    }
    const [user, account] = await Promise.all([
      getDb().collection('sessions').findOne({ id: authSession.userId }),
      getDb().collection('accounts').findOne({ id: authSession.userId }),
    ]);
    if (!user || !account) {
      clearAuthCookies(res);
      bad('Your session has ended. Please sign in again.', 401);
    }
    const csrfToken = cookieValue(req, CSRF_COOKIE);
    const csrfValid = csrfToken && safeEqual(hash(csrfToken), authSession.csrfHash);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!csrfValid || !safeEqual(csrfToken, req.get('x-csrf-token') || ''))) {
      bad('This request could not be verified. Refresh and try again.', 403);
    }
    const t = now();
    if (!account.lastActiveAt || t - account.lastActiveAt > 60000 || !account.countryCode) {
      const geoPromise = !account.countryCode ? detectCountry(req) : Promise.resolve(null);
      geoPromise.then((geo) => getDb().collection('accounts').updateOne(
        { id: account.id },
        { $set: { lastActiveAt: t, ...(geo || {}) } },
      )).catch(() => {});
    }
    req.session = {
      id: authSession.userId,
      name: user.displayName,
      username: account.username,
      isAdmin: account.usernameKey === ADMIN_USERNAME,
      blocked: Boolean(account.blocked),
      blockedReason: account.blockedReason || '',
      authSessionId: authSession.id,
      csrfToken: csrfValid ? csrfToken : '',
    };
    if (req.method !== 'GET') limit('w' + authSession.userId, 40, 60e3);
    next();
  }).catch(next);
}
async function rotateCsrf(req, res) {
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  await getDb().collection('auth_sessions').updateOne(
    { id: req.session.authSessionId },
    { $set: { csrfHash: hash(csrfToken) } },
  );
  setCookie(res, CSRF_COOKIE, csrfToken);
  return csrfToken;
}
function adminAuth(req, res, next) {
  Promise.resolve().then(async () => {
    const t = req.get('x-admin-token') || '';
    if (t && safeEqual(t, ADMIN_TOKEN)) return next();

    const token = cookieValue(req, SESSION_COOKIE);
    const authSession = token && await getDb().collection('auth_sessions').findOne({
      tokenHash: hash(token),
      expiresAt: { $gt: now() },
    });
    if (!authSession) bad('Admin access required.', 401);

    const account = await getDb().collection('accounts').findOne({ id: authSession.userId });
    if (!account || account.usernameKey !== ADMIN_USERNAME) bad('Admin access required.', 403);

    const csrfToken = cookieValue(req, CSRF_COOKIE);
    const csrfValid = csrfToken && safeEqual(hash(csrfToken), authSession.csrfHash);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!csrfValid || !safeEqual(csrfToken, req.get('x-csrf-token') || ''))) {
      bad('This request could not be verified. Refresh and try again.', 403);
    }
    req.session = { id: authSession.userId, username: account.username, isAdmin: true };
    next();
  }).catch(next);
}

app.get('/api/categories', wrap(async () => ({
  items: await getDb().collection('categories').find({}, { projection: { _id: 0, slug: 1, label: 1, emoji: 1 } }).sort({ sort: 1 }).toArray(),
})));
app.get('/api/config', wrap(() => ({ contactEmail: process.env.CONTACT_EMAIL || '' })));
app.get('/api/community-stats', auth, wrap(async () => {
  const db = getDb();
  const fiveMinAgo = now() - 5 * 60e3;
  const [users, confessions, online] = await Promise.all([
    db.collection('accounts').countDocuments({ usernameKey: { $ne: ADMIN_USERNAME } }),
    db.collection('confessions').countDocuments({ status: 'visible' }),
    db.collection('accounts').countDocuments({ usernameKey: { $ne: ADMIN_USERNAME }, lastActiveAt: { $gte: fiveMinAgo } }),
  ]);
  return { users, confessions, online };
}));

app.post('/api/auth/register', wrap(async (req, res) => {
  limit('register-ip:' + req.ip, 5, 3600e3);
  const { username, key } = cleanUsername(req.body && req.body.username);
  if (key === ADMIN_USERNAME) bad('That username is reserved.', 409);
  const { password, confirmPassword, legacyToken } = req.body || {};
  validatePassword(password);
  if (password !== confirmPassword) bad('Passwords do not match.');
  const db = getDb();
  const sameNameAccounts = await db.collection('accounts').find({ usernameKey: key }, { projection: { _id: 0, id: 1, passwordHash: 1 } }).toArray();
  for (const existing of sameNameAccounts) {
    if (existing.passwordHash && verifySecret(password, existing.passwordHash)) {
      bad('An account with this username and password already exists. Please choose a different password.', 409);
    }
  }

  let legacy = null;
  if (legacyToken != null) {
    if (typeof legacyToken !== 'string' || legacyToken.length < 20 || legacyToken.length > 128) bad('The previous anonymous profile could not be verified.', 400);
    legacy = await db.collection('sessions').findOne({ tokenHash: hash(legacyToken) });
    if (!legacy) bad('The previous anonymous profile could not be verified.', 400);
    if (await db.collection('accounts').findOne({ id: legacy.id }, { projection: { _id: 1 } })) bad('That anonymous profile is already linked to an account.', 409);
  }

  const recoveryCode = crypto.randomBytes(24).toString('base64url');
  const passwordHash = hashSecret(password);
  const recoveryHash = hashSecret(recoveryCode);
  const sessionToken = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  const createdAt = now();
  const geo = await detectCountry(req);
  const userId = legacy ? legacy.id : await nextId('sessions');
  try {
    await withTransaction(async (session) => {
      if (legacy) {
        await db.collection('sessions').updateOne({ id: userId }, { $set: { displayName: username } }, { session });
      } else {
        await db.collection('sessions').insertOne({
          id: userId,
          tokenHash: hash(crypto.randomBytes(32).toString('base64url')),
          displayName: username,
          createdAt,
        }, { session });
      }
      await db.collection('accounts').insertOne({
        id: userId,
        username,
        usernameKey: key,
        passwordHash,
        recoveryHash,
        createdAt,
        lastActiveAt: createdAt,
        blocked: false,
        ...geo,
      }, { session });
      await storeAuthSession(userId, sessionToken, csrfToken, createdAt, session);
    });
  } catch (error) {
    if (isDuplicateKey(error)) bad('That username is already taken.', 409);
    throw error;
  }
  setAuthCookies(res, sessionToken, csrfToken);
  return { name: username, username, recoveryCode };
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const { username, key } = cleanUsername(req.body && req.body.username);
  const password = typeof req.body.password === 'string' && req.body.password.length <= 128 ? req.body.password : '';
  const userKey = hash(key).slice(0, 24);
  limit('login-ip:' + req.ip, 10, 15 * 60e3);
  limit('login-user:' + userKey, 8, 15 * 60e3);
  const db = getDb();
  if (key === ADMIN_USERNAME) {
    if (!safeEqual(password, ADMIN_PASSWORD)) bad('Username or password is incorrect.', 401);
    let account = await db.collection('accounts').findOne({ usernameKey: ADMIN_USERNAME });
    if (!account) {
      const createdAt = now();
      const userId = await nextId('sessions');
      const passwordHash = hashSecret(ADMIN_PASSWORD);
      const recoveryHash = hashSecret(crypto.randomBytes(24).toString('base64url'));
      await withTransaction(async (session) => {
        await db.collection('sessions').insertOne({
          id: userId,
          tokenHash: hash(crypto.randomBytes(32).toString('base64url')),
          displayName: 'admin',
          createdAt,
        }, { session });
        await db.collection('accounts').insertOne({
          id: userId,
          username: 'admin',
          usernameKey: ADMIN_USERNAME,
          passwordHash,
          recoveryHash,
          createdAt,
        }, { session });
      });
      account = { id: userId, username: 'admin', usernameKey: ADMIN_USERNAME };
    }
    await issueAuthSession(account.id, res);
    return { name: account.username, username: account.username, isAdmin: true };
  }
  const candidates = await db.collection('accounts').find({ usernameKey: key }).toArray();
  let matched = null;
  for (const acc of candidates) {
    if (acc.passwordHash && verifySecret(password, acc.passwordHash)) { matched = acc; break; }
  }
  if (!candidates.length) verifySecret(password, DUMMY_SECRET_HASH);
  if (!matched) bad('Username or password is incorrect.', 401);
  await issueAuthSession(matched.id, res);
  return { name: matched.username, username: matched.username, isAdmin: false };
}));

app.post('/api/auth/recover', wrap(async (req, res) => {
  const { username, key } = cleanUsername(req.body && req.body.username);
  const { recoveryCode, newPassword, confirmPassword } = req.body || {};
  limit('recover-ip:' + req.ip, 5, 15 * 60e3);
  limit('recover-user:' + hash(key).slice(0, 24), 5, 60 * 60e3);
  validatePassword(newPassword);
  if (newPassword !== confirmPassword) bad('Passwords do not match.');
  const db = getDb();
  const candidates = await db.collection('accounts').find({ usernameKey: key }).toArray();
  const code = typeof recoveryCode === 'string' && recoveryCode.length <= 128 ? recoveryCode.trim() : '';
  let account = null;
  for (const acc of candidates) {
    if (acc.recoveryHash && verifySecret(code, acc.recoveryHash)) { account = acc; break; }
  }
  if (!candidates.length) verifySecret(code, DUMMY_SECRET_HASH);
  if (!account) bad('Username or recovery code is incorrect.', 400);
  await withTransaction(async (session) => {
    await db.collection('accounts').updateOne({ id: account.id }, { $set: { passwordHash: hashSecret(newPassword) } }, { session });
    await db.collection('auth_sessions').deleteMany({ userId: account.id }, { session });
  });
  clearAuthCookies(res);
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.post('/api/auth/logout', auth, wrap(async (req, res) => {
  await getDb().collection('auth_sessions').deleteOne({ id: req.session.authSessionId });
  clearAuthCookies(res);
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.get('/api/auth/session', auth, wrap(async (req, res) => {
  if (!req.session.csrfToken) await rotateCsrf(req, res);
  return { name: req.session.name, username: req.session.username, isAdmin: Boolean(req.session.isAdmin), blocked: Boolean(req.session.blocked), blockedReason: req.session.blockedReason || '' };
}));
app.get('/api/me', auth, wrap((req) => ({ name: req.session.name, username: req.session.username, isAdmin: Boolean(req.session.isAdmin), blocked: Boolean(req.session.blocked) })));
app.patch('/api/me', auth, wrap(async (req) => {
  const { username, key } = cleanUsername(req.body && req.body.username);
  if (key === ADMIN_USERNAME && !req.session.isAdmin) bad('That username is reserved.', 409);
  const db = getDb();
  try {
    await withTransaction(async (session) => {
      await db.collection('accounts').updateOne(
        { id: req.session.id },
        { $set: { username, usernameKey: key } },
        { session },
      );
      await db.collection('sessions').updateOne(
        { id: req.session.id },
        { $set: { displayName: username } },
        { session },
      );
    });
  } catch (error) {
    if (isDuplicateKey(error)) bad('That username is already taken.', 409);
    throw error;
  }
  return { name: username, username };
}));

app.post('/api/me/password', auth, wrap(async (req) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  const db = getDb();
  const account = await db.collection('accounts').findOne({ id: req.session.id });
  if (typeof currentPassword !== 'string' || !verifySecret(currentPassword, account.passwordHash)) bad('Current password is incorrect.');
  validatePassword(newPassword);
  if (newPassword !== confirmPassword) bad('Passwords do not match.');
  await withTransaction(async (session) => {
    await db.collection('accounts').updateOne({ id: req.session.id }, { $set: { passwordHash: hashSecret(newPassword) } }, { session });
    await db.collection('auth_sessions').deleteMany(
      { userId: req.session.id, id: { $ne: req.session.authSessionId } },
      { session },
    );
  });
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.post('/api/me/recovery-code', auth, wrap(async (req) => {
  const { currentPassword } = req.body || {};
  const db = getDb();
  const account = await db.collection('accounts').findOne({ id: req.session.id });
  if (typeof currentPassword !== 'string' || !verifySecret(currentPassword, account.passwordHash)) bad('Current password is incorrect.');
  const recoveryCode = crypto.randomBytes(24).toString('base64url');
  await db.collection('accounts').updateOne({ id: req.session.id }, { $set: { recoveryHash: hashSecret(recoveryCode) } });
  return { recoveryCode };
}));

function shapeConfession(row, me) {
  const reactionRows = row.reactionRows || [];
  const reactions = Object.fromEntries(REACTIONS.map((type) => [type, reactionRows.filter((reaction) => reaction.type === type).length]));
  const mine = reactionRows.find((reaction) => reaction.sessionId === me);
  let poll = null;
  if (row.poll && Array.isArray(row.poll.options)) {
    const pollVotes = row.pollVoteRows || [];
    const myVote = pollVotes.find((v) => v.sessionId === me);
    poll = {
      question: row.poll.question,
      options: row.poll.options.map((text, idx) => ({
        text,
        votes: pollVotes.filter((v) => v.optionIndex === idx).length,
      })),
      totalVotes: pollVotes.length,
      myVote: myVote ? myVote.optionIndex : null,
    };
  }
  return {
    id: row.id,
    category: row.category,
    body: row.body,
    author: row.author,
    createdAt: row.createdAt,
    editedAt: row.editedAt ?? null,
    sensitive: Boolean(row.sensitive),
    bookmarked: Boolean(row.bookmarkedRows && row.bookmarkedRows.length),
    customCategory: row.customCategory || null,
    poll,
    dailyQuestion: row.dailyQuestionRow ? { id: row.dailyQuestionRow.id, question: row.dailyQuestionRow.question } : null,
    mine: row.sessionId === me,
    reactions,
    total: reactionRows.length,
    comments: row.commentCount || 0,
    myReaction: mine ? mine.type : null,
  };
}

function pageNumber(value) {
  return Math.max(1, Math.min(1000, parseInt(value, 10) || 1));
}

async function list(me, { category, term, sessionId, ids, dailyQuestionId, reactedByMe = false, bookmarkedByMe = false, page = 1, sort = 'newest', singleId } = {}) {
  const db = getDb();
  page = pageNumber(page);
  const match = { status: 'visible' };
  if (category) match.category = category;
  if (term) match.body = { $regex: term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  if (sessionId != null) match.sessionId = sessionId;
  if (dailyQuestionId != null) match.dailyQuestionId = dailyQuestionId;
  if (ids) match.id = { $in: ids };
  if (singleId != null) match.id = singleId;
  if (singleId == null && sessionId == null && !ids) {
    const muted = await db.collection('mutes').find({ sessionId: me }, { projection: { mutedSessionId: 1 } }).toArray();
    if (muted.length) match.sessionId = { $nin: muted.map((m) => m.mutedSessionId) };
  }

  const pipeline = [
    { $match: match },
    {
      $lookup: {
        from: 'reactions',
        let: { confessionId: '$id' },
        pipeline: [{ $match: { $expr: { $eq: ['$confessionId', '$$confessionId'] } } }],
        as: 'reactionRows',
      },
    },
    {
      $lookup: {
        from: 'comments',
        let: { confessionId: '$id' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$confessionId', '$$confessionId'] }, { $eq: ['$status', 'visible'] }] } } },
          { $count: 'count' },
        ],
        as: 'commentRows',
      },
    },
    { $addFields: { total: { $size: '$reactionRows' }, commentCount: { $ifNull: [{ $arrayElemAt: ['$commentRows.count', 0] }, 0] } } },
  ];
  if (reactedByMe) {
    pipeline.push({
      $lookup: {
        from: 'reactions',
        let: { confessionId: '$id' },
        pipeline: [{
          $match: {
            $expr: {
              $and: [
                { $eq: ['$confessionId', '$$confessionId'] },
                { $eq: ['$sessionId', me] },
              ],
            },
          },
        }],
        as: 'myReactionRows',
      },
    });
    pipeline.push({ $addFields: { reactedAt: { $ifNull: [{ $arrayElemAt: ['$myReactionRows.createdAt', 0] }, 0] } } });
  }
  if (bookmarkedByMe) {
    pipeline.push({
      $lookup: {
        from: 'bookmarks',
        let: { confessionId: '$id' },
        pipeline: [{
          $match: {
            $expr: {
              $and: [
                { $eq: ['$confessionId', '$$confessionId'] },
                { $eq: ['$sessionId', me] },
              ],
            },
          },
        }],
        as: 'myBookmarkRows',
      },
    });
    pipeline.push({ $addFields: { bookmarkedAt: { $ifNull: [{ $arrayElemAt: ['$myBookmarkRows.createdAt', 0] }, 0] } } });
  }
  const sortSpec = singleId != null
    ? { id: 1 }
    : reactedByMe
      ? { reactedAt: -1, id: -1 }
      : bookmarkedByMe
        ? { bookmarkedAt: -1, id: -1 }
        : sort === 'discussed'
          ? { commentCount: -1, total: -1, createdAt: -1, id: -1 }
          : sort === 'liked'
            ? { total: -1, createdAt: -1, id: -1 }
            : { createdAt: -1, id: -1 };
  pipeline.push({ $sort: sortSpec });
  if (singleId == null) pipeline.push({ $skip: (page - 1) * PAGE_SIZE }, { $limit: PAGE_SIZE + 1 });
  pipeline.push(
    {
      $lookup: {
        from: 'sessions',
        let: { authorId: '$sessionId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$id', '$$authorId'] } } },
          { $project: { _id: 0, displayName: 1 } },
        ],
        as: 'authorRow',
      },
    },
    { $unwind: '$authorRow' },
    {
      $lookup: {
        from: 'bookmarks',
        let: { confessionId: '$id' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$confessionId', '$$confessionId'] }, { $eq: ['$sessionId', me] }] } } },
          { $project: { _id: 1 } },
        ],
        as: 'bookmarkedRows',
      },
    },
    {
      $lookup: {
        from: 'poll_votes',
        let: { confessionId: '$id' },
        pipeline: [{ $match: { $expr: { $eq: ['$confessionId', '$$confessionId'] } } }],
        as: 'pollVoteRows',
      },
    },
    {
      $lookup: {
        from: 'daily_questions',
        let: { dqId: '$dailyQuestionId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$id', '$$dqId'] } } },
          { $project: { _id: 0, id: 1, question: 1 } },
        ],
        as: 'dqRows',
      },
    },
    { $addFields: { author: '$authorRow.displayName', dailyQuestionRow: { $arrayElemAt: ['$dqRows', 0] } } },
    { $project: { authorRow: 0, commentRows: 0, myReactionRows: 0, myBookmarkRows: 0, dqRows: 0, reactedAt: 0, bookmarkedAt: 0, total: 0 } },
  );
  const rows = await db.collection('confessions').aggregate(pipeline).toArray();
  if (singleId != null) {
    if (!rows[0]) bad('That story is not available.', 404);
    return shapeConfession(rows[0], me);
  }
  return { items: rows.slice(0, PAGE_SIZE).map((row) => shapeConfession(row, me)), hasMore: rows.length > PAGE_SIZE };
}

async function one(me, id) {
  return list(me, { singleId: id });
}

async function categoryExists(slug) {
  return !!(await getDb().collection('categories').findOne({ slug }, { projection: { _id: 1 } }));
}

const PROHIBITED_CATEGORY_RE = /\b(?:sex|sexual|sexually|porn|porno|pornography|nsfw|18\+|adult|xxx|nude|nudes|naked|erotic|erotica|hentai|fetish|bdsm|onlyfans|escort|hookup|prostitut|strip|stripper|milf|incest|kink|kinky|horny|dick|cock|pussy|boobs|tits|cum|orgasm|masturbat|blowjob|handjob|anal|rape|incel)\b/i;

async function resolveCategory(category, customCategory) {
  if (typeof customCategory === 'string' && customCategory.trim()) {
    const label = customCategory.normalize('NFKC').replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
    const len = chars(label);
    if (len < 2 || len > 30) bad('Custom category must be 2 to 30 characters.');
    if (PROHIBITED_CATEGORY_RE.test(label)) bad('That category name is not allowed. Please choose a different topic.', 422);
    if (!/^[a-zA-Z0-9\s&'-]+$/.test(label)) bad('Custom category can only contain letters, numbers, spaces, and hyphens.');
    const existing = await getDb().collection('categories').findOne({ label: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    if (existing) return { category: existing.slug, customCategory: null };
    const slug = 'custom:' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    return { category: slug, customCategory: label };
  }
  if (typeof category !== 'string' || !await categoryExists(category)) bad('Choose a category.');
  return { category, customCategory: null };
}

app.get('/api/confessions', auth, wrap(async (req) => {
  const { sort, category, q, page } = req.query;
  if (category && (typeof category !== 'string' || (!category.startsWith('custom:') && !await categoryExists(category)))) bad('Unknown category.');
  const term = typeof q === 'string' ? q.trim().slice(0, 80) : '';
  const cleanSort = sort === 'liked' || sort === 'discussed' ? sort : 'newest';
  return list(req.session.id, { category, term, sort: cleanSort, page });
}));
app.get('/api/confessions/:id', auth, wrap((req) => one(req.session.id, pid(req))));
app.get('/api/confessions/:id/related', auth, wrap(async (req) => {
  const id = pid(req);
  const current = await one(req.session.id, id);
  const db = getDb();
  const muted = await db.collection('mutes').find({ sessionId: req.session.id }, { projection: { mutedSessionId: 1 } }).toArray();
  const match = { status: 'visible', category: current.category, id: { $ne: id } };
  if (muted.length) match.sessionId = { $nin: muted.map((m) => m.mutedSessionId) };
  const rows = await db.collection('confessions').aggregate([
    { $match: match },
    { $sort: { createdAt: -1, id: -1 } },
    { $limit: 3 },
    {
      $lookup: {
        from: 'sessions',
        let: { authorId: '$sessionId' },
        pipeline: [{ $match: { $expr: { $eq: ['$id', '$$authorId'] } } }, { $project: { _id: 0, displayName: 1 } }],
        as: 'authorRow',
      },
    },
    { $unwind: '$authorRow' },
    { $project: { _id: 0, id: 1, category: 1, body: 1, sensitive: 1, createdAt: 1, author: '$authorRow.displayName' } },
  ]).toArray();
  return {
    items: rows.map((r) => ({
      id: r.id,
      category: r.category,
      author: r.author,
      createdAt: r.createdAt,
      sensitive: Boolean(r.sensitive),
      snippet: r.sensitive ? 'Sensitive confession — open to read.' : ([...r.body].length > 130 ? [...r.body].slice(0, 130).join('') + '…' : r.body),
    })),
  };
}));

function cleanPoll(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const qRaw = typeof raw.question === 'string' ? raw.question.trim() : '';
  const optsRaw = Array.isArray(raw.options) ? raw.options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean) : [];
  if (!qRaw && !optsRaw.length) return null;
  const question = cleanText(qRaw, 3, 120, 'Poll question');
  if (optsRaw.length < 2 || optsRaw.length > 4) bad('A poll needs 2 to 4 options.');
  const options = optsRaw.map((o, i) => cleanText(o, 1, 60, `Poll option ${i + 1}`));
  return { question, options };
}

const DEFAULT_NOTIF_PREFS = { reactions: true, comments: true, replies: true, commentLikes: true, dailyQuestion: true };
const PREF_KEY_BY_TYPE = {
  reaction: 'reactions',
  comment: 'comments',
  reply: 'replies',
  comment_like: 'commentLikes',
  daily_question: 'dailyQuestion',
};
const REACTION_EMOJI = { love: '🫶', support: '🫂', feel_you: '✨', haha: '😂', heartbroken: '😔', really: '🙄' };

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}
function cleanDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) bad('Enter a valid date (YYYY-MM-DD).');
  const d = new Date(v.trim() + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v.trim()) bad('Enter a valid calendar date.');
  return v.trim();
}

async function createNotification({ userId, actorSessionId, type, confessionId, commentId = null, reactionType = null, snippet = '', dedupeKey }) {
  if (!userId || userId === actorSessionId) return;
  const db = getDb();
  const [muted, account] = await Promise.all([
    db.collection('mutes').findOne({ sessionId: userId, mutedSessionId: actorSessionId }, { projection: { _id: 1 } }),
    db.collection('accounts').findOne({ id: userId }, { projection: { notificationPrefs: 1 } }),
  ]);
  if (muted) return;
  const prefs = { ...DEFAULT_NOTIF_PREFS, ...(account && account.notificationPrefs) };
  const prefKey = PREF_KEY_BY_TYPE[type];
  if (prefKey && prefs[prefKey] === false) return;
  const id = await nextId('notifications');
  const doc = {
    id,
    userId,
    actorSessionId,
    type,
    confessionId,
    commentId,
    reactionType,
    snippet: [...String(snippet || '')].slice(0, 90).join(''),
    read: false,
    createdAt: now(),
    ...(dedupeKey ? { dedupeKey } : {}),
  };
  try {
    if (dedupeKey) {
      await db.collection('notifications').updateOne(
        { userId, dedupeKey },
        { $setOnInsert: doc },
        { upsert: true },
      );
    } else {
      await db.collection('notifications').insertOne(doc);
    }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
}

async function enrichDailyQuestion(q, me) {
  if (!q) return null;
  const db = getDb();
  const [responseCount, mine] = await Promise.all([
    db.collection('confessions').countDocuments({ dailyQuestionId: q.id, status: 'visible' }),
    db.collection('confessions').findOne({ dailyQuestionId: q.id, sessionId: me, status: 'visible' }, { projection: { _id: 0, id: 1 } }),
  ]);
  return {
    id: q.id,
    question: q.question,
    description: q.description || '',
    scheduledDate: q.scheduledDate,
    active: Boolean(q.active),
    responseCount,
    answeredByMe: Boolean(mine),
    myConfessionId: mine ? mine.id : null,
  };
}

app.get('/api/daily-question/today', auth, wrap(async (req) => {
  const db = getDb();
  const today = todayIso();
  let q = await db.collection('daily_questions').findOne({ active: true, scheduledDate: today });
  if (!q) {
    q = await db.collection('daily_questions').find({ active: true, scheduledDate: { $lte: today } }).sort({ scheduledDate: -1, id: -1 }).limit(1).next();
  }
  return { question: await enrichDailyQuestion(q, req.session.id) };
}));

app.get('/api/daily-question/history', auth, wrap(async (req) => {
  const db = getDb();
  const page = pageNumber(req.query.page);
  const today = todayIso();
  let current = await db.collection('daily_questions').findOne({ active: true, scheduledDate: today });
  if (!current) {
    current = await db.collection('daily_questions').find({ active: true, scheduledDate: { $lte: today } }).sort({ scheduledDate: -1, id: -1 }).limit(1).next();
  }
  const query = { scheduledDate: { $lte: today }, ...(current ? { id: { $ne: current.id } } : {}) };
  const rows = await db.collection('daily_questions').find(query).sort({ scheduledDate: -1, id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE + 1).toArray();
  const items = await Promise.all(rows.slice(0, PAGE_SIZE).map((r) => enrichDailyQuestion(r, req.session.id)));
  return { items, hasMore: rows.length > PAGE_SIZE };
}));

app.get('/api/daily-questions/:id/responses', auth, wrap(async (req) => {
  const id = pid(req);
  const q = await getDb().collection('daily_questions').findOne({ id });
  if (!q) bad('Daily question not found.', 404);
  const [question, stories] = await Promise.all([
    enrichDailyQuestion(q, req.session.id),
    list(req.session.id, { dailyQuestionId: id, page: req.query.page, sort: 'newest' }),
  ]);
  return { question, ...stories };
}));

app.post('/api/confessions', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('post:' + req.session.id, 10, 15 * 60e3);
  const body = cleanText(req.body && req.body.body, 10, 100000, 'Your confession');
  const { category, customCategory } = await resolveCategory(req.body && req.body.category, req.body && req.body.customCategory);
  const sensitive = Boolean(req.body && req.body.sensitive);
  const poll = cleanPoll(req.body && req.body.poll);
  let dailyQuestionId = null;
  if (req.body && req.body.dailyQuestionId != null) {
    const dqId = Number(req.body.dailyQuestionId);
    if (!Number.isInteger(dqId) || dqId < 1) bad('Invalid daily question.');
    const dq = await getDb().collection('daily_questions').findOne({ id: dqId, active: true, scheduledDate: { $lte: todayIso() } });
    if (!dq) bad('This daily question is no longer active.', 404);
    const existing = await getDb().collection('confessions').findOne(
      { dailyQuestionId: dqId, sessionId: req.session.id, status: 'visible' },
      { projection: { id: 1 } },
    );
    if (existing) bad('You have already answered this daily question.', 409);
    dailyQuestionId = dqId;
  }
  const id = await nextId('confessions');
  await getDb().collection('confessions').insertOne({
    id, sessionId: req.session.id, category, ...(customCategory ? { customCategory } : {}), body, sensitive, ...(poll ? { poll } : {}), ...(dailyQuestionId ? { dailyQuestionId } : {}), createdAt: now(), editedAt: null, status: 'visible',
  });
  return one(req.session.id, id);
}));

async function ownConfession(req) {
  const id = pid(req);
  const row = await getDb().collection('confessions').findOne({ id, status: 'visible' }, { projection: { sessionId: 1 } });
  if (!row) bad('That story is not available.', 404);
  if (row.sessionId !== req.session.id) bad('You can only change your own confessions.', 403);
  return id;
}
app.put('/api/confessions/:id', auth, wrap(async (req) => {
  requireNotBlocked(req);
  const id = await ownConfession(req);
  const body = cleanText(req.body && req.body.body, 10, 100000, 'Your confession');
  const { category, customCategory } = await resolveCategory(req.body && req.body.category, req.body && req.body.customCategory);
  const sensitive = Boolean(req.body && req.body.sensitive);
  await getDb().collection('confessions').updateOne({ id }, { $set: { body, category, customCategory: customCategory || null, sensitive, editedAt: now() } });
  return one(req.session.id, id);
}));
app.delete('/api/confessions/:id', auth, wrap(async (req) => {
  const id = await ownConfession(req);
  const db = getDb();
  const commentIds = (await db.collection('comments').find({ confessionId: id }, { projection: { id: 1 } }).toArray()).map((c) => c.id);
  await withTransaction(async (session) => {
    await db.collection('confessions').deleteOne({ id }, { session });
    await db.collection('comments').deleteMany({ confessionId: id }, { session });
    if (commentIds.length) await db.collection('comment_reactions').deleteMany({ commentId: { $in: commentIds } }, { session });
    await db.collection('reactions').deleteMany({ confessionId: id }, { session });
    await db.collection('bookmarks').deleteMany({ confessionId: id }, { session });
    await db.collection('poll_votes').deleteMany({ confessionId: id }, { session });
    await db.collection('notifications').deleteMany({ confessionId: id }, { session });
  });
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.put('/api/confessions/:id/poll', auth, wrap(async (req) => {
  requireNotBlocked(req);
  const id = pid(req);
  const optionIndex = Number(req.body && req.body.optionIndex);
  const confession = await getDb().collection('confessions').findOne({ id, status: 'visible' }, { projection: { poll: 1 } });
  if (!confession || !confession.poll) bad('Poll not found.', 404);
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= confession.poll.options.length) bad('Invalid poll option.');
  await getDb().collection('poll_votes').updateOne(
    { confessionId: id, sessionId: req.session.id },
    { $set: { optionIndex, createdAt: now() } },
    { upsert: true },
  );
  return one(req.session.id, id);
}));

app.post('/api/confessions/:id/mute', auth, wrap(async (req) => {
  const id = pid(req);
  const confession = await getDb().collection('confessions').findOne({ id, status: 'visible' }, { projection: { sessionId: 1 } });
  if (!confession) bad('That story is not available.', 404);
  if (confession.sessionId === req.session.id) bad('You cannot mute yourself.');
  await getDb().collection('mutes').updateOne(
    { sessionId: req.session.id, mutedSessionId: confession.sessionId },
    { $setOnInsert: { sessionId: req.session.id, mutedSessionId: confession.sessionId, createdAt: now() } },
    { upsert: true },
  );
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.put('/api/confessions/:id/bookmark', auth, wrap(async (req) => {
  const id = pid(req);
  await one(req.session.id, id);
  await getDb().collection('bookmarks').updateOne(
    { confessionId: id, sessionId: req.session.id },
    { $setOnInsert: { confessionId: id, sessionId: req.session.id, createdAt: now() } },
    { upsert: true },
  );
  return one(req.session.id, id);
}));
app.delete('/api/confessions/:id/bookmark', auth, wrap(async (req) => {
  const id = pid(req);
  await one(req.session.id, id);
  await getDb().collection('bookmarks').deleteOne({ confessionId: id, sessionId: req.session.id });
  return one(req.session.id, id);
}));

app.put('/api/confessions/:id/reaction', auth, wrap(async (req) => {
  requireNotBlocked(req);
  const id = pid(req);
  const type = req.body && req.body.type;
  if (!REACTIONS.includes(type)) bad('Unknown reaction.');
  const confession = await getDb().collection('confessions').findOne({ id, status: 'visible' }, { projection: { sessionId: 1, body: 1, dailyQuestionId: 1 } });
  if (!confession) bad('That story is not available.', 404);
  const reaction = { confessionId: id, sessionId: req.session.id, type, createdAt: now() };
  try {
    await getDb().collection('reactions').updateOne(
      { confessionId: id, sessionId: req.session.id },
      { $set: { type }, $setOnInsert: { createdAt: reaction.createdAt } },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    await getDb().collection('reactions').updateOne({ confessionId: id, sessionId: req.session.id }, { $set: { type } });
  }
  await createNotification({
    userId: confession.sessionId,
    actorSessionId: req.session.id,
    type: confession.dailyQuestionId ? 'daily_question' : 'reaction',
    confessionId: id,
    reactionType: type,
    snippet: confession.body,
    dedupeKey: `react:${id}:${req.session.id}:${type}`,
  });
  return one(req.session.id, id);
}));
app.delete('/api/confessions/:id/reaction', auth, wrap(async (req) => {
  const id = pid(req);
  await one(req.session.id, id);
  await getDb().collection('reactions').deleteOne({ confessionId: id, sessionId: req.session.id });
  return one(req.session.id, id);
}));

function shapeComment(row, me) {
  const likeRows = row.likeRows || [];
  return {
    id: row.id,
    confessionId: row.confessionId,
    parentId: row.parentId ?? null,
    body: row.body,
    author: row.author,
    mentions: Array.isArray(row.mentions) ? row.mentions : [],
    createdAt: row.createdAt,
    mine: row.sessionId === me,
    likes: likeRows.length,
    myLike: likeRows.some((r) => r.sessionId === me),
  };
}
async function commentsWithAuthors(query, sort = { createdAt: 1, id: 1 }) {
  return getDb().collection('comments').aggregate([
    { $match: query },
    {
      $lookup: {
        from: 'comment_reactions',
        let: { commentId: '$id' },
        pipeline: [{ $match: { $expr: { $eq: ['$commentId', '$$commentId'] } } }],
        as: 'likeRows',
      },
    },
    { $addFields: { likeCount: { $size: '$likeRows' } } },
    { $sort: sort },
    {
      $lookup: {
        from: 'sessions',
        let: { authorId: '$sessionId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$id', '$$authorId'] } } },
          { $project: { _id: 0, displayName: 1 } },
        ],
        as: 'authorRow',
      },
    },
    { $unwind: '$authorRow' },
    { $addFields: { author: '$authorRow.displayName' } },
    { $project: { authorRow: 0, likeCount: 0 } },
  ]).toArray();
}
app.get('/api/confessions/:id/comments', auth, wrap(async (req) => {
  const id = pid(req);
  await one(req.session.id, id);
  const sort = req.query.sort === 'top' ? { likeCount: -1, createdAt: 1, id: 1 } : { createdAt: 1, id: 1 };
  const rows = await commentsWithAuthors({ confessionId: id, status: 'visible' }, sort);
  return { items: rows.map((row) => shapeComment(row, req.session.id)) };
}));
app.post('/api/confessions/:id/comments', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('comment:' + req.session.id, 20, 5 * 60e3);
  const id = pid(req);
  const db = getDb();
  const confession = await db.collection('confessions').findOne({ id, status: 'visible' }, { projection: { sessionId: 1, body: 1, dailyQuestionId: 1 } });
  if (!confession) bad('That story is not available.', 404);
  const body = cleanText(req.body && req.body.body, 1, 500, 'Your comment');
  let parentId = null;
  let parentAuthorId = null;
  if (req.body.parentId != null) {
    const parent = await db.collection('comments').findOne(
      { id: Number(req.body.parentId), confessionId: id, status: 'visible' },
      { projection: { id: 1, parentId: 1, sessionId: 1 } },
    );
    if (!parent) bad('The comment you are replying to is gone.', 404);
    parentId = parent.parentId || parent.id;
    parentAuthorId = parent.sessionId;
  }
  const hasAt = body.includes('@');
  let mentionedAccounts = [];
  if (hasAt) {
    const simpleMentions = [...new Set((body.match(/@([a-zA-Z0-9_.-]{2,30})/g) || []).map((m) => m.slice(1).toLowerCase()))];
    const afterAt = [...new Set((body.match(/@([^\n@]{2,30})/g) || []).flatMap((m) => {
      const s = m.slice(1).trim();
      const words = s.split(/\s+/);
      const cands = [];
      for (let i = 1; i <= Math.min(3, words.length); i++) cands.push(words.slice(0, i).join(' ').toLowerCase());
      return cands;
    }))];
    const candidates = [...new Set([...simpleMentions, ...afterAt])];
    if (candidates.length) {
      mentionedAccounts = await db.collection('accounts').find({ usernameKey: { $in: candidates } }, { projection: { id: 1, username: 1, usernameKey: 1 } }).toArray();
    }
  }
  const mentions = mentionedAccounts.map((a) => a.username);
  const commentId = await nextId('comments');
  const createdAt = now();
  await db.collection('comments').insertOne({
    id: commentId,
    confessionId: id,
    sessionId: req.session.id,
    parentId,
    body,
    mentions,
    createdAt,
    status: 'visible',
  });
  for (const acc of mentionedAccounts) {
    await createNotification({
      userId: acc.id,
      actorSessionId: req.session.id,
      type: 'mention',
      confessionId: id,
      commentId,
      snippet: body,
      dedupeKey: `mention:${commentId}:${acc.id}`,
    });
  }
  if (parentId && parentAuthorId) {
    await createNotification({
      userId: parentAuthorId,
      actorSessionId: req.session.id,
      type: 'reply',
      confessionId: id,
      commentId,
      snippet: body,
      dedupeKey: `reply:${commentId}:${parentAuthorId}`,
    });
  }
  if (confession.sessionId !== parentAuthorId) {
    await createNotification({
      userId: confession.sessionId,
      actorSessionId: req.session.id,
      type: confession.dailyQuestionId ? 'daily_question' : 'comment',
      confessionId: id,
      commentId,
      snippet: body,
      dedupeKey: `comment:${commentId}:${confession.sessionId}`,
    });
  }
  const row = await commentsWithAuthors({ id: commentId });
  return shapeComment(row[0], req.session.id);
}));
app.delete('/api/comments/:id', auth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const comments = db.collection('comments');
  const row = await comments.findOne({ id }, { projection: { sessionId: 1 } });
  if (!row) bad('Comment not found.', 404);
  if (row.sessionId !== req.session.id) bad('You can only delete your own comments.', 403);
  const removedIds = (await comments.find({ $or: [{ id }, { parentId: id }] }, { projection: { id: 1 } }).toArray()).map((c) => c.id);
  await comments.deleteMany({ $or: [{ id }, { parentId: id }] });
  if (removedIds.length) {
    await db.collection('comment_reactions').deleteMany({ commentId: { $in: removedIds } });
    await db.collection('notifications').deleteMany({ commentId: { $in: removedIds } });
  }
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));
app.put('/api/comments/:id/like', auth, wrap(async (req) => {
  requireNotBlocked(req);
  const id = pid(req);
  const db = getDb();
  const comment = await db.collection('comments').findOne({ id, status: 'visible' }, { projection: { id: 1, sessionId: 1, confessionId: 1, body: 1 } });
  if (!comment) bad('Comment not found.', 404);
  await db.collection('comment_reactions').updateOne(
    { commentId: id, sessionId: req.session.id },
    { $setOnInsert: { commentId: id, sessionId: req.session.id, createdAt: now() } },
    { upsert: true },
  );
  await createNotification({
    userId: comment.sessionId,
    actorSessionId: req.session.id,
    type: 'comment_like',
    confessionId: comment.confessionId,
    commentId: id,
    snippet: comment.body,
    dedupeKey: `clike:${id}:${req.session.id}`,
  });
  const rows = await commentsWithAuthors({ id });
  return shapeComment(rows[0], req.session.id);
}));
app.delete('/api/comments/:id/like', auth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const comment = await db.collection('comments').findOne({ id, status: 'visible' }, { projection: { id: 1 } });
  if (!comment) bad('Comment not found.', 404);
  await db.collection('comment_reactions').deleteOne({ commentId: id, sessionId: req.session.id });
  const rows = await commentsWithAuthors({ id });
  return shapeComment(rows[0], req.session.id);
}));

app.get('/api/me/confessions', auth, wrap((req) =>
  list(req.session.id, { sessionId: req.session.id, page: req.query.page })));
app.get('/api/me/reactions', auth, wrap(async (req) => {
  const page = pageNumber(req.query.page);
  const reactions = await getDb().collection('reactions').aggregate([
    { $match: { sessionId: req.session.id } },
    {
      $lookup: {
        from: 'confessions',
        let: { confessionId: '$confessionId' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$id', '$$confessionId'] }, { $eq: ['$status', 'visible'] }] } } },
          { $project: { _id: 0, id: 1 } },
        ],
        as: 'confession',
      },
    },
    { $unwind: '$confession' },
    { $sort: { createdAt: -1, confessionId: -1 } },
    { $skip: (page - 1) * PAGE_SIZE },
    { $limit: PAGE_SIZE + 1 },
  ]).toArray();
  const result = await list(req.session.id, {
    ids: reactions.slice(0, PAGE_SIZE).map((reaction) => reaction.confessionId),
    reactedByMe: true,
    page: 1,
  });
  return { ...result, hasMore: reactions.length > PAGE_SIZE };
}));
app.get('/api/me/comments', auth, wrap(async (req) => {
  const page = pageNumber(req.query.page);
  const db = getDb();
  const rows = await db.collection('comments').aggregate([
    { $match: { sessionId: req.session.id, status: 'visible' } },
    { $sort: { createdAt: -1, id: -1 } },
    {
      $lookup: {
        from: 'confessions',
        let: { confessionId: '$confessionId' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$id', '$$confessionId'] }, { $eq: ['$status', 'visible'] }] } } },
          { $project: { _id: 0, body: 1 } },
        ],
        as: 'confession',
      },
    },
    { $unwind: '$confession' },
    { $skip: (page - 1) * PAGE_SIZE },
    { $limit: PAGE_SIZE + 1 },
  ]).toArray();
  return {
    items: rows.slice(0, PAGE_SIZE).map((row) => ({
      id: row.id,
      confessionId: row.confessionId,
      body: row.body,
      createdAt: row.createdAt,
      confessionSnippet: [...row.confession.body].slice(0, 90).join(''),
    })),
    hasMore: rows.length > PAGE_SIZE,
  };
}));

app.get('/api/me/bookmarks', auth, wrap(async (req) => {
  const page = pageNumber(req.query.page);
  const bookmarks = await getDb().collection('bookmarks').aggregate([
    { $match: { sessionId: req.session.id } },
    {
      $lookup: {
        from: 'confessions',
        let: { confessionId: '$confessionId' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$id', '$$confessionId'] }, { $eq: ['$status', 'visible'] }] } } },
          { $project: { _id: 0, id: 1 } },
        ],
        as: 'confession',
      },
    },
    { $unwind: '$confession' },
    { $sort: { createdAt: -1, confessionId: -1 } },
    { $skip: (page - 1) * PAGE_SIZE },
    { $limit: PAGE_SIZE + 1 },
  ]).toArray();
  const result = await list(req.session.id, {
    ids: bookmarks.slice(0, PAGE_SIZE).map((b) => b.confessionId),
    bookmarkedByMe: true,
    page: 1,
  });
  return { ...result, hasMore: bookmarks.length > PAGE_SIZE };
}));

app.get('/api/me/notifications', auth, wrap(async (req) => {
  const db = getDb();
  const me = req.session.id;
  const account = await db.collection('accounts').findOne({ id: me }, { projection: { activitySeenAt: 1, createdAt: 1 } });
  const since = (account && (account.activitySeenAt || account.createdAt)) || 0;
  const confessionIds = (await db.collection('confessions').find({ sessionId: me, status: 'visible' }, { projection: { id: 1 } }).toArray()).map((c) => c.id);
  if (!confessionIds.length) return { unread: 0 };
  const [newReactions, newComments] = await Promise.all([
    db.collection('reactions').countDocuments({ confessionId: { $in: confessionIds }, sessionId: { $ne: me }, createdAt: { $gt: since } }),
    db.collection('comments').countDocuments({ confessionId: { $in: confessionIds }, sessionId: { $ne: me }, status: 'visible', createdAt: { $gt: since } }),
  ]);
  return { unread: newReactions + newComments };
}));
app.post('/api/me/notifications/read', auth, wrap(async (req) => {
  await getDb().collection('accounts').updateOne({ id: req.session.id }, { $set: { activitySeenAt: now() } });
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.get('/api/me/mutes', auth, wrap(async (req) => {
  const rows = await getDb().collection('mutes').aggregate([
    { $match: { sessionId: req.session.id } },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: 'sessions',
        let: { mutedId: '$mutedSessionId' },
        pipeline: [{ $match: { $expr: { $eq: ['$id', '$$mutedId'] } } }, { $project: { _id: 0, displayName: 1 } }],
        as: 'authorRow',
      },
    },
    { $unwind: '$authorRow' },
    { $project: { _id: 0, id: '$mutedSessionId', author: '$authorRow.displayName', createdAt: 1 } },
  ]).toArray();
  return { items: rows };
}));
app.delete('/api/me/mutes/:mutedId', auth, wrap(async (req) => {
  const mutedId = Number(req.params.mutedId);
  if (!Number.isInteger(mutedId) || mutedId < 1) bad('Invalid mute target.');
  await getDb().collection('mutes').deleteOne({ sessionId: req.session.id, mutedSessionId: mutedId });
  return { ok: true };
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.get('/api/me/activity-summary', auth, wrap(async (req) => {
  const db = getDb();
  const me = req.session.id;
  const [confessions, confessionIds, published, receivedReactions, receivedComments, ownComments, ownReactions] = await Promise.all([
    db.collection('confessions').countDocuments({ sessionId: me, status: 'visible' }),
    db.collection('confessions').find({ sessionId: me, status: 'visible' }, { projection: { id: 1 } }).toArray(),
    db.collection('confessions').find({ sessionId: me, status: 'visible' }).sort({ createdAt: -1 }).limit(6).toArray(),
    db.collection('confessions').aggregate([
      { $match: { sessionId: me, status: 'visible' } },
      { $lookup: { from: 'reactions', let: { id: '$id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$confessionId', '$$id'] }, { $ne: ['$sessionId', me] }] } } }], as: 'events' } },
      { $unwind: '$events' },
      { $project: { _id: 0, type: { $literal: 'received_reaction' }, confessionId: '$id', body: '$body', createdAt: '$events.createdAt', reactionType: '$events.type' } },
      { $sort: { createdAt: -1 } },
      { $limit: 6 },
    ]).toArray(),
    db.collection('confessions').aggregate([
      { $match: { sessionId: me, status: 'visible' } },
      { $lookup: { from: 'comments', let: { id: '$id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$confessionId', '$$id'] }, { $ne: ['$sessionId', me] }, { $eq: ['$status', 'visible'] }] } } }], as: 'events' } },
      { $unwind: '$events' },
      { $project: { _id: 0, type: { $literal: 'received_comment' }, confessionId: '$id', body: '$events.body', createdAt: '$events.createdAt' } },
      { $sort: { createdAt: -1 } },
      { $limit: 6 },
    ]).toArray(),
    db.collection('comments').aggregate([
      { $match: { sessionId: me, status: 'visible' } },
      { $lookup: { from: 'confessions', let: { id: '$confessionId' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$id', '$$id'] }, { $eq: ['$status', 'visible'] }] } } }, { $project: { _id: 0, body: 1 } }], as: 'confession' } },
      { $unwind: '$confession' },
      { $project: { _id: 0, type: { $literal: 'commented' }, confessionId: '$confessionId', body: '$body', createdAt: '$createdAt' } },
      { $sort: { createdAt: -1 } },
      { $limit: 6 },
    ]).toArray(),
    db.collection('reactions').aggregate([
      { $match: { sessionId: me } },
      { $lookup: { from: 'confessions', let: { id: '$confessionId' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$id', '$$id'] }, { $eq: ['$status', 'visible'] }] } } }, { $project: { _id: 0, body: 1 } }], as: 'confession' } },
      { $unwind: '$confession' },
      { $project: { _id: 0, type: { $literal: 'reacted' }, confessionId: '$confessionId', body: '$confession.body', createdAt: '$createdAt', reactionType: '$type' } },
      { $sort: { createdAt: -1 } },
      { $limit: 6 },
    ]).toArray(),
  ]);
  const receivedReactionCount = confessionIds.length
    ? await db.collection('reactions').countDocuments({ confessionId: { $in: confessionIds.map((item) => item.id) }, sessionId: { $ne: me } })
    : 0;
  const receivedCommentCount = confessionIds.length
    ? await db.collection('comments').countDocuments({ confessionId: { $in: confessionIds.map((item) => item.id) }, sessionId: { $ne: me }, status: 'visible' })
    : 0;
  const recent = [
    ...published.map((row) => ({ type: 'published', confessionId: row.id, body: row.body, createdAt: row.createdAt, reactionType: null })),
    ...receivedReactions,
    ...receivedComments,
    ...ownComments.map((row) => ({ type: 'commented', confessionId: row.confessionId, body: row.body, createdAt: row.createdAt, reactionType: null })),
    ...ownReactions,
  ].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  return {
    stats: { confessions, reactionsReceived: receivedReactionCount, commentsReceived: receivedCommentCount },
    recent,
  };
}));

function notificationMessage(n) {
  if (n.type === 'reaction') {
    const em = REACTION_EMOJI[n.reactionType] || '❤️';
    return `Someone reacted to your confession ${em}`;
  }
  if (n.type === 'daily_question') {
    if (n.reactionType) return `Someone reacted to your Question of the Day story ${REACTION_EMOJI[n.reactionType] || '❤️'}`;
    return 'Someone commented on your Question of the Day story.';
  }
  if (n.type === 'comment') return 'Someone left a comment on your story.';
  if (n.type === 'reply') return 'Someone replied to your comment.';
  if (n.type === 'comment_like') return 'Someone appreciated your comment.';
  if (n.type === 'mention') return 'Someone mentioned you in a comment.';
  return 'Someone interacted with your story.';
}

async function visibleNotificationMatch(db, me, extra = {}) {
  const muted = await db.collection('mutes').find({ sessionId: me }, { projection: { mutedSessionId: 1 } }).toArray();
  const match = { userId: me, ...extra };
  if (muted.length) match.actorSessionId = { $nin: muted.map((m) => m.mutedSessionId) };
  return match;
}

function notificationVisibilityPipeline(match) {
  return [
    { $match: match },
    {
      $lookup: {
        from: 'confessions',
        let: { cid: '$confessionId' },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$id', '$$cid'] }, { $eq: ['$status', 'visible'] }] } } }, { $project: { _id: 0, id: 1 } }],
        as: 'confRow',
      },
    },
    { $match: { 'confRow.0': { $exists: true } } },
    {
      $lookup: {
        from: 'comments',
        let: { cmId: '$commentId' },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$id', '$$cmId'] }, { $eq: ['$status', 'visible'] }] } } }, { $project: { _id: 0, id: 1 } }],
        as: 'cmRow',
      },
    },
    { $match: { $or: [{ commentId: null }, { 'cmRow.0': { $exists: true } }] } },
  ];
}

app.get('/api/notifications', auth, wrap(async (req) => {
  const db = getDb();
  const me = req.session.id;
  const page = pageNumber(req.query.page);
  const filter = req.query.filter === 'unread' ? 'unread' : req.query.filter === 'read' ? 'read' : 'all';
  const extra = filter === 'unread' ? { read: false } : filter === 'read' ? { read: true } : {};
  const match = await visibleNotificationMatch(db, me, extra);
  const unreadMatch = await visibleNotificationMatch(db, me, { read: false });

  const [rows, unreadRes] = await Promise.all([
    db.collection('notifications').aggregate([
      ...notificationVisibilityPipeline(match),
      { $sort: { createdAt: -1, id: -1 } },
      { $skip: (page - 1) * PAGE_SIZE },
      { $limit: PAGE_SIZE + 1 },
      { $project: { _id: 0, id: 1, type: 1, confessionId: 1, commentId: 1, reactionType: 1, snippet: 1, read: 1, createdAt: 1 } },
    ]).toArray(),
    db.collection('notifications').aggregate([
      ...notificationVisibilityPipeline(unreadMatch),
      { $count: 'count' },
    ]).toArray(),
  ]);

  const items = rows.slice(0, PAGE_SIZE).map((r) => ({
    id: r.id,
    type: r.type,
    confessionId: r.confessionId,
    commentId: r.commentId ?? null,
    reactionType: r.reactionType ?? null,
    message: notificationMessage(r),
    snippet: r.snippet || '',
    read: Boolean(r.read),
    createdAt: r.createdAt,
  }));
  return { items, hasMore: rows.length > PAGE_SIZE, unreadCount: (unreadRes[0] && unreadRes[0].count) || 0 };
}));

app.get('/api/notifications/unread-count', auth, wrap(async (req) => {
  const db = getDb();
  const match = await visibleNotificationMatch(db, req.session.id, { read: false });
  const res = await db.collection('notifications').aggregate([
    ...notificationVisibilityPipeline(match),
    { $count: 'count' },
  ]).toArray();
  return { unread: (res[0] && res[0].count) || 0 };
}));

app.patch('/api/notifications/:id/read', auth, wrap(async (req) => {
  const id = pid(req);
  const res = await getDb().collection('notifications').findOneAndUpdate(
    { id, userId: req.session.id },
    { $set: { read: true } },
    { returnDocument: 'after' },
  );
  if (!res) bad('Notification not found.', 404);
  return { ok: true };
}));

app.post('/api/notifications/read-all', auth, wrap(async (req) => {
  await getDb().collection('notifications').updateMany(
    { userId: req.session.id, read: false },
    { $set: { read: true } },
  );
  return { ok: true };
}));

app.get('/api/me/notification-prefs', auth, wrap(async (req) => {
  const account = await getDb().collection('accounts').findOne({ id: req.session.id }, { projection: { notificationPrefs: 1 } });
  return { prefs: { ...DEFAULT_NOTIF_PREFS, ...(account && account.notificationPrefs) } };
}));

app.put('/api/me/notification-prefs', auth, wrap(async (req) => {
  const body = req.body || {};
  const prefs = {
    reactions: body.reactions !== false,
    comments: body.comments !== false,
    replies: body.replies !== false,
    commentLikes: body.commentLikes !== false,
    dailyQuestion: body.dailyQuestion !== false,
  };
  await getDb().collection('accounts').updateOne({ id: req.session.id }, { $set: { notificationPrefs: prefs } });
  return { prefs };
}));

app.post('/api/reports', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('report:' + req.session.id, 10, 15 * 60e3);
  const { targetType, targetId, reason } = req.body || {};
  if (!['confession', 'comment', 'dilemma', 'dilemma_comment'].includes(targetType)) bad('Unknown report target.');
  if (!REPORT_REASONS.includes(reason)) bad('Choose a reason for the report.');
  const id = Number(targetId);
  if (!Number.isInteger(id) || id < 1) bad('That content is no longer available.', 404);
  const details = req.body.details ? String(req.body.details).replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, 300) : null;

  if (targetType === 'dilemma' || targetType === 'dilemma_comment') {
    const db = getDb();
    let dilemmaId = id;
    let commentId = null;
    if (targetType === 'dilemma') {
      const exists = await db.collection('dilemmas').findOne({ id, status: 'visible' }, { projection: { _id: 1 } });
      if (!exists) bad('That dilemma is no longer available.', 404);
    } else {
      const cm = await db.collection('dilemma_comments').findOne({ id, status: 'visible' }, { projection: { _id: 0, dilemmaId: 1 } });
      if (!cm) bad('That comment is no longer available.', 404);
      dilemmaId = cm.dilemmaId;
      commentId = id;
    }
    try {
      const repId = await nextId('dilemma_reports');
      await db.collection('dilemma_reports').updateOne(
        { targetType, dilemmaId, commentId, reporterId: req.session.id },
        { $setOnInsert: { id: repId, reason, details: details || null, status: 'open', createdAt: now() } },
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
    return { ok: true };
  }

  const targetCollection = targetType === 'confession' ? 'confessions' : 'comments';
  const exists = await getDb().collection(targetCollection).findOne({ id, status: 'visible' }, { projection: { _id: 1 } });
  if (!exists) bad('That content is no longer available.', 404);
  try {
    await getDb().collection('reports').updateOne(
      { targetType, targetId: id, reporterId: req.session.id },
      { $setOnInsert: { reason, details: details || null, status: 'open', createdAt: now() } },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  return { ok: true };
}));

app.post('/api/feedback', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('feedback:' + req.session.id, 5, 3600e3);
  const body = req.body || {};
  const cleanOpt = (v, max, label) => (typeof v === 'string' && v.trim() ? cleanText(v, 1, max, label) : '');
  const liked = cleanOpt(body.liked, 1000, 'What you liked');
  const improvements = cleanOpt(body.improvements, 1000, 'Suggested improvements');
  const featureRequests = cleanOpt(body.featureRequests, 1000, 'Feature requests');
  const bugs = cleanOpt(body.bugs, 1000, 'Problems or bugs');
  const experience = ['great', 'good', 'okay', 'poor'].includes(body.experience) ? body.experience : '';
  if (!liked && !improvements && !featureRequests && !bugs && !experience) {
    bad('Please share at least one piece of feedback before submitting.');
  }
  const id = await nextId('feedback');
  const doc = {
    id,
    userId: req.session.id,
    liked,
    improvements,
    featureRequests,
    bugs,
    experience,
    status: 'new',
    createdAt: now(),
  };
  await getDb().collection('feedback').insertOne(doc);
  return { ok: true, id };
}));

app.get('/api/users/mention-search', auth, wrap(async (req) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 30) : '';
  if (!q) return { items: [] };
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rows = await getDb().collection('accounts').find(
    { usernameKey: { $ne: ADMIN_USERNAME, $regex: `^${escaped.toLowerCase()}` } },
    { projection: { _id: 0, username: 1 } },
  ).limit(6).toArray();
  return { items: rows };
}));

app.get('/api/users/:username/profile', auth, wrap(async (req) => {
  const raw = String(req.params.username || '').trim().toLowerCase();
  if (!raw) bad('User not found.', 404);
  const db = getDb();
  const account = await db.collection('accounts').findOne({ usernameKey: raw }, { projection: { _id: 0, id: 1, username: 1, createdAt: 1, blocked: 1 } });
  if (!account || account.username === ADMIN_USERNAME) bad('User not found.', 404);
  const stories = await list(req.session.id, { sessionId: account.id, page: req.query.page, sort: 'newest' });
  const totalConfessions = await db.collection('confessions').countDocuments({ sessionId: account.id, status: 'visible' });
  return {
    profile: {
      username: account.username,
      createdAt: account.createdAt,
      totalConfessions,
      suspended: Boolean(account.blocked),
    },
    ...stories,
  };
}));

app.get('/api/admin/reports', adminAuth, wrap(async () => {
  const db = getDb();
  const groups = await db.collection('reports').aggregate([
    { $match: { status: 'open' } },
    { $group: { _id: { targetType: '$targetType', targetId: '$targetId' }, n: { $sum: 1 }, firstAt: { $min: '$createdAt' } } },
    { $sort: { n: -1, firstAt: 1 } },
  ]).toArray();
  const items = [];
  for (const group of groups) {
    const { targetType } = group._id;
    const targetId = group._id.targetId;
    const collection = targetType === 'confession' ? 'confessions' : 'comments';
    const contentRow = await db.collection(collection).findOne({ id: targetId, status: 'visible' });
    let content = null;
    let reportedUser = null;
    let context = null;
    if (contentRow) {
      const [author, account, userConfessions, userReports] = await Promise.all([
        db.collection('sessions').findOne({ id: contentRow.sessionId }, { projection: { displayName: 1 } }),
        db.collection('accounts').findOne({ id: contentRow.sessionId }, { projection: { _id: 0, id: 1, username: 1, createdAt: 1, lastActiveAt: 1, blocked: 1, blockedReason: 1, country: 1 } }),
        db.collection('confessions').countDocuments({ sessionId: contentRow.sessionId, status: 'visible' }),
        db.collection('reports').countDocuments({ targetId: contentRow.id }),
      ]);
      reportedUser = account ? {
        id: account.id,
        username: account.username,
        displayName: (author && author.displayName) || account.username,
        createdAt: account.createdAt,
        lastActiveAt: account.lastActiveAt || account.createdAt,
        blocked: Boolean(account.blocked),
        blockedReason: account.blockedReason || '',
        country: account.country || 'Unknown',
        totalConfessions: userConfessions,
        totalReports: userReports,
      } : null;
      const confessionId = targetType === 'confession' ? contentRow.id : contentRow.confessionId;
      let parentConfession = targetType === 'confession' ? contentRow : await db.collection('confessions').findOne({ id: confessionId }, { projection: { body: 1, category: 1, customCategory: 1 } });
      context = {
        confessionId,
        directUrl: `/#/confession/${confessionId}`,
        parentSnippet: parentConfession ? ([...parentConfession.body].slice(0, 160).join('') + ([...parentConfession.body].length > 160 ? '…' : '')) : '',
        category: parentConfession ? (parentConfession.customCategory || parentConfession.category) : '',
      };
      content = targetType === 'confession'
        ? { body: contentRow.body, category: contentRow.customCategory || contentRow.category, author: author && author.displayName, createdAt: contentRow.createdAt }
        : { body: contentRow.body, confession_id: contentRow.confessionId, author: author && author.displayName, createdAt: contentRow.createdAt };
    }
    if (!content) {
      await db.collection('reports').updateMany(
        { targetType, targetId, status: 'open' },
        { $set: { status: 'closed' } },
      );
      continue;
    }
    const reportRows = await db.collection('reports')
      .find({ targetType, targetId, status: 'open' }, { projection: { _id: 0, reporterId: 1, reason: 1, details: 1, createdAt: 1 } })
      .sort({ createdAt: 1 })
      .toArray();
    const reporterIds = [...new Set(reportRows.map((r) => r.reporterId))];
    const reporterAccounts = reporterIds.length
      ? await db.collection('accounts').find({ id: { $in: reporterIds } }, { projection: { _id: 0, id: 1, username: 1 } }).toArray()
      : [];
    const reporterMap = Object.fromEntries(reporterAccounts.map((a) => [a.id, a.username]));
    const reports = reportRows.map((report) => ({
      reporterId: report.reporterId,
      reporterUsername: reporterMap[report.reporterId] || `user_${report.reporterId}`,
      reason: report.reason,
      details: report.details,
      created_at: report.createdAt,
    }));
    items.push({ targetType, targetId, count: group.n, content, reportedUser, context, reports });
  }
  const dGroups = await db.collection('dilemma_reports').aggregate([
    { $match: { status: 'open' } },
    { $group: { _id: { targetType: '$targetType', dilemmaId: '$dilemmaId', commentId: '$commentId' }, n: { $sum: 1 }, firstAt: { $min: '$createdAt' } } },
    { $sort: { n: -1, firstAt: 1 } },
  ]).toArray();
  for (const dg of dGroups) {
    const { targetType, dilemmaId, commentId } = dg._id;
    const targetId = targetType === 'dilemma' ? dilemmaId : commentId;
    const row = targetType === 'dilemma'
      ? await db.collection('dilemmas').findOne({ id: dilemmaId, status: 'visible' })
      : await db.collection('dilemma_comments').findOne({ id: commentId, status: 'visible' });
    if (!row) {
      await db.collection('dilemma_reports').updateMany({ targetType, dilemmaId, commentId, status: 'open' }, { $set: { status: 'closed' } });
      continue;
    }
    const account = await db.collection('accounts').findOne({ id: row.userId }, { projection: { _id: 0, id: 1, username: 1, createdAt: 1, lastActiveAt: 1, blocked: 1, blockedReason: 1, country: 1 } });
    const userConfessions = await db.collection('confessions').countDocuments({ sessionId: row.userId, status: 'visible' });
    const reportedUser = account ? {
      id: account.id,
      username: account.username,
      displayName: account.username,
      createdAt: account.createdAt,
      lastActiveAt: account.lastActiveAt || account.createdAt,
      blocked: Boolean(account.blocked),
      blockedReason: account.blockedReason || '',
      country: account.country || 'Unknown',
      totalConfessions: userConfessions,
      totalReports: dg.n,
    } : null;
    const parentDilemma = targetType === 'dilemma' ? row : await db.collection('dilemmas').findOne({ id: dilemmaId }, { projection: { title: 1, category: 1 } });
    const context = {
      dilemmaId,
      directUrl: `/#/dilemma/${dilemmaId}`,
      parentSnippet: parentDilemma ? parentDilemma.title : '',
      category: parentDilemma ? parentDilemma.category : '',
    };
    const content = targetType === 'dilemma'
      ? { body: `${row.title}${row.description ? '\n\n' + row.description : ''}`, category: row.category, author: 'Anonymous', createdAt: row.createdAt }
      : { body: row.content, dilemma_id: dilemmaId, author: 'Anonymous', createdAt: row.createdAt };
    const reportRows = await db.collection('dilemma_reports')
      .find({ targetType, dilemmaId, commentId, status: 'open' }, { projection: { _id: 0, reporterId: 1, reason: 1, details: 1, createdAt: 1 } })
      .sort({ createdAt: 1 })
      .toArray();
    const reporterIds = [...new Set(reportRows.map((r) => r.reporterId))];
    const reporterAccounts = reporterIds.length
      ? await db.collection('accounts').find({ id: { $in: reporterIds } }, { projection: { _id: 0, id: 1, username: 1 } }).toArray()
      : [];
    const reporterMap = Object.fromEntries(reporterAccounts.map((a) => [a.id, a.username]));
    const reports = reportRows.map((report) => ({
      reporterId: report.reporterId,
      reporterUsername: reporterMap[report.reporterId] || `user_${report.reporterId}`,
      reason: report.reason,
      details: report.details,
      created_at: report.createdAt,
    }));
    items.push({ targetType, targetId, count: dg.n, content, reportedUser, context, reports });
  }
  const [confessions, comments, accounts, newFeedback, byCategory, byReason, byStatus] = await Promise.all([
    db.collection('confessions').countDocuments({ status: 'visible' }),
    db.collection('comments').countDocuments({ status: 'visible' }),
    db.collection('accounts').countDocuments({ usernameKey: { $ne: ADMIN_USERNAME } }),
    db.collection('feedback').countDocuments({ status: 'new' }),
    db.collection('confessions').aggregate([
      { $match: { status: 'visible' } },
      { $group: { _id: { $ifNull: ['$customCategory', '$category'] }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]).toArray(),
    db.collection('reports').aggregate([
      { $group: { _id: '$reason', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]).toArray(),
    db.collection('reports').aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]).toArray(),
  ]);
  return {
    items,
    stats: { confessions, comments, accounts, openReports: items.length, newFeedback },
    analytics: {
      byCategory: byCategory.map((r) => ({ category: r._id, count: r.count })),
      byReason: byReason.map((r) => ({ reason: r._id, count: r.count })),
      byStatus: Object.fromEntries(byStatus.map((r) => [r._id, r.count])),
    },
  };
}));

app.get('/api/admin/users', adminAuth, wrap(async (req) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = req.query.status === 'blocked' ? 'blocked' : req.query.status === 'active' ? 'active' : 'all';
  const country = typeof req.query.country === 'string' ? req.query.country.trim() : '';
  const page = pageNumber(req.query.page);
  const match = { usernameKey: { $ne: ADMIN_USERNAME } };
  if (q) match.username = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  if (status === 'blocked') match.blocked = true;
  if (status === 'active') match.blocked = { $ne: true };
  if (country && country !== 'all') match.country = country;
  const [rows, countries] = await Promise.all([
    db.collection('accounts').find(match, {
      projection: { _id: 0, id: 1, username: 1, createdAt: 1, lastActiveAt: 1, blocked: 1, blockedReason: 1, country: 1, countryCode: 1 },
    }).sort({ createdAt: -1, id: -1 }).skip((page - 1) * 20).limit(21).toArray(),
    db.collection('accounts').distinct('country', { usernameKey: { $ne: ADMIN_USERNAME } }),
  ]);
  const ids = rows.slice(0, 20).map((u) => u.id);
  const [confCounts, commCounts, reactCounts] = ids.length ? await Promise.all([
    db.collection('confessions').aggregate([{ $match: { sessionId: { $in: ids }, status: 'visible' } }, { $group: { _id: '$sessionId', n: { $sum: 1 } } }]).toArray(),
    db.collection('comments').aggregate([{ $match: { sessionId: { $in: ids }, status: 'visible' } }, { $group: { _id: '$sessionId', n: { $sum: 1 } } }]).toArray(),
    db.collection('reactions').aggregate([{ $match: { sessionId: { $in: ids } } }, { $group: { _id: '$sessionId', n: { $sum: 1 } } }]).toArray(),
  ]) : [[], [], []];
  const cmap = Object.fromEntries(confCounts.map((x) => [x._id, x.n]));
  const mmap = Object.fromEntries(commCounts.map((x) => [x._id, x.n]));
  const rmap = Object.fromEntries(reactCounts.map((x) => [x._id, x.n]));
  return {
    items: rows.slice(0, 20).map((u) => ({
      ...u,
      blocked: Boolean(u.blocked),
      lastActiveAt: u.lastActiveAt || u.createdAt,
      country: u.country || 'Unknown',
      confessions: cmap[u.id] || 0,
      comments: mmap[u.id] || 0,
      likes: rmap[u.id] || 0,
    })),
    countries: countries.filter(Boolean).sort(),
    hasMore: rows.length > 20,
  };
}));

app.get('/api/admin/users/:id/activity', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const account = await db.collection('accounts').findOne({ id }, {
    projection: { _id: 0, id: 1, username: 1, createdAt: 1, lastActiveAt: 1, blocked: 1, blockedAt: 1, blockedReason: 1, country: 1, countryCode: 1, locationApprox: 1 },
  });
  if (!account) bad('User not found.', 404);
  const [confessions, comments, reactions, userConfIds, userCommIds, reportsSubmitted] = await Promise.all([
    db.collection('confessions').find({ sessionId: id }, { projection: { _id: 0, id: 1, category: 1, customCategory: 1, body: 1, status: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(30).toArray(),
    db.collection('comments').find({ sessionId: id }, { projection: { _id: 0, id: 1, confessionId: 1, body: 1, status: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(30).toArray(),
    db.collection('reactions').aggregate([
      { $match: { sessionId: id } },
      { $sort: { createdAt: -1 } },
      { $limit: 30 },
      { $lookup: { from: 'confessions', localField: 'confessionId', foreignField: 'id', as: 'c' } },
      { $unwind: { path: '$c', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, confessionId: 1, type: 1, createdAt: 1, body: '$c.body' } },
    ]).toArray(),
    db.collection('confessions').find({ sessionId: id }, { projection: { _id: 0, id: 1 } }).toArray(),
    db.collection('comments').find({ sessionId: id }, { projection: { _id: 0, id: 1 } }).toArray(),
    db.collection('reports').find({ reporterId: id }, { projection: { _id: 0, targetType: 1, targetId: 1, reason: 1, status: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(20).toArray(),
  ]);
  const cIds = userConfIds.map((x) => x.id);
  const mIds = userCommIds.map((x) => x.id);
  const reportsAgainst = (cIds.length || mIds.length) ? await db.collection('reports').find({
    $or: [
      ...(cIds.length ? [{ targetType: 'confession', targetId: { $in: cIds } }] : []),
      ...(mIds.length ? [{ targetType: 'comment', targetId: { $in: mIds } }] : []),
    ],
  }, { projection: { _id: 0, targetType: 1, targetId: 1, reason: 1, details: 1, status: 1, createdAt: 1, reporterId: 1 } }).sort({ createdAt: -1 }).limit(30).toArray() : [];

  return {
    user: {
      ...account,
      blocked: Boolean(account.blocked),
      lastActiveAt: account.lastActiveAt || account.createdAt,
      country: account.country || 'Unknown',
      locationApprox: account.locationApprox !== false,
    },
    confessions,
    comments,
    likes: reactions,
    reportsAgainst,
    reportsSubmitted,
  };
}));

app.post('/api/admin/users/:id/block', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const account = await db.collection('accounts').findOne({ id });
  if (!account || account.usernameKey === ADMIN_USERNAME) bad('User not found.', 404);
  const reason = typeof (req.body && req.body.reason) === 'string' ? req.body.reason.trim().slice(0, 200) : 'Violation of community guidelines';
  await db.collection('accounts').updateOne({ id }, { $set: { blocked: true, blockedAt: now(), blockedReason: reason || 'Violation of community guidelines' } });
  return { ok: true };
}));

app.post('/api/admin/users/:id/unblock', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const account = await db.collection('accounts').findOne({ id });
  if (!account) bad('User not found.', 404);
  await db.collection('accounts').updateOne({ id }, { $set: { blocked: false, blockedReason: '' } });
  return { ok: true };
}));

app.get('/api/admin/analytics/locations', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('accounts').aggregate([
    { $match: { usernameKey: { $ne: ADMIN_USERNAME } } },
    { $group: { _id: { country: { $ifNull: ['$country', 'Unknown'] }, code: { $ifNull: ['$countryCode', 'UNK'] } }, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]).toArray();
  const total = rows.reduce((s, r) => s + r.count, 0);
  return {
    total,
    approximate: true,
    items: rows.map((r) => ({
      country: r._id.country,
      code: r._id.code,
      count: r.count,
      percent: total > 0 ? Math.round((r.count / total) * 100) : 0,
    })),
  };
}));

app.get('/api/admin/feedback', adminAuth, wrap(async (req) => {
  const db = getDb();
  const status = req.query.status === 'new' ? 'new' : req.query.status === 'reviewed' ? 'reviewed' : 'all';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const page = pageNumber(req.query.page);
  const match = status === 'all' ? {} : { status };
  const pipeline = [
    { $match: match },
    { $lookup: { from: 'accounts', localField: 'userId', foreignField: 'id', as: 'acc' } },
    { $unwind: { path: '$acc', preserveNullAndEmptyArrays: true } },
  ];
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = { $regex: escaped, $options: 'i' };
    pipeline.push({
      $match: {
        $or: [
          { 'acc.username': rx },
          { liked: rx },
          { improvements: rx },
          { featureRequests: rx },
          { bugs: rx },
        ],
      },
    });
  }
  pipeline.push(
    { $sort: { createdAt: -1, id: -1 } },
    { $skip: (page - 1) * 20 },
    { $limit: 21 },
    {
      $project: {
        _id: 0,
        id: 1,
        userId: 1,
        liked: 1,
        improvements: 1,
        featureRequests: 1,
        bugs: 1,
        experience: 1,
        status: 1,
        createdAt: 1,
        reviewedAt: 1,
        username: '$acc.username',
        country: '$acc.country',
        countryCode: '$acc.countryCode',
      },
    },
  );
  const rows = await db.collection('feedback').aggregate(pipeline).toArray();
  return { items: rows.slice(0, 20), hasMore: rows.length > 20 };
}));

app.patch('/api/admin/feedback/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const status = req.body && req.body.status === 'new' ? 'new' : 'reviewed';
  const res = await getDb().collection('feedback').findOneAndUpdate({ id }, { $set: { status, reviewedAt: now() } }, { returnDocument: 'after' });
  if (!res) bad('Feedback not found.', 404);
  return { ok: true, status };
}));

app.post('/api/admin/resolve', adminAuth, wrap(async (req) => {
  const { targetType, targetId, action } = req.body || {};
  const id = Number(targetId);
  if (!['confession', 'comment', 'dilemma', 'dilemma_comment'].includes(targetType) || !Number.isInteger(id)) bad('Invalid target.');
  if (!['remove', 'dismiss'].includes(action)) bad('Invalid action.');
  const db = getDb();
  if (targetType === 'dilemma' || targetType === 'dilemma_comment') {
    await withTransaction(async (session) => {
      if (action === 'remove') {
        if (targetType === 'dilemma') {
          await db.collection('dilemmas').updateOne({ id }, { $set: { status: 'removed', updatedAt: now() } }, { session });
        } else {
          await db.collection('dilemma_comments').updateMany({ $or: [{ id }, { parentId: id }] }, { $set: { status: 'removed' } }, { session });
        }
      }
      const filter = targetType === 'dilemma'
        ? { targetType, dilemmaId: id, status: 'open' }
        : { targetType, commentId: id, status: 'open' };
      await db.collection('dilemma_reports').updateMany(
        filter,
        { $set: { status: action === 'remove' ? 'actioned' : 'dismissed' } },
        { session },
      );
    });
    return { ok: true };
  }
  await withTransaction(async (session) => {
    if (action === 'remove') {
      if (targetType === 'confession') {
        await db.collection('confessions').updateOne({ id }, { $set: { status: 'removed' } }, { session });
        await db.collection('notifications').deleteMany({ confessionId: id }, { session });
      } else {
        const removedIds = (await db.collection('comments').find({ $or: [{ id }, { parentId: id }] }, { projection: { id: 1 } }).toArray()).map((c) => c.id);
        await db.collection('comments').updateMany({ $or: [{ id }, { parentId: id }] }, { $set: { status: 'removed' } }, { session });
        if (removedIds.length) await db.collection('notifications').deleteMany({ commentId: { $in: removedIds } }, { session });
      }
    }
    await db.collection('reports').updateMany(
      { targetType, targetId: id, status: 'open' },
      { $set: { status: action === 'remove' ? 'actioned' : 'dismissed' } },
      { session },
    );
  });
  return { ok: true };
}));

/* ---------- Anonymous Dilemma API ---------- */
const DILEMMA_CATEGORIES = [
  { slug: 'relationship', label: 'Relationship', emoji: '💞' },
  { slug: 'friendship', label: 'Friendship', emoji: '🫂' },
  { slug: 'family', label: 'Family', emoji: '🏡' },
  { slug: 'life_career', label: 'Life & Career', emoji: '🧭' },
  { slug: 'personal_choices', label: 'Personal Choices', emoji: '⚖️' },
  { slug: 'moral_dilemmas', label: 'Moral Dilemmas', emoji: '🕯️' },
];
const DILEMMA_CAT_SET = new Set(DILEMMA_CATEGORIES.map((c) => c.slug));
const DILEMMA_COMMENT_REACTIONS = ['agree', 'insightful', 'empathy'];

function parseVotingDeadline(raw) {
  if (raw == null || raw === '') return null;
  const ts = typeof raw === 'number' ? raw : Date.parse(String(raw));
  if (!Number.isFinite(ts)) bad('Invalid voting deadline.');
  const minTs = now() + 5 * 60e3;
  const maxTs = now() + 90 * 24 * 3600e3;
  if (ts < minTs) bad('Voting deadline must be at least 5 minutes in the future.');
  if (ts > maxTs) bad('Voting deadline can be at most 90 days in the future.');
  return Math.floor(ts);
}

function validateDilemmaOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) bad('Provide between 2 and 4 voting options.');
  const cleaned = rawOptions
    .map((o) => (typeof o === 'string' ? o : (o && typeof o.text === 'string' ? o.text : '')))
    .map((s) => s.trim())
    .filter(Boolean);
  if (cleaned.length < 2 || cleaned.length > 4) bad('Include between 2 and 4 voting options.');
  const seen = new Set();
  return cleaned.map((opt, idx) => {
    const text = cleanText(opt, 1, 100, `Option ${idx + 1}`);
    const key = text.toLowerCase();
    if (seen.has(key)) bad('Voting options must be distinct from one another.');
    seen.add(key);
    return text;
  });
}

function shapeDilemmaDoc(doc, optionRows, voteRows, commentCount, me) {
  const mine = doc.userId === me;
  const isExpired = Boolean(doc.votingDeadline && now() > doc.votingDeadline);
  const myVoteRow = voteRows.find((v) => v.userId === me);
  const myVoteOptionId = myVoteRow ? myVoteRow.optionId : null;
  const totalVotes = voteRows.length;
  const hideResultsUntilVote = Boolean(doc.hideResultsUntilVote);
  const canShowResults = !hideResultsUntilVote || myVoteOptionId !== null || mine || isExpired;
  const sortedOpts = [...optionRows].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);
  const options = sortedOpts.map((opt) => {
    const count = voteRows.filter((v) => v.optionId === opt.id).length;
    const percentage = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
    return {
      id: opt.id,
      text: opt.optionText,
      votes: canShowResults ? count : null,
      percentage: canShowResults ? percentage : null,
    };
  });
  const votingStatus = isExpired ? 'expired' : mine ? 'creator' : myVoteOptionId !== null ? 'voted' : 'open';
  const canVote = !isExpired && !mine && (myVoteOptionId === null || Boolean(doc.allowVoteChange));
  return {
    id: doc.id,
    author: 'Anonymous',
    title: doc.title,
    description: doc.description || '',
    category: doc.category,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt || doc.createdAt,
    edited: Boolean(doc.editedAt),
    allowVoteChange: Boolean(doc.allowVoteChange),
    allowReasoning: Boolean(doc.allowReasoning),
    hideResultsUntilVote,
    votingDeadline: doc.votingDeadline || null,
    isExpired,
    mine,
    myVoteOptionId,
    canShowResults,
    canVote,
    votingStatus,
    totalVotes,
    commentsCount: commentCount || 0,
    featuredDate: doc.featuredDate || null,
    options,
  };
}

async function hydrateDilemmas(docs, me) {
  if (!docs.length) return [];
  const db = getDb();
  const ids = docs.map((d) => d.id);
  const [optRows, voteRows, commentCounts] = await Promise.all([
    db.collection('dilemma_options').find({ dilemmaId: { $in: ids } }).toArray(),
    db.collection('dilemma_votes').find({ dilemmaId: { $in: ids } }).toArray(),
    db.collection('dilemma_comments').aggregate([
      { $match: { dilemmaId: { $in: ids }, status: 'visible' } },
      { $group: { _id: '$dilemmaId', count: { $sum: 1 } } },
    ]).toArray(),
  ]);
  const optByD = new Map();
  optRows.forEach((o) => { if (!optByD.has(o.dilemmaId)) optByD.set(o.dilemmaId, []); optByD.get(o.dilemmaId).push(o); });
  const voteByD = new Map();
  voteRows.forEach((v) => { if (!voteByD.has(v.dilemmaId)) voteByD.set(v.dilemmaId, []); voteByD.get(v.dilemmaId).push(v); });
  const commMap = new Map(commentCounts.map((c) => [c._id, c.count]));
  return docs.map((doc) => shapeDilemmaDoc(doc, optByD.get(doc.id) || [], voteByD.get(doc.id) || [], commMap.get(doc.id) || 0, me));
}

app.get('/api/dilemmas/categories', wrap(() => ({ items: DILEMMA_CATEGORIES })));

app.get('/api/dilemmas/overview', auth, wrap(async (req) => {
  const db = getDb();
  const today = todayIso();
  const muted = await db.collection('mutes').find({ sessionId: req.session.id }, { projection: { mutedSessionId: 1 } }).toArray();
  const mutedIds = muted.map((m) => m.mutedSessionId);
  const baseMatch = { status: 'visible', ...(mutedIds.length ? { userId: { $nin: mutedIds } } : {}) };

  let dailyDoc = await db.collection('dilemmas').findOne({ status: 'visible', featuredDate: today });
  if (!dailyDoc) {
    const candidates = await db.collection('dilemmas').aggregate([
      { $match: { status: 'visible', $or: [{ votingDeadline: null }, { votingDeadline: { $gt: now() } }] } },
      { $lookup: { from: 'dilemma_votes', localField: 'id', foreignField: 'dilemmaId', as: 'vs' } },
      { $lookup: { from: 'dilemma_comments', let: { did: '$id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$dilemmaId', '$$did'] }, { $eq: ['$status', 'visible'] }] } } }], as: 'cs' } },
      { $addFields: {
        neverFeatured: { $cond: [{ $or: [{ $eq: ['$featuredDate', null] }, { $not: ['$featuredDate'] }] }, 1, 0] },
        score: { $add: [{ $multiply: [{ $size: '$vs' }, 2] }, { $multiply: [{ $size: '$cs' }, 3] }] },
      } },
      { $sort: { neverFeatured: -1, featuredDate: 1, score: -1, createdAt: -1 } },
      { $limit: 1 },
    ]).toArray();
    if (candidates[0]) {
      await db.collection('dilemmas').updateOne({ id: candidates[0].id, featuredDate: { $ne: today } }, { $set: { featuredDate: today } });
      dailyDoc = await db.collection('dilemmas').findOne({ id: candidates[0].id });
    }
  }
  if (dailyDoc && mutedIds.includes(dailyDoc.userId)) dailyDoc = null;

  const recentCutoff = now() - 14 * 24 * 3600e3;
  const trendingDocs = await db.collection('dilemmas').aggregate([
    { $match: baseMatch },
    { $lookup: { from: 'dilemma_votes', localField: 'id', foreignField: 'dilemmaId', as: 'vs' } },
    { $lookup: { from: 'dilemma_comments', let: { did: '$id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$dilemmaId', '$$did'] }, { $eq: ['$status', 'visible'] }] } } }], as: 'cs' } },
    { $addFields: {
      voteCount: { $size: '$vs' },
      commCount: { $size: '$cs' },
      recencyBoost: { $cond: [{ $gte: ['$createdAt', recentCutoff] }, 4, 0] },
    } },
    { $addFields: {
      trendScore: { $add: [{ $multiply: ['$voteCount', 2] }, { $multiply: ['$commCount', 3] }, '$recencyBoost'] },
      engagement: { $add: ['$voteCount', '$commCount'] },
    } },
    { $match: { engagement: { $gt: 0 } } },
    { $sort: { trendScore: -1, createdAt: -1, id: -1 } },
    { $limit: 3 },
  ]).toArray();

  const toHydrate = [...(dailyDoc ? [dailyDoc] : []), ...trendingDocs];
  const hydrated = await hydrateDilemmas(toHydrate, req.session.id);
  const byId = new Map(hydrated.map((hItem) => [hItem.id, hItem]));
  return {
    daily: dailyDoc ? byId.get(dailyDoc.id) || null : null,
    trending: trendingDocs.map((t) => byId.get(t.id)).filter(Boolean),
  };
}));

app.get('/api/dilemmas', auth, wrap(async (req) => {
  const db = getDb();
  const page = pageNumber(req.query.page);
  const scope = ['all', 'mine', 'voted'].includes(req.query.scope) ? req.query.scope : 'all';
  const sort = ['latest', 'most_voted', 'most_discussed', 'trending'].includes(req.query.sort) ? req.query.sort : 'latest';
  const category = typeof req.query.category === 'string' && DILEMMA_CAT_SET.has(req.query.category) ? req.query.category : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';

  const match = { status: 'visible' };
  if (category) match.category = category;
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    match.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { description: { $regex: escaped, $options: 'i' } },
    ];
  }
  if (scope === 'mine') {
    match.userId = req.session.id;
  } else if (scope === 'voted') {
    const myVotes = await db.collection('dilemma_votes').find({ userId: req.session.id }, { projection: { dilemmaId: 1, createdAt: 1 } }).sort({ createdAt: -1 }).toArray();
    if (!myVotes.length) return { items: [], hasMore: false };
    match.id = { $in: myVotes.map((v) => v.dilemmaId) };
  } else {
    const muted = await db.collection('mutes').find({ sessionId: req.session.id }, { projection: { mutedSessionId: 1 } }).toArray();
    if (muted.length) match.userId = { $nin: muted.map((m) => m.mutedSessionId) };
    if (!category && !q) match.featuredDate = { $ne: todayIso() };
  }

  const recentCutoff = now() - 14 * 24 * 3600e3;
  const pipeline = [{ $match: match }];
  if (sort !== 'latest') {
    pipeline.push(
      { $lookup: { from: 'dilemma_votes', localField: 'id', foreignField: 'dilemmaId', as: 'vs' } },
      { $lookup: { from: 'dilemma_comments', let: { did: '$id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$dilemmaId', '$$did'] }, { $eq: ['$status', 'visible'] }] } } }], as: 'cs' } },
      { $addFields: {
        voteCount: { $size: '$vs' },
        commCount: { $size: '$cs' },
        trendScore: { $add: [
          { $multiply: [{ $size: '$vs' }, 2] },
          { $multiply: [{ $size: '$cs' }, 3] },
          { $cond: [{ $gte: ['$createdAt', recentCutoff] }, 4, 0] },
        ] },
      } },
    );
    if (sort === 'most_voted') pipeline.push({ $sort: { voteCount: -1, createdAt: -1, id: -1 } });
    else if (sort === 'most_discussed') pipeline.push({ $sort: { commCount: -1, createdAt: -1, id: -1 } });
    else pipeline.push({ $sort: { trendScore: -1, createdAt: -1, id: -1 } });
  } else {
    pipeline.push({ $sort: { createdAt: -1, id: -1 } });
  }
  pipeline.push({ $skip: (page - 1) * PAGE_SIZE }, { $limit: PAGE_SIZE + 1 });

  const rows = await db.collection('dilemmas').aggregate(pipeline).toArray();
  const slice = rows.slice(0, PAGE_SIZE);
  const items = await hydrateDilemmas(slice, req.session.id);
  return { items, hasMore: rows.length > PAGE_SIZE };
}));

app.get('/api/dilemmas/:id', auth, wrap(async (req) => {
  const id = pid(req);
  const doc = await getDb().collection('dilemmas').findOne({ id, status: 'visible' });
  if (!doc) bad('Dilemma not found.', 404);
  const [shaped] = await hydrateDilemmas([doc], req.session.id);
  return { dilemma: shaped };
}));

app.post('/api/dilemmas', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('dilemma-create:' + req.session.id, 6, 15 * 60e3);
  const body = req.body || {};
  const title = cleanText(body.title, 8, 180, 'Question / Title');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 1500, 'Description')
    : '';
  const category = typeof body.category === 'string' && DILEMMA_CAT_SET.has(body.category) ? body.category : '';
  if (!category) bad('Choose a valid dilemma category.');
  const optionsText = validateDilemmaOptions(body.options);
  const allowReasoning = body.allowReasoning !== false;
  const allowVoteChange = body.allowVoteChange !== false;
  const hideResultsUntilVote = body.hideResultsUntilVote !== false;
  const votingDeadline = parseVotingDeadline(body.votingDeadline);
  const ts = now();
  const db = getDb();

  let createdDoc;
  let optionDocs = [];
  await withTransaction(async (session) => {
    const id = await nextId('dilemmas', { session });
    createdDoc = {
      id,
      userId: req.session.id,
      title,
      description,
      category,
      createdAt: ts,
      updatedAt: ts,
      status: 'visible',
      allowVoteChange,
      allowReasoning,
      hideResultsUntilVote,
      votingDeadline,
    };
    await db.collection('dilemmas').insertOne(createdDoc, { session });
    optionDocs = [];
    for (let i = 0; i < optionsText.length; i++) {
      const optId = await nextId('dilemma_options', { session });
      optionDocs.push({ id: optId, dilemmaId: id, optionText: optionsText[i], sortOrder: i });
    }
    await db.collection('dilemma_options').insertMany(optionDocs, { session });
  });
  return { dilemma: shapeDilemmaDoc(createdDoc, optionDocs, [], 0, req.session.id) };
}));

app.put('/api/dilemmas/:id', auth, wrap(async (req) => {
  requireNotBlocked(req);
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('dilemmas').findOne({ id, status: 'visible' });
  if (!existing) bad('Dilemma not found.', 404);
  if (existing.userId !== req.session.id) bad('You can only edit your own dilemmas.', 403);

  const body = req.body || {};
  const title = cleanText(body.title, 8, 180, 'Question / Title');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 1500, 'Description')
    : '';
  const category = typeof body.category === 'string' && DILEMMA_CAT_SET.has(body.category) ? body.category : '';
  if (!category) bad('Choose a valid dilemma category.');
  const allowReasoning = body.allowReasoning !== false;
  const allowVoteChange = body.allowVoteChange !== false;
  const hideResultsUntilVote = body.hideResultsUntilVote !== false;
  const votingDeadline = body.votingDeadline === null || body.votingDeadline === ''
    ? null
    : (body.votingDeadline !== undefined ? parseVotingDeadline(body.votingDeadline) : (existing.votingDeadline || null));

  const voteCount = await db.collection('dilemma_votes').countDocuments({ dilemmaId: id });
  let nextOptionsText = null;
  if (Array.isArray(body.options)) {
    const candidate = validateDilemmaOptions(body.options);
    const currentOpts = await db.collection('dilemma_options').find({ dilemmaId: id }).sort({ sortOrder: 1, id: 1 }).toArray();
    const same = currentOpts.length === candidate.length && currentOpts.every((o, i) => o.optionText === candidate[i]);
    if (!same) {
      if (voteCount > 0) bad('Voting options cannot be modified once votes have been cast.');
      nextOptionsText = candidate;
    }
  }

  const ts = now();
  await withTransaction(async (session) => {
    await db.collection('dilemmas').updateOne(
      { id },
      { $set: { title, description, category, allowReasoning, allowVoteChange, hideResultsUntilVote, votingDeadline, updatedAt: ts, editedAt: ts } },
      { session },
    );
    if (nextOptionsText) {
      await db.collection('dilemma_options').deleteMany({ dilemmaId: id }, { session });
      const newOpts = [];
      for (let i = 0; i < nextOptionsText.length; i++) {
        const optId = await nextId('dilemma_options', { session });
        newOpts.push({ id: optId, dilemmaId: id, optionText: nextOptionsText[i], sortOrder: i });
      }
      await db.collection('dilemma_options').insertMany(newOpts, { session });
    }
  });
  const updated = await db.collection('dilemmas').findOne({ id });
  const [shaped] = await hydrateDilemmas([updated], req.session.id);
  return { dilemma: shaped };
}));

app.delete('/api/dilemmas/:id', auth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('dilemmas').findOne({ id, status: 'visible' });
  if (!existing) bad('Dilemma not found.', 404);
  if (existing.userId !== req.session.id) bad('You can only delete your own dilemmas.', 403);
  await withTransaction(async (session) => {
    await db.collection('dilemmas').updateOne({ id }, { $set: { status: 'removed', updatedAt: now() } }, { session });
    await db.collection('dilemma_reports').updateMany({ dilemmaId: id, status: 'open' }, { $set: { status: 'closed' } }, { session });
  });
  return { ok: true };
}));

app.put('/api/dilemmas/:id/vote', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('dilemma-vote:' + req.session.id, 30, 60e3);
  const id = pid(req);
  const optionId = Number(req.body && req.body.optionId);
  if (!Number.isInteger(optionId) || optionId < 1) bad('Choose a valid voting option.');

  const db = getDb();
  const doc = await db.collection('dilemmas').findOne({ id, status: 'visible' });
  if (!doc) bad('Dilemma not found.', 404);
  if (doc.userId === req.session.id) bad('You cannot vote on your own dilemma.', 403);
  if (doc.votingDeadline && now() > doc.votingDeadline) bad('Voting has ended for this dilemma.');

  const option = await db.collection('dilemma_options').findOne({ id: optionId, dilemmaId: id });
  if (!option) bad('That option does not belong to this dilemma.');

  const existingVote = await db.collection('dilemma_votes').findOne({ dilemmaId: id, userId: req.session.id });
  let changed = false;
  if (existingVote) {
    if (existingVote.optionId === optionId) {
      const [shapedSame] = await hydrateDilemmas([doc], req.session.id);
      return { dilemma: shapedSame, changed: false };
    }
    if (!doc.allowVoteChange) bad('The creator disabled changing votes on this dilemma.');
    await db.collection('dilemma_votes').updateOne(
      { id: existingVote.id },
      { $set: { optionId, updatedAt: now() } },
    );
    changed = true;
  } else {
    try {
      const voteId = await nextId('dilemma_votes');
      await db.collection('dilemma_votes').insertOne({
        id: voteId,
        dilemmaId: id,
        optionId,
        userId: req.session.id,
        createdAt: now(),
        updatedAt: now(),
      });
    } catch (error) {
      if (isDuplicateKey(error)) bad('You have already voted on this dilemma.', 409);
      throw error;
    }
  }
  const [shaped] = await hydrateDilemmas([doc], req.session.id);
  return { dilemma: shaped, changed };
}));

app.get('/api/dilemmas/:id/comments', auth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const doc = await db.collection('dilemmas').findOne({ id, status: 'visible' }, { projection: { _id: 1, userId: 1 } });
  if (!doc) bad('Dilemma not found.', 404);
  const rows = await db.collection('dilemma_comments')
    .find({ dilemmaId: id, status: 'visible' })
    .sort({ createdAt: 1, id: 1 })
    .toArray();
  const cIds = rows.map((r) => r.id);
  const rxRows = cIds.length
    ? await db.collection('dilemma_comment_reactions').find({ commentId: { $in: cIds } }).toArray()
    : [];
  const rxByComment = new Map();
  rxRows.forEach((r) => { if (!rxByComment.has(r.commentId)) rxByComment.set(r.commentId, []); rxByComment.get(r.commentId).push(r); });

  const items = rows.map((r) => {
    const rxs = rxByComment.get(r.id) || [];
    const reactions = Object.fromEntries(DILEMMA_COMMENT_REACTIONS.map((t) => [t, rxs.filter((x) => x.reactionType === t).length]));
    const myRx = rxs.find((x) => x.userId === req.session.id);
    return {
      id: r.id,
      dilemmaId: r.dilemmaId,
      parentId: r.parentId || null,
      author: 'Anonymous',
      content: r.content,
      createdAt: r.createdAt,
      mine: r.userId === req.session.id,
      reactions,
      myReaction: myRx ? myRx.reactionType : null,
    };
  });
  return { items };
}));

app.post('/api/dilemmas/:id/comments', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('dilemma-comment:' + req.session.id, 12, 60e3);
  const id = pid(req);
  const db = getDb();
  const doc = await db.collection('dilemmas').findOne({ id, status: 'visible' });
  if (!doc) bad('Dilemma not found.', 404);
  if (!doc.allowReasoning) bad('Anonymous discussion is turned off for this dilemma.');

  const body = req.body || {};
  const content = cleanText(body.content, 1, 600, 'Comment');
  let parentId = null;
  if (body.parentId != null) {
    const pidNum = Number(body.parentId);
    if (!Number.isInteger(pidNum) || pidNum < 1) bad('Parent comment not found.', 404);
    const parent = await db.collection('dilemma_comments').findOne({ id: pidNum, dilemmaId: id, status: 'visible' });
    if (!parent) bad('Parent comment not found.', 404);
    parentId = parent.parentId ? parent.parentId : parent.id;
  }

  const recentDup = await db.collection('dilemma_comments').findOne({
    dilemmaId: id,
    userId: req.session.id,
    content,
    status: 'visible',
    createdAt: { $gt: now() - 60e3 },
  });
  if (recentDup) bad('You already posted that perspective just a moment ago.');

  const cmId = await nextId('dilemma_comments');
  const created = {
    id: cmId,
    dilemmaId: id,
    userId: req.session.id,
    parentId,
    content,
    status: 'visible',
    createdAt: now(),
  };
  await db.collection('dilemma_comments').insertOne(created);
  return {
    comment: {
      id: created.id,
      dilemmaId: id,
      parentId,
      author: 'Anonymous',
      content,
      createdAt: created.createdAt,
      mine: true,
      reactions: { agree: 0, insightful: 0, empathy: 0 },
      myReaction: null,
    },
  };
}));

app.delete('/api/dilemma-comments/:id', auth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('dilemma_comments').findOne({ id, status: 'visible' });
  if (!existing) bad('Comment not found.', 404);
  if (existing.userId !== req.session.id) bad('You can only delete your own comments.', 403);
  await withTransaction(async (session) => {
    await db.collection('dilemma_comments').updateMany({ $or: [{ id }, { parentId: id }] }, { $set: { status: 'removed' } }, { session });
    await db.collection('dilemma_reports').updateMany({ commentId: id, status: 'open' }, { $set: { status: 'closed' } }, { session });
  });
  return { ok: true };
}));

async function dilemmaCommentReactionSummary(db, commentId, me) {
  const rxs = await db.collection('dilemma_comment_reactions').find({ commentId }).toArray();
  const reactions = Object.fromEntries(DILEMMA_COMMENT_REACTIONS.map((t) => [t, rxs.filter((x) => x.reactionType === t).length]));
  const myRx = rxs.find((x) => x.userId === me);
  return { reactions, myReaction: myRx ? myRx.reactionType : null };
}

app.put('/api/dilemma-comments/:id/reaction', auth, wrap(async (req) => {
  requireNotBlocked(req);
  limit('dilemma-crx:' + req.session.id, 40, 60e3);
  const id = pid(req);
  const reactionType = req.body && req.body.reactionType;
  if (!DILEMMA_COMMENT_REACTIONS.includes(reactionType)) bad('Invalid reaction type.');
  const db = getDb();
  const cm = await db.collection('dilemma_comments').findOne({ id, status: 'visible' });
  if (!cm) bad('Comment not found.', 404);
  const existing = await db.collection('dilemma_comment_reactions').findOne({ commentId: id, userId: req.session.id });
  if (existing) {
    await db.collection('dilemma_comment_reactions').updateOne({ id: existing.id }, { $set: { reactionType } });
  } else {
    try {
      const rxId = await nextId('dilemma_comment_reactions');
      await db.collection('dilemma_comment_reactions').insertOne({ id: rxId, commentId: id, userId: req.session.id, reactionType });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      await db.collection('dilemma_comment_reactions').updateOne({ commentId: id, userId: req.session.id }, { $set: { reactionType } });
    }
  }
  return dilemmaCommentReactionSummary(db, id, req.session.id);
}));

app.delete('/api/dilemma-comments/:id/reaction', auth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  await db.collection('dilemma_comment_reactions').deleteOne({ commentId: id, userId: req.session.id });
  return dilemmaCommentReactionSummary(db, id, req.session.id);
}));

app.get('/api/admin/daily-questions', adminAuth, wrap(async () => {
  const db = getDb();
  const rows = await db.collection('daily_questions').find({}).sort({ scheduledDate: -1, id: -1 }).toArray();
  const counts = await db.collection('confessions').aggregate([
    { $match: { dailyQuestionId: { $ne: null }, status: 'visible' } },
    { $group: { _id: '$dailyQuestionId', count: { $sum: 1 } } },
  ]).toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      question: r.question,
      description: r.description || '',
      scheduledDate: r.scheduledDate,
      active: Boolean(r.active),
      responseCount: countMap[r.id] || 0,
      createdAt: r.createdAt,
    })),
  };
}));

app.post('/api/admin/daily-questions', adminAuth, wrap(async (req) => {
  const body = req.body || {};
  const question = cleanText(body.question, 5, 200, 'Question');
  const description = typeof body.description === 'string' && body.description.trim()
    ? cleanText(body.description, 1, 220, 'Description')
    : '';
  const scheduledDate = cleanDate(body.scheduledDate || todayIso());
  const active = body.active !== false;
  const db = getDb();
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true }, { $set: { active: false, updatedAt: now() } });
  }
  const id = await nextId('daily_questions');
  const doc = { id, question, description, scheduledDate, active, createdAt: now(), updatedAt: now() };
  await db.collection('daily_questions').insertOne(doc);
  return { question: { ...doc, responseCount: 0 } };
}));

app.put('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const existing = await db.collection('daily_questions').findOne({ id });
  if (!existing) bad('Daily question not found.', 404);
  const body = req.body || {};
  const question = body.question !== undefined ? cleanText(body.question, 5, 200, 'Question') : existing.question;
  const description = body.description !== undefined
    ? (typeof body.description === 'string' && body.description.trim() ? cleanText(body.description, 1, 220, 'Description') : '')
    : (existing.description || '');
  const scheduledDate = body.scheduledDate !== undefined ? cleanDate(body.scheduledDate) : existing.scheduledDate;
  const active = body.active !== undefined ? Boolean(body.active) : Boolean(existing.active);
  if (active) {
    await db.collection('daily_questions').updateMany({ scheduledDate, active: true, id: { $ne: id } }, { $set: { active: false, updatedAt: now() } });
  }
  await db.collection('daily_questions').updateOne({ id }, { $set: { question, description, scheduledDate, active, updatedAt: now() } });
  const updated = await db.collection('daily_questions').findOne({ id });
  const responseCount = await db.collection('confessions').countDocuments({ dailyQuestionId: id, status: 'visible' });
  return { question: { ...updated, responseCount } };
}));

app.delete('/api/admin/daily-questions/:id', adminAuth, wrap(async (req) => {
  const id = pid(req);
  const db = getDb();
  const res = await db.collection('daily_questions').deleteOne({ id });
  if (!res.deletedCount) bad('Daily question not found.', 404);
  return { ok: true };
}));

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin.html')));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) {
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return res.status(err.status).json({ error: err.message });
  }
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return res.status(400).json({ error: 'That request could not be read.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Try again.' });
});

if (!process.env.VERCEL && require.main === module) {
  ensureConnected().then(() => {
    app.listen(PORT, () => {
      console.log(`Afterthought running at http://localhost:${PORT}`);
      console.log(`Moderation: http://localhost:${PORT}/admin  (token: ${process.env.ADMIN_TOKEN ? '[from ADMIN_TOKEN]' : ADMIN_TOKEN})`);
    });
  }).catch((error) => {
    console.error(`MongoDB connection failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = app;
