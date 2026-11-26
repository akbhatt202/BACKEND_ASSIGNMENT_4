const jwt = require('jsonwebtoken');
const { getJwtConfig } = require('../config/env');

/**
 * Generates a signed JWT containing the user's id, role, and username.
 * @param {{ id?: string, _id?: unknown, role: string, username?: string }} user
 * @returns {string}
 */
function generateToken(user) {
  const { jwtSecret, jwtExpiresIn } = getJwtConfig();

  const userId = user.id ? String(user.id) : String(user._id);
  const payload = {
    id: userId,
    role: user.role,
  };

  if (user.username) {
    payload.username = user.username;
  }

  return jwt.sign(payload, jwtSecret, {
    expiresIn: jwtExpiresIn,
  });
}

/**
 * Verifies a JWT using the configured secret.
 * @param {string} token
 * @returns {{ id: string, role: string, username?: string, iat: number, exp: number }}
 */
function verifyToken(token) {
  const { jwtSecret } = getJwtConfig();
  return jwt.verify(token, jwtSecret);
}

module.exports = {
  generateToken,
  verifyToken,
};
