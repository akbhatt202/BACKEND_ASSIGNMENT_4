const bcrypt = require('bcrypt');
const { getUsersCollection } = require('../config/database');
const AppError = require('../utils/AppError');
const { generateToken } = require('../utils/generateToken');
const {
  validateSignupInput,
  validateLoginInput,
  parseObjectId,
} = require('../utils/validation');
const { eventManager, EVENTS } = require('../events/eventManager');

const BCRYPT_SALT_ROUNDS = 10;

/**
 * Maps a MongoDB user document to a safe public representation (never includes passwordHash).
 * @param {Record<string, unknown>} userDoc
 */
function formatUser(userDoc) {
  return {
    id: String(userDoc._id),
    username: userDoc.username,
    email: userDoc.email,
    role: userDoc.role,
  };
}

/**
 * Registers a new user with the default "user" role.
 * @param {Record<string, unknown>} payload
 */
async function registerUser(payload) {
  const { username, email, password } = validateSignupInput(payload);
  const users = getUsersCollection();

  const existingUser = await users.findOne({ email });
  if (existingUser) {
    throw new AppError('Email is already registered.', 409);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  const now = new Date();

  const newUserDoc = {
    username,
    email,
    passwordHash,
    role: 'user', // Always enforce default role; never trust client-supplied role
    createdAt: now,
    updatedAt: now,
  };

  let result;
  try {
    result = await users.insertOne(newUserDoc);
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError('Email is already registered.', 409);
    }
    throw err;
  }

  const createdUser = {
    id: String(result.insertedId),
    username,
    email,
    role: 'user',
  };

  eventManager.emitEvent(EVENTS.USER_REGISTERED, {
    userId: createdUser.id,
    username: createdUser.username,
    role: createdUser.role,
  });

  return createdUser;
}

/**
 * Authenticates a user by email and password and returns a JWT and user profile.
 * @param {Record<string, unknown>} payload
 */
async function loginUser(payload) {
  const { email, password } = validateLoginInput(payload);
  const users = getUsersCollection();

  const userDoc = await users.findOne({ email });
  if (!userDoc) {
    throw new AppError('Invalid email or password.', 401);
  }

  const isPasswordValid = await bcrypt.compare(password, userDoc.passwordHash);
  if (!isPasswordValid) {
    throw new AppError('Invalid email or password.', 401);
  }

  const user = formatUser(userDoc);
  const token = generateToken(user);

  eventManager.emitEvent(EVENTS.USER_LOGGED_IN, {
    userId: user.id,
    username: user.username,
    role: user.role,
  });

  return { token, user };
}

/**
 * Fetches a single user's profile by ID without exposing passwordHash.
 * @param {string} userId
 */
async function getUserProfile(userId) {
  const objectId = parseObjectId(userId, 'user ID');
  const users = getUsersCollection();

  const userDoc = await users.findOne(
    { _id: objectId },
    { projection: { passwordHash: 0 } }
  );

  if (!userDoc) {
    throw new AppError('User not found.', 404);
  }

  return {
    ...formatUser(userDoc),
    createdAt: userDoc.createdAt,
  };
}

/**
 * Returns all registered users without password hashes (for admin access).
 */
async function getAllUsers() {
  const users = getUsersCollection();
  const userDocs = await users
    .find({}, { projection: { passwordHash: 0 } })
    .sort({ createdAt: -1 })
    .toArray();

  return userDocs.map((doc) => ({
    ...formatUser(doc),
    createdAt: doc.createdAt,
  }));
}

module.exports = {
  registerUser,
  loginUser,
  getUserProfile,
  getAllUsers,
};
