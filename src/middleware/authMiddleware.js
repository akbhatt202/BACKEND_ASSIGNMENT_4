const AppError = require('../utils/AppError');
const { verifyToken } = require('../utils/generateToken');
const { isValidObjectId } = require('../utils/validation');

/**
 * Verifies the Bearer JWT in the Authorization header and attaches req.user.
 */
function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || typeof authHeader !== 'string') {
      return next(new AppError('Authentication token is missing.', 401));
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
      return next(new AppError('Invalid Authorization header format. Expected: Bearer <token>.', 401));
    }

    const token = parts[1];
    const decoded = verifyToken(token);

    if (!decoded || !decoded.id || !isValidObjectId(String(decoded.id)) || !decoded.role) {
      return next(new AppError('Invalid token payload.', 401));
    }

    req.user = {
      id: String(decoded.id),
      role: decoded.role,
      username: decoded.username || undefined,
    };

    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('Authentication token has expired. Please log in again.', 401));
    }
    if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
      return next(new AppError('Invalid authentication token.', 401));
    }
    return next(err);
  }
}

module.exports = authenticate;
