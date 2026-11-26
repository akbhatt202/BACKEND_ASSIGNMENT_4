const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { ObjectId } = require('mongodb');
const { Server } = require('socket.io');

// Configure test environment before importing app/modules
process.env.JWT_SECRET = 'test_jwt_secret_key_for_unit_and_integration_tests';
process.env.JWT_EXPIRES_IN = '1h';
process.env.NODE_ENV = 'test';

const { setDatabaseForTesting } = require('../src/config/database');
const { eventManager, EVENTS } = require('../src/events/eventManager');
const { generateToken } = require('../src/utils/generateToken');
const app = require('../src/app');
const initializeSocket = require('../src/sockets/socketHandler');

/**
 * Lightweight in-memory MongoDB Collection double matching the subset of official
 * MongoDB driver operations used by this application (insertOne, findOne, find,
 * findOneAndUpdate, findOneAndDelete, updateOne).
 */
function createMemoryCollection({ uniqueFields = [] } = {}) {
  const docs = [];

  function matchesFilter(doc, filter) {
    return Object.entries(filter).every(([key, val]) => {
      const docVal = doc[key];
      if (val instanceof ObjectId && docVal instanceof ObjectId) {
        return docVal.equals(val);
      }
      return docVal === val;
    });
  }

  function applyProjection(doc, projection) {
    if (!projection) return { ...doc };
    const clone = { ...doc };
    for (const [key, include] of Object.entries(projection)) {
      if (include === 0) {
        delete clone[key];
      }
    }
    return clone;
  }

  return {
    docs,
    async insertOne(doc) {
      for (const field of uniqueFields) {
        if (docs.some((existing) => existing[field] === doc[field])) {
          const err = new Error(`E11000 duplicate key error collection: ${field}`);
          err.code = 11000;
          throw err;
        }
      }
      const inserted = { ...doc, _id: doc._id || new ObjectId() };
      docs.push(inserted);
      return { insertedId: inserted._id };
    },
    async findOne(filter, options = {}) {
      const found = docs.find((d) => matchesFilter(d, filter));
      if (!found) return null;
      return applyProjection(found, options.projection);
    },
    find(filter = {}, options = {}) {
      const matched = docs.filter((d) => matchesFilter(d, filter));
      let sortField = null;
      let sortDir = 1;
      const cursor = {
        sort(spec) {
          const entries = Object.entries(spec);
          if (entries.length > 0) {
            [sortField, sortDir] = entries[0];
          }
          return cursor;
        },
        async toArray() {
          const list = matched.map((d) => applyProjection(d, options.projection));
          if (sortField) {
            list.sort((a, b) => {
              const av = a[sortField] instanceof Date ? a[sortField].getTime() : a[sortField];
              const bv = b[sortField] instanceof Date ? b[sortField].getTime() : b[sortField];
              return (av - bv) * sortDir;
            });
          }
          return list;
        },
      };
      return cursor;
    },
    async findOneAndUpdate(filter, update, options = {}) {
      const idx = docs.findIndex((d) => matchesFilter(d, filter));
      if (idx === -1) return null;
      if (update.$set) {
        docs[idx] = { ...docs[idx], ...update.$set };
      }
      return applyProjection(docs[idx], options.projection);
    },
    async findOneAndDelete(filter) {
      const idx = docs.findIndex((d) => matchesFilter(d, filter));
      if (idx === -1) return null;
      const [removed] = docs.splice(idx, 1);
      return { ...removed };
    },
    async updateOne(filter, update) {
      const idx = docs.findIndex((d) => matchesFilter(d, filter));
      if (idx === -1) return { matchedCount: 0, modifiedCount: 0 };
      if (update.$set) {
        docs[idx] = { ...docs[idx], ...update.$set };
      }
      return { matchedCount: 1, modifiedCount: 1 };
    },
    clear() {
      docs.length = 0;
    },
  };
}

/**
 * Minimal Engine.IO v4 / Socket.IO v4 WebSocket test client using Node 24's built-in WebSocket.
 */
function connectSocketIO(port, token) {
  return new Promise((resolve, reject) => {
    const queryToken = token ? `&token=${encodeURIComponent(token)}` : '';
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket${queryToken}`);
    const listeners = new Map();
    let settled = false;

    const client = {
      ws,
      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event).push(fn);
      },
      once(event) {
        return new Promise((res) => {
          const wrapper = (payload) => {
            res(payload);
          };
          client.on(event, wrapper);
        });
      },
      emit(event, payload) {
        ws.send(`42${JSON.stringify([event, payload])}`);
      },
      close() {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      },
    };

    ws.addEventListener('message', (msgEvent) => {
      const data = String(msgEvent.data);

      // Engine.IO OPEN packet
      if (data.startsWith('0')) {
        const authPayload = token ? JSON.stringify({ token }) : '';
        ws.send(`40${authPayload}`);
        return;
      }

      // Engine.IO PING -> PONG
      if (data === '2') {
        ws.send('3');
        return;
      }

      // Socket.IO CONNECT ACK
      if (data.startsWith('40')) {
        if (!settled) {
          settled = true;
          resolve(client);
        }
        return;
      }

      // Socket.IO CONNECT_ERROR
      if (data.startsWith('44')) {
        const errPayload = JSON.parse(data.slice(2));
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error(errPayload.message || 'Socket authentication rejected'));
        }
        return;
      }

      // Socket.IO EVENT
      if (data.startsWith('42')) {
        const [eventName, payload] = JSON.parse(data.slice(2));
        const handlers = listeners.get(eventName) || [];
        handlers.forEach((fn) => fn(payload));
      }
    });

    ws.addEventListener('error', () => {
      if (!settled) {
        settled = true;
        reject(new Error('WebSocket connection error'));
      }
    });
  });
}

describe('Secure Connect Backend API & Real-Time Suite', () => {
  let server;
  let io;
  let baseUrl;
  let port;
  let usersCol;
  let notesCol;

  before(async () => {
    usersCol = createMemoryCollection({ uniqueFields: ['email'] });
    notesCol = createMemoryCollection();

    setDatabaseForTesting({
      collection(name) {
        if (name === 'users') return usersCol;
        if (name === 'notes') return notesCol;
        throw new Error(`Unknown collection: ${name}`);
      },
    });

    server = http.createServer(app);
    io = new Server(server, { cors: { origin: '*' } });
    initializeSocket(io);

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    setDatabaseForTesting(null);
    await new Promise((resolve) => io.close(() => resolve()));
    if (server.listening) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
  });

  beforeEach(() => {
    usersCol.clear();
    notesCol.clear();
  });

  async function request(path, { method = 'GET', body, token } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  }

  describe('Authentication & User Profile', () => {
    it('registers a new user, hashes password, forces role="user", and emits userRegistered', async () => {
      let emitted = null;
      const listener = (payload) => {
        emitted = payload;
      };
      eventManager.once(EVENTS.USER_REGISTERED, listener);

      try {
        const res = await request('/api/auth/signup', {
          method: 'POST',
          body: {
            username: 'victor',
            email: 'victor@example.com',
            password: 'password123',
            role: 'admin', // Must be ignored!
          },
        });

        assert.equal(res.status, 201);
        assert.equal(res.json.success, true);
        assert.equal(res.json.message, 'User registered successfully');
        assert.equal(res.json.user.username, 'victor');
        assert.equal(res.json.user.email, 'victor@example.com');
        assert.equal(res.json.user.role, 'user');
        assert.equal(res.json.user.passwordHash, undefined);
        assert.ok(res.json.user.id);

        // Verify stored hash is not plaintext
        assert.equal(usersCol.docs.length, 1);
        assert.notEqual(usersCol.docs[0].passwordHash, 'password123');
        assert.ok(usersCol.docs[0].passwordHash.startsWith('$2'));

        assert.ok(emitted);
        assert.equal(emitted.username, 'victor');
      } finally {
        eventManager.removeListener(EVENTS.USER_REGISTERED, listener);
      }
    });

    it('rejects duplicate email signup with 409', async () => {
      await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'victor', email: 'victor@example.com', password: 'password123' },
      });

      const dup = await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'victor2', email: 'VICTOR@example.com', password: 'password123' },
      });

      assert.equal(dup.status, 409);
      assert.equal(dup.json.success, false);
    });

    it('validates signup input fields', async () => {
      const badEmail = await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'victor', email: 'not-an-email', password: 'password123' },
      });
      assert.equal(badEmail.status, 400);

      const shortPass = await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'victor', email: 'victor@example.com', password: '123' },
      });
      assert.equal(shortPass.status, 400);
    });

    it('logs in with valid credentials and rejects invalid password', async () => {
      await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'victor', email: 'victor@example.com', password: 'password123' },
      });

      const badLogin = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'victor@example.com', password: 'wrongpassword' },
      });
      assert.equal(badLogin.status, 401);
      assert.equal(badLogin.json.success, false);

      const goodLogin = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'victor@example.com', password: 'password123' },
      });
      assert.equal(goodLogin.status, 200);
      assert.equal(goodLogin.json.message, 'Login successful');
      assert.ok(goodLogin.json.token);
      assert.equal(goodLogin.json.user.email, 'victor@example.com');
      assert.equal(goodLogin.json.user.passwordHash, undefined);
    });

    it('protects /api/auth/me against missing, invalid, and expired tokens', async () => {
      const noToken = await request('/api/auth/me');
      assert.equal(noToken.status, 401);

      const badToken = await request('/api/auth/me', { token: 'invalid.jwt.token' });
      assert.equal(badToken.status, 401);

      await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'victor', email: 'victor@example.com', password: 'password123' },
      });
      const login = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'victor@example.com', password: 'password123' },
      });

      const me = await request('/api/auth/me', { token: login.json.token });
      assert.equal(me.status, 200);
      assert.equal(me.json.data.user.email, 'victor@example.com');
      assert.equal(me.json.data.user.passwordHash, undefined);
    });
  });

  describe('Role-Based Access Control (RBAC)', () => {
    it('blocks normal users from GET /api/users with 403 and allows admin', async () => {
      await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'alice', email: 'alice@example.com', password: 'password123' },
      });
      const aliceLogin = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@example.com', password: 'password123' },
      });

      const forbidden = await request('/api/users', { token: aliceLogin.json.token });
      assert.equal(forbidden.status, 403);
      assert.equal(forbidden.json.success, false);

      // Promote user to admin in DB (simulating seedAdmin script)
      await usersCol.updateOne({ email: 'alice@example.com' }, { $set: { role: 'admin' } });
      const adminLogin = await request('/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@example.com', password: 'password123' },
      });

      const allowed = await request('/api/users', { token: adminLogin.json.token });
      assert.equal(allowed.status, 200);
      assert.equal(allowed.json.data.users.length, 1);
      assert.equal(allowed.json.data.users[0].passwordHash, undefined);
    });
  });

  describe('Secure Notes CRUD & Ownership Enforcement', () => {
    let userAToken;
    let userBToken;

    beforeEach(async () => {
      await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'userA', email: 'usera@example.com', password: 'password123' },
      });
      await request('/api/auth/signup', {
        method: 'POST',
        body: { username: 'userB', email: 'userb@example.com', password: 'password123' },
      });
      userAToken = (
        await request('/api/auth/login', {
          method: 'POST',
          body: { email: 'usera@example.com', password: 'password123' },
        })
      ).json.token;
      userBToken = (
        await request('/api/auth/login', {
          method: 'POST',
          body: { email: 'userb@example.com', password: 'password123' },
        })
      ).json.token;
    });

    it('creates, lists, reads, updates, and deletes notes with strict owner isolation', async () => {
      const created = await request('/api/notes', {
        method: 'POST',
        token: userAToken,
        body: { title: 'My First Note', content: 'This is my first note of web dev - III' },
      });
      assert.equal(created.status, 201);
      const noteId = created.json.data.note.id;

      // User B sees 0 notes and gets 404 on User A's note
      const bList = await request('/api/notes', { token: userBToken });
      assert.equal(bList.status, 200);
      assert.equal(bList.json.data.notes.length, 0);

      const bRead = await request(`/api/notes/${noteId}`, { token: userBToken });
      assert.equal(bRead.status, 404);

      const bUpdate = await request(`/api/notes/${noteId}`, {
        method: 'PUT',
        token: userBToken,
        body: { title: 'Hacked' },
      });
      assert.equal(bUpdate.status, 404);

      const bDelete = await request(`/api/notes/${noteId}`, {
        method: 'DELETE',
        token: userBToken,
      });
      assert.equal(bDelete.status, 404);

      // Owner can read, update, and delete
      const aList = await request('/api/notes', { token: userAToken });
      assert.equal(aList.status, 200);
      assert.equal(aList.json.data.notes.length, 1);

      const aUpdate = await request(`/api/notes/${noteId}`, {
        method: 'PUT',
        token: userAToken,
        body: { title: 'Updated Note' },
      });
      assert.equal(aUpdate.status, 200);
      assert.equal(aUpdate.json.data.note.title, 'Updated Note');

      const aDelete = await request(`/api/notes/${noteId}`, {
        method: 'DELETE',
        token: userAToken,
      });
      assert.equal(aDelete.status, 200);

      const aAfterDelete = await request(`/api/notes/${noteId}`, { token: userAToken });
      assert.equal(aAfterDelete.status, 404);
    });

    it('rejects invalid MongoDB note IDs with 400', async () => {
      const res = await request('/api/notes/not-a-valid-object-id', { token: userAToken });
      assert.equal(res.status, 400);
      assert.equal(res.json.success, false);
    });
  });

  describe('Error Handling & 404', () => {
    it('returns consistent 404 for unknown routes and 400 for malformed JSON', async () => {
      const missing = await request('/api/does-not-exist');
      assert.equal(missing.status, 404);
      assert.equal(missing.json.success, false);

      const malformed = await request('/api/auth/login', {
        method: 'POST',
        body: '{"email": "broken-json"',
      });
      assert.equal(malformed.status, 400);
      assert.equal(malformed.json.success, false);
    });
  });

  describe('Socket.IO Real-Time Chat & EventEmitter', () => {
    it('rejects unauthenticated sockets and allows authenticated room chat', async () => {
      await assert.rejects(
        () => connectSocketIO(port, null),
        /Authentication error/
      );

      const userId = new ObjectId().toString();
      const token = generateToken({ id: userId, role: 'user', username: 'victor' });

      const client = await connectSocketIO(port, token);

      const joinedPromise = client.once('userJoined');
      client.emit('joinRoom', { room: 'general' });
      const joined = await joinedPromise;
      assert.equal(joined.room, 'general');
      assert.equal(joined.sender, 'victor');

      const msgPromise = client.once('messageReceived');
      let chatEventEmitted = null;
      const chatListener = (p) => {
        chatEventEmitted = p;
      };
      eventManager.once(EVENTS.CHAT_MESSAGE_SENT, chatListener);

      try {
        client.emit('sendMessage', { room: 'general', message: 'Hello everyone!' });
        const msg = await msgPromise;

        assert.equal(msg.room, 'general');
        assert.equal(msg.sender, 'victor');
        assert.equal(msg.message, 'Hello everyone!');
        assert.ok(msg.timestamp);
        assert.ok(chatEventEmitted);
        assert.equal(chatEventEmitted.room, 'general');
      } finally {
        eventManager.removeListener(EVENTS.CHAT_MESSAGE_SENT, chatListener);
      }

      // Sending to a room not joined emits errorMessage
      const errPromise = client.once('errorMessage');
      client.emit('sendMessage', { room: 'vip', message: 'Should fail' });
      const errMsg = await errPromise;
      assert.match(errMsg.message, /must join room/i);

      client.close();
    });

    it('does not register duplicate EventEmitter listeners when initializeListeners is called again', () => {
      const beforeCount = eventManager.listenerCount(EVENTS.USER_REGISTERED);
      eventManager.initializeListeners();
      const afterCount = eventManager.listenerCount(EVENTS.USER_REGISTERED);
      assert.equal(beforeCount, 1);
      assert.equal(afterCount, 1);
    });
  });
});
