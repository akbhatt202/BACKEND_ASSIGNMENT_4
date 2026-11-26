const { EventEmitter } = require('events');

const EVENTS = Object.freeze({
  USER_REGISTERED: 'userRegistered',
  USER_LOGGED_IN: 'userLoggedIn',
  NOTE_CREATED: 'noteCreated',
  NOTE_UPDATED: 'noteUpdated',
  NOTE_DELETED: 'noteDeleted',
  CHAT_MESSAGE_SENT: 'chatMessageSent',
});

const MAX_AUDIT_HISTORY = 100;

class EventManager extends EventEmitter {
  constructor() {
    super();
    this.listenersInitialized = false;
    this.auditLog = [];
    this.eventCounts = {
      [EVENTS.USER_REGISTERED]: 0,
      [EVENTS.USER_LOGGED_IN]: 0,
      [EVENTS.NOTE_CREATED]: 0,
      [EVENTS.NOTE_UPDATED]: 0,
      [EVENTS.NOTE_DELETED]: 0,
      [EVENTS.CHAT_MESSAGE_SENT]: 0,
    };
  }

  /**
   * Emits a domain event safely without letting listener failures crash the caller.
   * @param {string} eventName
   * @param {Record<string, unknown>} payload
   */
  emitEvent(eventName, payload = {}) {
    try {
      this.emit(eventName, {
        ...payload,
        timestamp: payload.timestamp || new Date().toISOString(),
      });
    } catch (error) {
      console.error(`[EventManager] Error while handling event "${eventName}":`, error.message);
    }
  }

  /**
   * Records an event in the in-memory activity audit trail.
   * @param {string} eventName
   * @param {Record<string, unknown>} summary
   */
  recordAudit(eventName, summary) {
    this.eventCounts[eventName] = (this.eventCounts[eventName] || 0) + 1;
    this.auditLog.unshift({
      event: eventName,
      ...summary,
    });
    if (this.auditLog.length > MAX_AUDIT_HISTORY) {
      this.auditLog.length = MAX_AUDIT_HISTORY;
    }
  }

  /**
   * Registers built-in event listeners once, preventing duplicate registrations.
   */
  initializeListeners() {
    if (this.listenersInitialized) {
      return;
    }

    this.on(EVENTS.USER_REGISTERED, (data) => {
      this.recordAudit(EVENTS.USER_REGISTERED, {
        userId: data.userId,
        username: data.username,
        role: data.role,
        timestamp: data.timestamp,
      });
      console.log(
        `[EVENT:${EVENTS.USER_REGISTERED}] New user registered: ${data.username} (id=${data.userId}, role=${data.role}) at ${data.timestamp}`
      );
    });

    this.on(EVENTS.USER_LOGGED_IN, (data) => {
      this.recordAudit(EVENTS.USER_LOGGED_IN, {
        userId: data.userId,
        username: data.username,
        role: data.role,
        timestamp: data.timestamp,
      });
      console.log(
        `[EVENT:${EVENTS.USER_LOGGED_IN}] User authenticated: ${data.username} (id=${data.userId}) at ${data.timestamp}`
      );
    });

    this.on(EVENTS.NOTE_CREATED, (data) => {
      this.recordAudit(EVENTS.NOTE_CREATED, {
        noteId: data.noteId,
        userId: data.userId,
        title: data.title,
        timestamp: data.timestamp,
      });
      console.log(
        `[EVENT:${EVENTS.NOTE_CREATED}] Note "${data.title}" (id=${data.noteId}) created by user=${data.userId} at ${data.timestamp}`
      );
    });

    this.on(EVENTS.NOTE_UPDATED, (data) => {
      this.recordAudit(EVENTS.NOTE_UPDATED, {
        noteId: data.noteId,
        userId: data.userId,
        timestamp: data.timestamp,
      });
      console.log(
        `[EVENT:${EVENTS.NOTE_UPDATED}] Note (id=${data.noteId}) updated by user=${data.userId} at ${data.timestamp}`
      );
    });

    this.on(EVENTS.NOTE_DELETED, (data) => {
      this.recordAudit(EVENTS.NOTE_DELETED, {
        noteId: data.noteId,
        userId: data.userId,
        timestamp: data.timestamp,
      });
      console.log(
        `[EVENT:${EVENTS.NOTE_DELETED}] Note (id=${data.noteId}) deleted by user=${data.userId} at ${data.timestamp}`
      );
    });

    this.on(EVENTS.CHAT_MESSAGE_SENT, (data) => {
      this.recordAudit(EVENTS.CHAT_MESSAGE_SENT, {
        room: data.room,
        sender: data.sender,
        userId: data.userId,
        timestamp: data.timestamp,
      });
      console.log(
        `[EVENT:${EVENTS.CHAT_MESSAGE_SENT}] Chat message in room "${data.room}" by ${data.sender} at ${data.timestamp}`
      );
    });

    this.on('error', (error) => {
      console.error('[EventManager] Unhandled emitter error:', error.message);
    });

    this.listenersInitialized = true;
  }

  /**
   * Returns current event counts and recent activity log (safe for admin inspection).
   */
  getActivitySummary() {
    return {
      counts: { ...this.eventCounts },
      recentEvents: [...this.auditLog],
    };
  }
}

const eventManager = new EventManager();
eventManager.initializeListeners();

module.exports = {
  eventManager,
  EVENTS,
};
