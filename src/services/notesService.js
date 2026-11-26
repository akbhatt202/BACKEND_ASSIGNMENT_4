const { getNotesCollection } = require('../config/database');
const AppError = require('../utils/AppError');
const { parseObjectId, validateNoteInput } = require('../utils/validation');
const { eventManager, EVENTS } = require('../events/eventManager');

/**
 * Formats a MongoDB note document into a clean API response object.
 * @param {Record<string, unknown>} doc
 */
function formatNote(doc) {
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    title: doc.title,
    content: doc.content,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Creates a note owned by the authenticated user.
 * @param {string} userId
 * @param {Record<string, unknown>} payload
 */
async function createNote(userId, payload) {
  const ownerId = parseObjectId(userId, 'user ID');
  const { title, content } = validateNoteInput(payload, { partial: false });

  const now = new Date();
  const noteDoc = {
    userId: ownerId,
    title,
    content,
    createdAt: now,
    updatedAt: now,
  };

  const notes = getNotesCollection();
  const result = await notes.insertOne(noteDoc);

  const created = formatNote({
    ...noteDoc,
    _id: result.insertedId,
  });

  eventManager.emitEvent(EVENTS.NOTE_CREATED, {
    noteId: created.id,
    userId: created.userId,
    title: created.title,
  });

  return created;
}

/**
 * Retrieves all notes belonging to the authenticated user.
 * @param {string} userId
 */
async function getUserNotes(userId) {
  const ownerId = parseObjectId(userId, 'user ID');
  const notes = getNotesCollection();

  const docs = await notes
    .find({ userId: ownerId })
    .sort({ createdAt: -1 })
    .toArray();

  return docs.map(formatNote);
}

/**
 * Retrieves a single note only if it exists and is owned by the authenticated user.
 * @param {string} noteId
 * @param {string} userId
 */
async function getNoteById(noteId, userId) {
  const objectNoteId = parseObjectId(noteId, 'note ID');
  const ownerId = parseObjectId(userId, 'user ID');
  const notes = getNotesCollection();

  const doc = await notes.findOne({ _id: objectNoteId, userId: ownerId });
  if (!doc) {
    throw new AppError('Note not found.', 404);
  }

  return formatNote(doc);
}

/**
 * Updates a note only if it exists and is owned by the authenticated user.
 * @param {string} noteId
 * @param {string} userId
 * @param {Record<string, unknown>} payload
 */
async function updateNote(noteId, userId, payload) {
  const objectNoteId = parseObjectId(noteId, 'note ID');
  const ownerId = parseObjectId(userId, 'user ID');
  const updates = validateNoteInput(payload, { partial: true });

  const notes = getNotesCollection();
  const updatedDoc = await notes.findOneAndUpdate(
    { _id: objectNoteId, userId: ownerId },
    {
      $set: {
        ...updates,
        updatedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  );

  if (!updatedDoc) {
    throw new AppError('Note not found.', 404);
  }

  const formatted = formatNote(updatedDoc);

  eventManager.emitEvent(EVENTS.NOTE_UPDATED, {
    noteId: formatted.id,
    userId: formatted.userId,
  });

  return formatted;
}

/**
 * Deletes a note only if it exists and is owned by the authenticated user.
 * @param {string} noteId
 * @param {string} userId
 */
async function deleteNote(noteId, userId) {
  const objectNoteId = parseObjectId(noteId, 'note ID');
  const ownerId = parseObjectId(userId, 'user ID');
  const notes = getNotesCollection();

  const deletedDoc = await notes.findOneAndDelete({
    _id: objectNoteId,
    userId: ownerId,
  });

  if (!deletedDoc) {
    throw new AppError('Note not found.', 404);
  }

  eventManager.emitEvent(EVENTS.NOTE_DELETED, {
    noteId: String(deletedDoc._id),
    userId: String(deletedDoc.userId),
  });

  return { id: String(deletedDoc._id) };
}

module.exports = {
  createNote,
  getUserNotes,
  getNoteById,
  updateNote,
  deleteNote,
};
