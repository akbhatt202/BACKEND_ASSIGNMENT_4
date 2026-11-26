const { verifyToken } = require('../utils/generateToken');
const { isValidObjectId } = require('../utils/validation');
const { eventManager, EVENTS } = require('../events/eventManager');

const ROOM_NAME_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

/**
 * Extracts a JWT from Socket.IO handshake auth, Authorization header, or query.
 * @param {import('socket.io').Socket} socket
 * @returns {string | null}
 */
function extractSocketToken(socket) {
  if (socket.handshake.auth && typeof socket.handshake.auth.token === 'string') {
    const raw = socket.handshake.auth.token.trim();
    return raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw;
  }

  const authHeader = socket.handshake.headers && socket.handshake.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  if (socket.handshake.query && typeof socket.handshake.query.token === 'string') {
    return socket.handshake.query.token.trim();
  }

  return null;
}

/**
 * Configures Socket.IO authentication middleware and real-time chat event handlers.
 * Note: Chat messages are transmitted in real time and are not persisted in MongoDB.
 * @param {import('socket.io').Server} io
 */
function initializeSocket(io) {
  io.use((socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error('Authentication error: JWT token is required.'));
      }

      const decoded = verifyToken(token);
      if (!decoded || !decoded.id || !isValidObjectId(String(decoded.id)) || !decoded.role) {
        return next(new Error('Authentication error: Invalid token payload.'));
      }

      socket.user = {
        id: String(decoded.id),
        role: decoded.role,
        username: decoded.username || `user_${String(decoded.id).slice(-6)}`,
      };

      return next();
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(new Error('Authentication error: Token has expired.'));
      }
      return next(new Error('Authentication error: Invalid JWT token.'));
    }
  });

  io.on('connection', (socket) => {
    const { id: userId, username, role } = socket.user;
    socket.data.joinedRooms = new Set();

    console.log(`[Socket.IO] Connected: ${username} (id=${userId}, role=${role}, socket=${socket.id})`);

    socket.on('joinRoom', (payload, ack) => {
      try {
        const roomName =
          typeof payload === 'string'
            ? payload.trim()
            : payload && typeof payload.room === 'string'
              ? payload.room.trim()
              : '';

        if (!roomName || !ROOM_NAME_REGEX.test(roomName)) {
          const errorPayload = {
            message: 'Invalid room name. Use 1-50 characters (letters, numbers, "_" or "-").',
            timestamp: new Date().toISOString(),
          };
          socket.emit('errorMessage', errorPayload);
          if (typeof ack === 'function') ack({ success: false, ...errorPayload });
          return;
        }

        socket.join(roomName);
        socket.data.joinedRooms.add(roomName);

        const joinedPayload = {
          room: roomName,
          sender: username,
          userId,
          message: `${username} joined room "${roomName}"`,
          timestamp: new Date().toISOString(),
        };

        io.to(roomName).emit('userJoined', joinedPayload);
        if (typeof ack === 'function') ack({ success: true, room: roomName });
      } catch (err) {
        socket.emit('errorMessage', {
          message: 'Failed to join chat room.',
          timestamp: new Date().toISOString(),
        });
      }
    });

    socket.on('sendMessage', (payload, ack) => {
      try {
        if (!payload || typeof payload !== 'object') {
          const errorPayload = {
            message: 'Message payload must be an object with "room" and "message".',
            timestamp: new Date().toISOString(),
          };
          socket.emit('errorMessage', errorPayload);
          if (typeof ack === 'function') ack({ success: false, ...errorPayload });
          return;
        }

        const roomName = typeof payload.room === 'string' ? payload.room.trim() : '';
        const text = typeof payload.message === 'string' ? payload.message.trim() : '';

        if (!roomName || !ROOM_NAME_REGEX.test(roomName)) {
          const errorPayload = {
            message: 'Valid "room" name is required to send a message.',
            timestamp: new Date().toISOString(),
          };
          socket.emit('errorMessage', errorPayload);
          if (typeof ack === 'function') ack({ success: false, ...errorPayload });
          return;
        }

        if (!socket.rooms.has(roomName)) {
          const errorPayload = {
            message: `You must join room "${roomName}" before sending messages to it.`,
            timestamp: new Date().toISOString(),
          };
          socket.emit('errorMessage', errorPayload);
          if (typeof ack === 'function') ack({ success: false, ...errorPayload });
          return;
        }

        if (!text || text.length > 2000) {
          const errorPayload = {
            message: 'Message must be a non-empty string up to 2000 characters.',
            timestamp: new Date().toISOString(),
          };
          socket.emit('errorMessage', errorPayload);
          if (typeof ack === 'function') ack({ success: false, ...errorPayload });
          return;
        }

        const messagePayload = {
          room: roomName,
          sender: username,
          message: text,
          timestamp: new Date().toISOString(),
        };

        io.to(roomName).emit('messageReceived', messagePayload);

        eventManager.emitEvent(EVENTS.CHAT_MESSAGE_SENT, {
          room: roomName,
          sender: username,
          userId,
          timestamp: messagePayload.timestamp,
        });

        if (typeof ack === 'function') ack({ success: true, data: messagePayload });
      } catch (err) {
        socket.emit('errorMessage', {
          message: 'Failed to send message.',
          timestamp: new Date().toISOString(),
        });
      }
    });

    socket.on('error', (err) => {
      console.error(`[Socket.IO] Socket error for ${username} (${socket.id}):`, err.message);
    });

    socket.on('disconnect', (reason) => {
      const timestamp = new Date().toISOString();
      console.log(
        `[Socket.IO] Disconnected: ${username} (id=${userId}, socket=${socket.id}, reason=${reason})`
      );

      for (const roomName of socket.data.joinedRooms) {
        io.to(roomName).emit('userDisconnected', {
          room: roomName,
          sender: username,
          userId,
          message: `${username} disconnected from room "${roomName}"`,
          timestamp,
        });
      }
    });
  });
}

module.exports = initializeSocket;
