import { describe, expect, it } from 'vitest';
import { countWords, htmlToText } from './htmlText';

describe('htmlToText', () => {
  it('returns what the reader sees', () => {
    expect(htmlToText('<h1>Tom &amp; Jerry</h1><p>a&nbsp;&lt;b&gt;</p>')).toBe('Tom & Jerry a <b>');
  });

  it('does not split words around inline formatting', () => {
    expect(htmlToText('<p>un<strong>believ</strong>able</p>')).toBe('unbelievable');
  });

  it('counts words', () => {
    expect(countWords('<p></p>')).toBe(0);
    expect(countWords('<ul><li><p>one</p></li><li><p>two three</p></li></ul>')).toBe(3);
  });
});
