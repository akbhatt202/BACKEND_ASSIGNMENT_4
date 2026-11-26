/**
 * Centralized Express error-handling middleware.
 * Produces a consistent JSON error structure without leaking secrets or stack traces.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error.';

  // Malformed JSON request body from express.json()
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err)) {
    statusCode = 400;
    message = 'Invalid JSON payload in request body.';
  } else if (err.code === 11000) {
    statusCode = 409;
    message = 'A record with this unique value already exists.';
  } else if (err.name === 'BSONError' || err.name === 'BSONTypeError') {
    statusCode = 400;
    message = 'Invalid ID format.';
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired.';
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token.';
  } else if (statusCode >= 500) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.message);
    if (process.env.NODE_ENV === 'production') {
      message = 'Internal server error.';
    }
  }

  const response = {
    success: false,
    message,
  };

  if (Array.isArray(err.details) && err.details.length > 0 && statusCode < 500) {
    response.errors = err.details;
  }

  res.status(statusCode).json(response);
}

module.exports = errorHandler;
