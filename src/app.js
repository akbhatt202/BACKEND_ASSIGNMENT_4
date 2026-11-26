const express = require('express');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const notesRoutes = require('./routes/notesRoutes');
const chatController = require('./controllers/chatController');
const authenticate = require('./middleware/authMiddleware');
const notFoundHandler = require('./middleware/notFoundMiddleware');
const errorHandler = require('./middleware/errorMiddleware');

const app = express();

app.use(express.json({ limit: '1mb' }));

app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Secure Connect and Communication Platform API',
    data: {
      health: '/api/health',
      auth: '/api/auth',
      notes: '/api/notes',
      users: '/api/users',
    },
  });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server is healthy',
    data: {
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/notes', notesRoutes);
app.get('/api/chat/info', authenticate, chatController.getChatInfo);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
