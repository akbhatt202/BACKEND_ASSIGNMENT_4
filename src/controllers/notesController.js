const notesService = require('../services/notesService');

/**
 * POST /api/notes
 */
async function createNote(req, res, next) {
  try {
    const note = await notesService.createNote(req.user.id, req.body);
    return res.status(201).json({
      success: true,
      message: 'Note created successfully',
      data: { note },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/notes
 */
async function getNotes(req, res, next) {
  try {
    const notes = await notesService.getUserNotes(req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Notes retrieved successfully',
      data: {
        count: notes.length,
        notes,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/notes/:id
 */
async function getNoteById(req, res, next) {
  try {
    const note = await notesService.getNoteById(req.params.id, req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Note retrieved successfully',
      data: { note },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/notes/:id
 */
async function updateNote(req, res, next) {
  try {
    const note = await notesService.updateNote(req.params.id, req.user.id, req.body);
    return res.status(200).json({
      success: true,
      message: 'Note updated successfully',
      data: { note },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/notes/:id
 */
async function deleteNote(req, res, next) {
  try {
    const deleted = await notesService.deleteNote(req.params.id, req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Note deleted successfully',
      data: deleted,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createNote,
  getNotes,
  getNoteById,
  updateNote,
  deleteNote,
};
