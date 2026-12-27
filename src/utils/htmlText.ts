/** Plain text of stored note HTML, for previews, search and word counts. Not a sanitiser. */
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const BLOCK_TAGS = /<\/?(?:p|div|br|hr|h[1-6]|ul|ol|li|blockquote|pre)\b[^>]*>/gi;

const decode = (entity: string, name: string): string => {
  if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity;
  const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
};

export const htmlToText = (html: string): string =>
  html
    .replace(BLOCK_TAGS, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decode)
    .replace(/\s+/g, ' ')
    .trim();

export const countWords = (html: string): number => {
  const text = htmlToText(html);
  return text ? text.split(' ').length : 0;
};
