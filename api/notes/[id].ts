import { prisma } from '../_lib/prisma.js';
import { HttpError, handle, readJsonBody } from '../_lib/http.js';
import { toApiNote, validatePatchPayload } from '../_lib/notes.js';
import { requireAuth } from '../_lib/auth.js';

export default handle(['GET', 'PATCH', 'DELETE'], async (req, res) => {
  const userId = requireAuth(req);
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!id) throw new HttpError(400, 'Missing note id.');

  const note = await prisma.note.findUnique({ where: { id } });
  // Same answer for "does not exist" and "belongs to someone else".
  if (!note || note.userId !== userId) throw new HttpError(404, 'Note not found.', 'not_found');

  if (req.method === 'GET') {
    res.status(200).json({ note: toApiNote(note) });
    return;
  }

  if (req.method === 'PATCH') {
    const { baseUpdatedAt, ...payload } = validatePatchPayload(readJsonBody(req));
    const data = {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.content !== undefined ? { content: payload.content } : {}),
      ...(payload.tags !== undefined ? { tagsJson: JSON.stringify(payload.tags) } : {}),
      ...(payload.isFavorite !== undefined ? { isFavorite: payload.isFavorite } : {}),
    };
    const changesText = data.title !== undefined || data.content !== undefined || data.tagsJson !== undefined;

    // Favouriting cannot destroy text, so only text changes are checked against the version they were made from.
    if (!baseUpdatedAt || !changesText) {
      const updated = await prisma.note.update({ where: { id }, data });
      res.status(200).json({ note: toApiNote(updated) });
      return;
    }

    // The condition is part of the write, so two devices saving at once cannot both win.
    const { count } = await prisma.note.updateMany({ where: { id, userId, updatedAt: new Date(baseUpdatedAt) }, data });
    const current = await prisma.note.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, 'Note not found.', 'not_found');

    // A retry of a save that did arrive is not a conflict.
    const alreadySaved = Object.entries(data).every(([key, value]) => current[key as keyof typeof data] === value);
    if (count === 0 && !alreadySaved) {
      throw new HttpError(409, 'This note changed on another device.', 'conflict', {}, { note: toApiNote(current) });
    }
    res.status(200).json({ note: toApiNote(current) });
    return;
  }

  await prisma.note.delete({ where: { id } });
  res.status(204).end();
});
