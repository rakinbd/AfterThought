const dns = require('dns');
const { MongoClient } = require('mongodb');
const fs = require('fs');
const path = require('path');

dns.setServers(['8.8.8.8', '1.1.1.1']);

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const uri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DB;
const client = new MongoClient(uri || 'mongodb://127.0.0.1:27017', {
  serverSelectionTimeoutMS: 10000,
});

let database;

const CATEGORIES = [
  { slug: 'love', label: 'Love', emoji: '❤️', sort: 0 },
  { slug: 'secret', label: 'Secret', emoji: '🤫', sort: 1 },
  { slug: 'heartbreak', label: 'Heartbreak', emoji: '💔', sort: 2 },
  { slug: 'life_story', label: 'Life Story', emoji: '📖', sort: 3 },
  { slug: 'friendship', label: 'Friendship', emoji: '🫂', sort: 4 },
  { slug: 'regret', label: 'Regret', emoji: '💭', sort: 5 },
  { slug: 'fantasy', label: 'Fantasy', emoji: '✨', sort: 6 },
];

async function connect() {
  if (!uri) throw new Error('MONGODB_URI is required. Add your MongoDB Atlas connection string to .env.');
  await client.connect();
  database = client.db(databaseName || undefined);
  try {
    await database.createCollection('counters');
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  // Allow duplicate usernames (distinguished by different passwords)
  try {
    const accIndexes = await database.collection('accounts').indexes();
    const uIdx = accIndexes.find((idx) => idx.name === 'usernameKey_1' && idx.unique);
    if (uIdx) await database.collection('accounts').dropIndex('usernameKey_1');
  } catch (err) {
    if (err.codeName !== 'NamespaceNotFound' && err.code !== 26 && err.code !== 27) throw err;
  }

  await Promise.all([
    database.collection('categories').createIndex({ slug: 1 }, { unique: true }),
    database.collection('categories').createIndex({ sort: 1 }),
    database.collection('sessions').createIndex({ id: 1 }, { unique: true }),
    database.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true }),
    database.collection('confessions').createIndex({ id: 1 }, { unique: true }),
    database.collection('confessions').createIndex({ category: 1, status: 1, createdAt: -1, id: -1 }),
    database.collection('confessions').createIndex({ status: 1, createdAt: -1, id: -1 }),
    database.collection('confessions').createIndex({ sessionId: 1, status: 1 }),
    database.collection('confessions').createIndex({ dailyQuestionId: 1, status: 1, createdAt: -1 }),
    database.collection('confessions').createIndex({ dailyQuestionId: 1, sessionId: 1, status: 1 }),
    database.collection('daily_questions').createIndex({ id: 1 }, { unique: true }),
    database.collection('daily_questions').createIndex({ scheduledDate: 1, active: 1 }),
    database.collection('daily_questions').createIndex({ createdAt: -1 }),
    database.collection('notifications').createIndex({ id: 1 }, { unique: true }),
    database.collection('notifications').createIndex({ userId: 1, read: 1, createdAt: -1 }),
    database.collection('notifications').createIndex({ userId: 1, createdAt: -1 }),
    database.collection('notifications').createIndex({ userId: 1, dedupeKey: 1 }, { unique: true, sparse: true }),
    database.collection('notifications').createIndex({ confessionId: 1 }),
    database.collection('notifications').createIndex({ commentId: 1 }),
    database.collection('feedback').createIndex({ id: 1 }, { unique: true }),
    database.collection('feedback').createIndex({ status: 1, createdAt: -1 }),
    database.collection('feedback').createIndex({ userId: 1, createdAt: -1 }),
    database.collection('accounts').createIndex({ blocked: 1 }),
    database.collection('accounts').createIndex({ countryCode: 1 }),
    database.collection('comments').createIndex({ id: 1 }, { unique: true }),
    database.collection('comments').createIndex({ confessionId: 1, status: 1, createdAt: 1, id: 1 }),
    database.collection('comments').createIndex({ sessionId: 1, status: 1, createdAt: -1 }),
    database.collection('comments').createIndex({ parentId: 1 }),
    database.collection('reactions').createIndex({ confessionId: 1, sessionId: 1 }, { unique: true }),
    database.collection('reactions').createIndex({ sessionId: 1, createdAt: -1 }),
    database.collection('reactions').createIndex({ confessionId: 1, type: 1 }),
    database.collection('bookmarks').createIndex({ confessionId: 1, sessionId: 1 }, { unique: true }),
    database.collection('bookmarks').createIndex({ sessionId: 1, createdAt: -1 }),
    database.collection('comment_reactions').createIndex({ commentId: 1, sessionId: 1 }, { unique: true }),
    database.collection('comment_reactions').createIndex({ commentId: 1 }),
    database.collection('poll_votes').createIndex({ confessionId: 1, sessionId: 1 }, { unique: true }),
    database.collection('poll_votes').createIndex({ confessionId: 1, optionIndex: 1 }),
    database.collection('mutes').createIndex({ sessionId: 1, mutedSessionId: 1 }, { unique: true }),
    database.collection('mutes').createIndex({ sessionId: 1, createdAt: -1 }),
    database.collection('reports').createIndex({ targetType: 1, targetId: 1, reporterId: 1 }, { unique: true }),
    database.collection('reports').createIndex({ status: 1, targetType: 1, targetId: 1 }),
    database.collection('accounts').createIndex({ id: 1 }, { unique: true }),
    database.collection('accounts').createIndex({ usernameKey: 1 }),
    database.collection('auth_sessions').createIndex({ id: 1 }, { unique: true }),
    database.collection('auth_sessions').createIndex({ tokenHash: 1 }, { unique: true }),
    database.collection('auth_sessions').createIndex({ userId: 1 }),
    database.collection('auth_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('dilemmas').createIndex({ id: 1 }, { unique: true }),
    database.collection('dilemmas').createIndex({ status: 1, createdAt: -1, id: -1 }),
    database.collection('dilemmas').createIndex({ category: 1, status: 1, createdAt: -1 }),
    database.collection('dilemmas').createIndex({ userId: 1, status: 1, createdAt: -1 }),
    database.collection('dilemmas').createIndex({ featuredDate: 1 }),
    database.collection('dilemma_options').createIndex({ id: 1 }, { unique: true }),
    database.collection('dilemma_options').createIndex({ dilemmaId: 1, sortOrder: 1 }),
    database.collection('dilemma_votes').createIndex({ id: 1 }, { unique: true }),
    database.collection('dilemma_votes').createIndex({ dilemmaId: 1, userId: 1 }, { unique: true }),
    database.collection('dilemma_votes').createIndex({ dilemmaId: 1, optionId: 1 }),
    database.collection('dilemma_votes').createIndex({ userId: 1, createdAt: -1 }),
    database.collection('dilemma_comments').createIndex({ id: 1 }, { unique: true }),
    database.collection('dilemma_comments').createIndex({ dilemmaId: 1, status: 1, createdAt: 1, id: 1 }),
    database.collection('dilemma_comments').createIndex({ userId: 1, status: 1, createdAt: -1 }),
    database.collection('dilemma_comments').createIndex({ parentId: 1 }),
    database.collection('dilemma_comment_reactions').createIndex({ id: 1 }, { unique: true }),
    database.collection('dilemma_comment_reactions').createIndex({ commentId: 1, userId: 1 }, { unique: true }),
    database.collection('dilemma_comment_reactions').createIndex({ commentId: 1, reactionType: 1 }),
    database.collection('dilemma_reports').createIndex({ id: 1 }, { unique: true }),
    database.collection('dilemma_reports').createIndex({ targetType: 1, dilemmaId: 1, commentId: 1, reporterId: 1 }, { unique: true }),
    database.collection('dilemma_reports').createIndex({ status: 1, createdAt: -1 }),
  ]);

  await database.collection('categories').bulkWrite(CATEGORIES.map((category) => ({
    updateOne: {
      filter: { slug: category.slug },
      update: { $setOnInsert: category },
      upsert: true,
    },
  })));
  return database;
}

function getDb() {
  if (!database) throw new Error('MongoDB has not been connected.');
  return database;
}

async function nextId(name, options = {}) {
  const result = await getDb().collection('counters').findOneAndUpdate(
    { _id: name },
    { $inc: { sequence: 1 } },
    { upsert: true, returnDocument: 'after', ...options },
  );
  return result.sequence;
}

async function withTransaction(operation) {
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  client,
  connect,
  dataDir,
  getDb,
  nextId,
  withTransaction,
};
