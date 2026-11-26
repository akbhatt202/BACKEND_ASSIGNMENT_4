const express = require('express');
const authController = require('../controllers/authController');
const chatController = require('../controllers/chatController');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');

const router = express.Router();

router.get('/', authenticate, authorizeRoles('admin'), authController.getAllUsers);
router.get('/events', authenticate, authorizeRoles('admin'), chatController.getEventAudit);

module.exports = router;
