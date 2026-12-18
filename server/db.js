const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'unsaid.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS categories (
  slug  TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  emoji TEXT NOT NULL,
  sort  INTEGER NOT NULL
);

-- Stable internal author IDs. Account credentials and persistent sessions live separately.
CREATE TABLE IF NOT EXISTS sessions (
  id           INTEGER PRIMARY KEY,
  token_hash   TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS confessions (
  id         INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  category   TEXT NOT NULL REFERENCES categories(slug),
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  edited_at  INTEGER,
  status     TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','removed'))
);
CREATE INDEX IF NOT EXISTS idx_conf_cat_time ON confessions(category, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conf_time ON confessions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conf_session ON confessions(session_id);

CREATE TABLE IF NOT EXISTS comments (
  id            INTEGER PRIMARY KEY,
  confession_id INTEGER NOT NULL REFERENCES confessions(id) ON DELETE CASCADE,
  session_id    INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  parent_id     INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','removed'))
);
CREATE INDEX IF NOT EXISTS idx_comments_conf ON comments(confession_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_session ON comments(session_id);

-- The primary key makes duplicate reactions impossible: one reaction per session per confession.
CREATE TABLE IF NOT EXISTS reactions (
  confession_id INTEGER NOT NULL REFERENCES confessions(id) ON DELETE CASCADE,
  session_id    INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('love','support','feel_you','heartbroken')),
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (confession_id, session_id)
);
CREATE INDEX IF NOT EXISTS idx_reactions_session ON reactions(session_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('confession','comment')),
  target_id   INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  details     TEXT,
  reporter_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed','closed')),
  created_at  INTEGER NOT NULL,
  UNIQUE (target_type, target_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);

CREATE TABLE IF NOT EXISTS accounts (
  id            INTEGER PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  username      TEXT NOT NULL,
  username_key  TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id          INTEGER PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,
  csrf_hash   TEXT NOT NULL,
  user_id     INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
`);

const CATEGORIES = [
  ['love', 'Love', '❤️'],
  ['secret', 'Secret', '🤫'],
  ['heartbreak', 'Heartbreak', '💔'],
  ['life_story', 'Life Story', '📖'],
  ['friendship', 'Friendship', '🫂'],
  ['regret', 'Regret', '💭'],
];
const seed = db.prepare('INSERT OR IGNORE INTO categories (slug, label, emoji, sort) VALUES (?, ?, ?, ?)');
CATEGORIES.forEach((c, i) => seed.run(...c, i));

module.exports = { db, dataDir };
