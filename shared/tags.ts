/** Tag rules used by both the web app and the API. No imports, so either build can include it. */
export const MAX_TAG_LENGTH = 32;
export const MAX_TAGS = 24;

/** NFC, lower case, letters (with their marks), numbers, `_` and `-`. Null when nothing usable is left. */
export const normalizeTag = (raw: string): string | null => {
  const cleaned = raw
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{M}\p{N}_-]/gu, '');
  // Cut by code points so a surrogate pair is never split.
  return Array.from(cleaned).slice(0, MAX_TAG_LENGTH).join('') || null;
};

export const mergeTags = (tags: string[]): string[] =>
  [...new Set(tags.map(normalizeTag).filter((tag): tag is string => tag !== null))].slice(0, MAX_TAGS);
