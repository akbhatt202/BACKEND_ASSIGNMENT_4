const http = require('http');
const { Server } = require('socket.io');
const { loadEnv } = require('./config/env');
const { connectDatabase, closeDatabase } = require('./config/database');
const app = require('./app');
const initializeSocket = require('./sockets/socketHandler');

let httpServer = null;
let io = null;
let isShuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n[Server] Received ${signal}. Closing connections gracefully...`);

  try {
    if (io) {
      await new Promise((resolve) => io.close(() => resolve()));
    }
    if (httpServer && httpServer.listening) {
      await new Promise((resolve) => httpServer.close(() => resolve()));
    }
    await closeDatabase();
    console.log('[Server] Shutdown complete.');
    process.exit(exitCode);
  } catch (err) {
    console.error('[Server] Error during shutdown:', err.message);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  console.error('[Server] Unhandled Promise Rejection:', msg);
  shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught Exception:', err.message);
  shutdown('uncaughtException', 1);
});

async function startServer() {
  try {
    const config = loadEnv();

    console.log('[Database] Connecting to MongoDB...');
    await connectDatabase(config.mongodbUri);
    console.log('[Database] Connected to MongoDB successfully.');

    httpServer = http.createServer(app);
    io = new Server(httpServer, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST'],
      },
    });

    initializeSocket(io);

    httpServer.listen(config.port, () => {
      console.log(`[Server] Running in ${config.nodeEnv} mode on http://localhost:${config.port}`);
    });
  } catch (err) {
    console.error('[Startup Error]', err.message);
    await closeDatabase().catch(() => {});
    process.exit(1);
  }
}

startServer();
