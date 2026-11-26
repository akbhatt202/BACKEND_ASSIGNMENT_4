const { eventManager } = require('../events/eventManager');

/**
 * GET /api/chat/info (Authenticated)
 * Provides Socket.IO connection instructions and current event-driven chat activity stats.
 */
function getChatInfo(req, res) {
  const activity = eventManager.getActivitySummary();

  return res.status(200).json({
    success: true,
    message: 'Socket.IO chat service metadata retrieved successfully',
    data: {
      transport: 'Socket.IO',
      authentication: 'JWT required via handshake auth.token or Authorization Bearer header',
      events: {
        clientToServer: ['joinRoom', 'sendMessage'],
        serverToClient: ['userJoined', 'messageReceived', 'userDisconnected', 'errorMessage'],
      },
      totalMessagesSentSinceStart: activity.counts.chatMessageSent || 0,
      persistence: false,
    },
  });
}

/**
 * GET /api/users/events (Admin only)
 * Exposes the EventEmitter-powered activity summary for demonstration and monitoring.
 */
function getEventAudit(req, res) {
  const activity = eventManager.getActivitySummary();

  return res.status(200).json({
    success: true,
    message: 'Event activity summary retrieved successfully',
    data: activity,
  });
}

module.exports = {
  getChatInfo,
  getEventAudit,
};
