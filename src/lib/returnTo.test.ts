import { describe, expect, it } from 'vitest';
import { safeReturnPath } from './returnTo';

describe('the page to return to after signing in', () => {
  it('is an app path', () => {
    expect(safeReturnPath('/editor/abc?x=1')).toBe('/editor/abc?x=1');
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', '/login'])(
    'is never %j',
    (value) => expect(safeReturnPath(value)).toBeNull(),
  );
});
