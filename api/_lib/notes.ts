import sanitizeHtml from 'sanitize-html';
import { z } from 'zod';
import { mergeTags } from '../../shared/tags.js';

/** PostgreSQL cannot store NUL, so one stray character would fail every retry of the save. */
const withoutNul = (value: string): string => value.replaceAll('\u0000', '');
const titleSchema = z.string().transform(withoutNul).pipe(z.string().trim().max(180, 'Titles must be at most 180 characters.'));
const contentSchema = z.string().max(60000, 'This note is too long to sync (60,000 characters at most).').transform(withoutNul);
/** Tags are cleaned rather than refused: a tag must never stop a note from being saved. */
const tagsSchema = z.array(z.string()).max(200, 'Too many tags.').transform(mergeTags);
const idSchema = z.string().min(3).max(128);

const notesPayloadSchema = z.object({
  id: idSchema.optional(),
  title: titleSchema.default(''),
  content: contentSchema.default(''),
  tags: tagsSchema.default([]),
  isFavorite: z.boolean().optional(),
  createdAt: z.iso.datetime().optional(),
});

const notesPatchSchema = z.object({
  title: titleSchema.optional(),
  content: contentSchema.optional(),
  tags: tagsSchema.optional(),
  isFavorite: z.boolean().optional(),
  /** The `updatedAt` the text being sent was based on. */
  baseUpdatedAt: z.iso.datetime().optional(),
});

/** A note from a backup file: it keeps its own dates. */
export const importNoteSchema = notesPayloadSchema.extend({
  updatedAt: z.iso.datetime().optional(),
});

export type NotePayload = z.infer<typeof notesPayloadSchema>;
export type NotePatchPayload = z.infer<typeof notesPatchSchema>;

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    'p',
    'br',
    'strong',
    'em',
    'u',
    's',
    'ul',
    'ol',
    'li',
    'blockquote',
    'code',
    'pre',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'hr',
    'a',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    ol: ['start'],
  },
  allowedClasses: {
    code: ['language-*'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer nofollow' }),
  },
};

export const sanitizeContent = (html: string): string => sanitizeHtml(html, sanitizeOptions);

export const validateCreatePayload = (payload: unknown): NotePayload => {
  const parsed = notesPayloadSchema.parse(payload);
  return { ...parsed, content: sanitizeContent(parsed.content) };
};

export const validatePatchPayload = (payload: unknown): NotePatchPayload => {
  const parsed = notesPatchSchema.parse(payload);
  return { ...parsed, content: parsed.content ? sanitizeContent(parsed.content) : parsed.content };
};

/** Database columns for a validated create payload. */
export const toNoteData = (payload: NotePayload) => ({
  title: payload.title,
  content: payload.content,
  tagsJson: JSON.stringify(payload.tags),
  isFavorite: payload.isFavorite ?? false,
});

export type ApiNote = {
  id: string;
  title: string;
  content: string;
  tags: string[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
};

export const toApiNote = (note: {
  id: string;
  title: string;
  content: string;
  tagsJson: string;
  isFavorite: boolean;
  createdAt: Date;
  updatedAt: Date;
}): ApiNote => {
  let tags: string[] = [];

  try {
    const parsedTags = JSON.parse(note.tagsJson);
    if (Array.isArray(parsedTags)) {
      tags = parsedTags.filter((item) => typeof item === 'string');
    }
  } catch {
    tags = [];
  }

  return {
    id: note.id,
    title: note.title,
    content: note.content,
    tags,
    isFavorite: note.isFavorite,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
};
