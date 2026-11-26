const { ObjectId } = require('mongodb');
const AppError = require('./AppError');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checks whether a string is a valid 24-character MongoDB ObjectId.
 * @param {string} id
 * @returns {boolean}
 */
function isValidObjectId(id) {
  if (typeof id !== 'string') return false;
  if (!ObjectId.isValid(id)) return false;
  return String(new ObjectId(id)) === id;
}

/**
 * Parses and validates a MongoDB ObjectId string, throwing 400 on invalid input.
 * @param {string} id
 * @param {string} [label='ID']
 * @returns {ObjectId}
 */
function parseObjectId(id, label = 'ID') {
  if (!isValidObjectId(id)) {
    throw new AppError(`Invalid ${label} format.`, 400);
  }
  return new ObjectId(id);
}

/**
 * Validates signup payload and returns normalized fields.
 * @param {Record<string, unknown>} body
 * @returns {{ username: string, email: string, password: string }}
 */
function validateSignupInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400);
  }

  const errors = [];
  const rawUsername = typeof body.username === 'string' ? body.username.trim() : '';
  const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!rawUsername) {
    errors.push('Username is required.');
  } else if (rawUsername.length < 2 || rawUsername.length > 50) {
    errors.push('Username must be between 2 and 50 characters.');
  }

  if (!rawEmail) {
    errors.push('Email is required.');
  } else if (!EMAIL_REGEX.test(rawEmail)) {
    errors.push('Please provide a valid email address.');
  }

  if (!password) {
    errors.push('Password is required.');
  } else if (password.length < 6) {
    errors.push('Password must be at least 6 characters long.');
  } else if (password.length > 128) {
    errors.push('Password must not exceed 128 characters.');
  }

  if (errors.length > 0) {
    throw new AppError(errors[0], 400, errors);
  }

  return {
    username: rawUsername,
    email: rawEmail,
    password,
  };
}

/**
 * Validates login payload and returns normalized fields.
 * @param {Record<string, unknown>} body
 * @returns {{ email: string, password: string }}
 */
function validateLoginInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400);
  }

  const errors = [];
  const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!rawEmail) {
    errors.push('Email is required.');
  } else if (!EMAIL_REGEX.test(rawEmail)) {
    errors.push('Please provide a valid email address.');
  }

  if (!password) {
    errors.push('Password is required.');
  }

  if (errors.length > 0) {
    throw new AppError(errors[0], 400, errors);
  }

  return {
    email: rawEmail,
    password,
  };
}

/**
 * Validates note creation or update payload.
 * @param {Record<string, unknown>} body
 * @param {{ partial?: boolean }} [options]
 * @returns {{ title?: string, content?: string }}
 */
function validateNoteInput(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a valid JSON object.', 400);
  }

  const errors = [];
  const updates = {};

  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim()) {
      errors.push('Note title is required and must be a non-empty string.');
    } else if (body.title.trim().length > 200) {
      errors.push('Note title must not exceed 200 characters.');
    } else {
      updates.title = body.title.trim();
    }
  }

  if (!partial || body.content !== undefined) {
    if (typeof body.content !== 'string' || !body.content.trim()) {
      errors.push('Note content is required and must be a non-empty string.');
    } else if (body.content.trim().length > 10000) {
      errors.push('Note content must not exceed 10000 characters.');
    } else {
      updates.content = body.content.trim();
    }
  }

  if (partial && Object.keys(updates).length === 0 && errors.length === 0) {
    errors.push('Provide at least one field (title or content) to update.');
  }

  if (errors.length > 0) {
    throw new AppError(errors[0], 400, errors);
  }

  return updates;
}

module.exports = {
  isValidObjectId,
  parseObjectId,
  validateSignupInput,
  validateLoginInput,
  validateNoteInput,
};
