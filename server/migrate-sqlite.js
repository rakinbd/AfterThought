require('dotenv').config();

const fs = require('fs');
const path = require('path');
const SqliteDatabase = require('better-sqlite3');
const { connect, client, getDb } = require('./db');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const sqlitePath = path.join(dataDir, 'unsaid.db');
const sourceTables = [
  'sessions',
  'confessions',
  'comments',
  'reactions',
  'reports',
  'accounts',
  'auth_sessions',
];

function mapRows(rows, map) {
  return rows.map(map);
}

async function main() {
  if (!fs.existsSync(sqlitePath)) throw new Error(`SQLite database not found: ${sqlitePath}`);
  const sqlite = new SqliteDatabase(sqlitePath, { readonly: true });

  try {
    await connect();
    const mongo = getDb();
    for (const name of [...sourceTables, 'counters']) {
      if (await mongo.collection(name).countDocuments()) {
        throw new Error(`MongoDB collection "${name}" is not empty. Migration only runs against an unused database.`);
      }
    }

    const rows = Object.fromEntries(sourceTables.map((name) => [name, sqlite.prepare(`SELECT * FROM ${name}`).all()]));
    const categories = sqlite.prepare('SELECT slug, label, emoji, sort FROM categories ORDER BY sort').all();
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        const inserts = {
          sessions: mapRows(rows.sessions, (r) => ({ id: r.id, tokenHash: r.token_hash, displayName: r.display_name, createdAt: r.created_at })),
          confessions: mapRows(rows.confessions, (r) => ({
            id: r.id,
            sessionId: r.session_id,
            category: r.category,
            body: r.body,
            createdAt: r.created_at,
            editedAt: r.edited_at,
            status: r.status,
          })),
          comments: mapRows(rows.comments, (r) => ({
            id: r.id,
            confessionId: r.confession_id,
            sessionId: r.session_id,
            parentId: r.parent_id,
            body: r.body,
            createdAt: r.created_at,
            status: r.status,
          })),
          reactions: mapRows(rows.reactions, (r) => ({
            confessionId: r.confession_id,
            sessionId: r.session_id,
            type: r.type,
            createdAt: r.created_at,
          })),
          reports: mapRows(rows.reports, (r) => ({
            targetType: r.target_type,
            targetId: r.target_id,
            reason: r.reason,
            details: r.details,
            reporterId: r.reporter_id,
            status: r.status,
            createdAt: r.created_at,
          })),
          accounts: mapRows(rows.accounts, (r) => ({
            id: r.id,
            username: r.username,
            usernameKey: r.username_key,
            passwordHash: r.password_hash,
            recoveryHash: r.recovery_hash,
            createdAt: r.created_at,
          })),
          auth_sessions: mapRows(rows.auth_sessions, (r) => ({
            id: r.id,
            tokenHash: r.token_hash,
            csrfHash: r.csrf_hash,
            userId: r.user_id,
            createdAt: r.created_at,
            expiresAt: r.expires_at,
          })),
        };

        await mongo.collection('categories').deleteMany({}, { session });
        if (categories.length) await mongo.collection('categories').insertMany(categories, { session });
        for (const name of sourceTables) {
          if (inserts[name].length) await mongo.collection(name).insertMany(inserts[name], { session });
        }

        const counters = [
          ['sessions', rows.sessions],
          ['confessions', rows.confessions],
          ['comments', rows.comments],
          ['reports', rows.reports],
          ['auth_sessions', rows.auth_sessions],
        ].map(([name, values]) => ({
          _id: name,
          sequence: values.reduce((max, row) => Math.max(max, row.id || 0), 0),
        })).filter((counter) => counter.sequence > 0);
        if (counters.length) await mongo.collection('counters').insertMany(counters, { session });
      });
    } finally {
      await session.endSession();
    }

    console.log(`Imported ${sourceTables.reduce((sum, name) => sum + rows[name].length, 0)} records from ${sqlitePath}.`);
    console.log('The original SQLite database was left unchanged.');
  } finally {
    sqlite.close();
    await client.close();
  }
}

main().catch((error) => {
  console.error(`SQLite migration failed: ${error.message}`);
  process.exitCode = 1;
});
