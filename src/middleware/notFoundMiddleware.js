const AppError = require('../utils/AppError');

/**
 * Handles requests to undefined API routes.
 */
function notFoundHandler(req, res, next) {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found.`, 404));
}

module.exports = notFoundHandler;
