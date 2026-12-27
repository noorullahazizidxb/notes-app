/** Tag handling in the browser. The rules themselves are shared with the API. */
import { mergeTags, normalizeTag } from '../../shared/tags';
import { htmlToText } from './htmlText';

export { mergeTags, normalizeTag };

/** `#words` that start a word in the visible text, so `c#` and link anchors are not tags. */
export const extractHashtags = (html: string): string[] =>
  mergeTags(Array.from(htmlToText(html).matchAll(/(?<![\p{L}\p{N}_#])#([\p{L}\p{M}\p{N}_-]+)/gu), (m) => m[1]));

/**
 * Applies the change in the text's hashtags to the note's tags. Only what changed since
 * `previousContent` is added or removed, so half-typed tags vanish and removed tags stay removed.
 */
export const reconcileTags = (current: string[], previousContent: string, nextContent: string): string[] => {
  const before = extractHashtags(previousContent);
  const after = extractHashtags(nextContent);
  const gone = new Set(before.filter((tag) => !after.includes(tag)));
  const added = after.filter((tag) => !before.includes(tag));
  return mergeTags([...current.filter((tag) => !gone.has(tag)), ...added]);
};
