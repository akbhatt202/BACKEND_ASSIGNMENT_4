const authService = require('../services/authService');

/**
 * POST /api/auth/signup
 */
async function signup(req, res, next) {
  try {
    const user = await authService.registerUser(req.body);
    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const { token, user } = await authService.loginUser(req.body);
    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/me
 */
async function getMe(req, res, next) {
  try {
    const user = await authService.getUserProfile(req.user.id);
    return res.status(200).json({
      success: true,
      message: 'User profile retrieved successfully',
      data: { user },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/users (Admin only)
 */
async function getAllUsers(req, res, next) {
  try {
    const users = await authService.getAllUsers();
    return res.status(200).json({
      success: true,
      message: 'Users retrieved successfully',
      data: {
        count: users.length,
        users,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  signup,
  login,
  getMe,
  getAllUsers,
};
