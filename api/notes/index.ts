import { createHash } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { prisma } from '../_lib/prisma.js';
import { HttpError, handle, readJsonBody } from '../_lib/http.js';
import { importNoteSchema, sanitizeContent, toApiNote, toNoteData, validateCreatePayload } from '../_lib/notes.js';
import { requireAuth } from '../_lib/auth.js';

/** Per request; the web app sends larger backups in several batches. */
const MAX_IMPORT = 500;

const importSchema = z.object({
  notes: z.array(z.unknown()).max(MAX_IMPORT, `Import at most ${MAX_IMPORT} notes at a time.`).default([]),
});

const listNotes = async (userId: string, res: VercelResponse) => {
  const notes = await prisma.note.findMany({
    where: { userId },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
  });

  res.status(200).json({ notes: notes.map(toApiNote) });
};

/** Repeating a create with the same client id updates it, so a sync can be retried safely. */
const createNote = async (userId: string, req: VercelRequest, res: VercelResponse) => {
  const payload = validateCreatePayload(readJsonBody(req));
  const data = toNoteData(payload);
  const existing = payload.id ? await prisma.note.findUnique({ where: { id: payload.id } }) : null;

  if (existing) {
    if (existing.userId !== userId) throw new HttpError(409, 'That note id is already in use.', 'note_id_taken');
    const updated = await prisma.note.update({ where: { id: existing.id }, data });
    res.status(200).json({ note: toApiNote(updated) });
    return;
  }

  const created = await prisma.note.create({
    data: {
      ...(payload.id ? { id: payload.id } : {}),
      userId,
      ...data,
      ...(payload.createdAt ? { createdAt: new Date(payload.createdAt) } : {}),
    },
  });
  res.status(201).json({ note: toApiNote(created) });
};

/** Id for an imported note whose own id belongs to another account; stable, so re-importing skips it. */
const derivedId = (userId: string, id: string): string =>
  `imp-${createHash('sha256').update(`${userId}:${id}`).digest('hex').slice(0, 32)}`;

/** Adds the notes this account does not have yet. Existing notes are never changed. */
const importNotes = async (userId: string, req: VercelRequest, res: VercelResponse) => {
  const { notes } = importSchema.parse(readJsonBody(req));

  const valid = notes.flatMap((raw) => {
    const parsed = importNoteSchema.safeParse(raw);
    return parsed.success ? [{ ...parsed.data, content: sanitizeContent(parsed.data.content) }] : [];
  });

  const candidates = valid.flatMap((note) => (note.id ? [note.id, derivedId(userId, note.id)] : []));
  const found = candidates.length
    ? await prisma.note.findMany({ where: { id: { in: candidates } }, select: { id: true, userId: true } })
    : [];
  const owners = new Map(found.map((note) => [note.id, note.userId]));

  const seen = new Set<string>();
  const rows = valid.flatMap((note) => {
    const id = note.id && owners.has(note.id) && owners.get(note.id) !== userId ? derivedId(userId, note.id) : note.id;
    if (id) {
      if (owners.has(id) || seen.has(id)) return [];
      seen.add(id);
    }
    return [
      {
        ...(id ? { id } : {}),
        userId,
        ...toNoteData(note),
        ...(note.createdAt ? { createdAt: new Date(note.createdAt) } : {}),
        ...(note.updatedAt ? { updatedAt: new Date(note.updatedAt) } : {}),
      },
    ];
  });

  if (rows.length > 0) await prisma.note.createMany({ data: rows });

  res.status(200).json({ imported: rows.length, skipped: valid.length - rows.length, failed: notes.length - valid.length });
};

export default handle(['GET', 'POST'], async (req, res) => {
  const userId = requireAuth(req);
  if (req.method === 'GET') return listNotes(userId, res);
  if (req.query.action === 'import') return importNotes(userId, req, res);
  return createNote(userId, req, res);
});
