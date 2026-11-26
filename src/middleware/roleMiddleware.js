const AppError = require('../utils/AppError');

/**
 * Restricts route access to users whose role matches one of the allowed roles.
 * @param {...string} allowedRoles
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('Forbidden: you do not have permission to access this resource.', 403)
      );
    }

    return next();
  };
}

module.exports = authorizeRoles;
