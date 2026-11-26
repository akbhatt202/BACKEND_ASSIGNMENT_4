const { MongoClient } = require('mongodb');

let client = null;
let db = null;

/**
 * Ensures required collections, schema validators, and indexes exist.
 * @param {import('mongodb').Db} database
 */
async function ensureCollectionsAndIndexes(database) {
  const existingCollections = await database
    .listCollections({}, { nameOnly: true })
    .toArray();
  const names = new Set(existingCollections.map((c) => c.name));

  if (!names.has('users')) {
    await database.createCollection('users', {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['username', 'email', 'passwordHash', 'role', 'createdAt'],
          properties: {
            username: { bsonType: 'string', minLength: 2 },
            email: { bsonType: 'string', minLength: 3 },
            passwordHash: { bsonType: 'string', minLength: 10 },
            role: { enum: ['user', 'admin'] },
            createdAt: { bsonType: 'date' },
            updatedAt: { bsonType: 'date' },
          },
        },
      },
    });
  }

  if (!names.has('notes')) {
    await database.createCollection('notes', {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['userId', 'title', 'content', 'createdAt', 'updatedAt'],
          properties: {
            userId: { bsonType: 'objectId' },
            title: { bsonType: 'string', minLength: 1 },
            content: { bsonType: 'string', minLength: 1 },
            createdAt: { bsonType: 'date' },
            updatedAt: { bsonType: 'date' },
          },
        },
      },
    });
  }

  await database.collection('users').createIndex({ email: 1 }, { unique: true, name: 'unique_email' });
  await database.collection('notes').createIndex({ userId: 1, createdAt: -1 }, { name: 'notes_by_user_recent' });
}

/**
 * Connects to MongoDB using a single pooled MongoClient instance.
 * @param {string} uri
 * @returns {Promise<import('mongodb').Db>}
 */
async function connectDatabase(uri) {
  if (db) {
    return db;
  }

  if (!uri) {
    throw new Error('MongoDB connection URI is missing.');
  }

  const newClient = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
  });

  try {
    await newClient.connect();
    await newClient.db().command({ ping: 1 });
    client = newClient;
    db = newClient.db();
    await ensureCollectionsAndIndexes(db);
    return db;
  } catch (err) {
    await newClient.close().catch(() => {});
    throw err;
  }
}

/**
 * Returns the active MongoDB Db instance.
 * @returns {import('mongodb').Db}
 */
function getDb() {
  if (!db) {
    throw new Error('Database has not been initialized. Call connectDatabase() first.');
  }
  return db;
}

/**
 * Returns the users collection.
 */
function getUsersCollection() {
  return getDb().collection('users');
}

/**
 * Returns the notes collection.
 */
function getNotesCollection() {
  return getDb().collection('notes');
}

/**
 * Allows injecting a database instance for isolated testing.
 * @param {import('mongodb').Db | null} testDb
 */
function setDatabaseForTesting(testDb) {
  db = testDb;
}

/**
 * Closes the MongoDB connection gracefully.
 */
async function closeDatabase() {
  if (client) {
    await client.close();
    client = null;
  }
  db = null;
}

module.exports = {
  connectDatabase,
  getDb,
  getUsersCollection,
  getNotesCollection,
  setDatabaseForTesting,
  closeDatabase,
};
