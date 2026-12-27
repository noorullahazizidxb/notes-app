import { describe, expect, it } from 'vitest';
import { extractHashtags, mergeTags, normalizeTag, reconcileTags } from './tags';

describe('normalizeTag', () => {
  it('turns typed text into a tag the server accepts', () => {
    expect(normalizeTag('  #My Project! ')).toBe('my-project');
    expect(normalizeTag('to_do')).toBe('to_do');
    expect(normalizeTag('کار')).toBe('کار');
    expect(normalizeTag('a'.repeat(40))).toHaveLength(32);
    expect(normalizeTag('#!!')).toBeNull();
  });

  it('de-duplicates and caps a list', () => {
    expect(mergeTags(['A', 'a', ' b '])).toEqual(['a', 'b']);
    expect(mergeTags(Array.from({ length: 30 }, (_, i) => `t${i}`))).toHaveLength(24);
  });
});

describe('extractHashtags', () => {
  it('reads hashtags from the text, not from markup or link targets', () => {
    const html = '<p>#Ideas and <a href="https://x.test/page#section">a link</a></p><p>#to_do, c#minor</p>';

    expect(extractHashtags(html)).toEqual(['ideas', 'to_do']);
  });
});

describe('reconcileTags', () => {
  it('does not keep the half-typed versions of a hashtag', () => {
    const first = reconcileTags([], '<p></p>', '<p>#wo</p>');
    const second = reconcileTags(first, '<p>#wo</p>', '<p>#work</p>');

    expect(second).toEqual(['work']);
  });

  it('keeps manual tags and leaves a removed hashtag removed', () => {
    const content = '<p>about #work</p>';

    expect(reconcileTags(['manual'], content, `${content}<p>more</p>`)).toEqual(['manual']);
  });
});
