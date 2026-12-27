import { beforeEach, describe, expect, it, vi } from 'vitest';
import { call, resetDb } from './fakes.js';
import { resetRateLimits } from '../_lib/rateLimit.js';
import register from '../auth/register.js';
import notes from '../notes/index.js';
import noteById from '../notes/[id].js';

vi.mock('../_lib/prisma.js', async () => ({ prisma: (await import('./fakes.js')).db }));

const signUp = async (email: string) =>
  (await call(register, { body: { email, password: 'long-enough-password' } })).cookie;

let cookie = '';

beforeEach(async () => {
  resetDb();
  resetRateLimits();
  cookie = await signUp('sara@example.com');
});

const create = (body: Record<string, unknown>, as = cookie) => call(notes, { body, headers: { cookie: as } });

describe('notes API', () => {
  it('requires a session', async () => {
    const result = await call(notes, { method: 'GET' });

    expect(result.status).toBe(401);
  });

  it('accepts hashtags with underscores and non-Latin letters', async () => {
    const result = await create({ title: 'Plan', tags: ['to_do', 'کار'] });

    expect(result.status).toBe(201);
    expect(result.body.note.tags).toEqual(['to_do', 'کار']);
  });

  it('keeps the formatting the editor produces and drops scripts', async () => {
    const content = '<h2>A</h2><hr /><pre><code class="language-js">x</code></pre><ol start="3"><li><s>b</s></li></ol>';

    const result = await create({ title: 'Rich', content: `${content}<script>alert(1)</script>` });

    expect(result.body.note.content).toBe(content);
  });

  it('treats a repeated create of the same id as an update, so a retried sync cannot fail', async () => {
    await create({ id: 'client-id-1', title: 'First' });

    const again = await create({ id: 'client-id-1', title: 'Second' });

    expect(again.status).toBe(200);
    expect(again.body.note.title).toBe('Second');
    const list = await call(notes, { method: 'GET', headers: { cookie } });
    expect(list.body.notes).toHaveLength(1);
  });

  it('never reveals or overwrites another account’s note', async () => {
    await create({ id: 'client-id-1', title: 'Private' });
    const stranger = await signUp('omar@example.com');

    const read = await call(noteById, { method: 'GET', query: { id: 'client-id-1' }, headers: { cookie: stranger } });
    const clash = await create({ id: 'client-id-1', title: 'Mine now' }, stranger);

    expect(read.status).toBe(404);
    expect(clash.status).toBe(409);
  });

  it('patches only the fields that were sent', async () => {
    await create({ id: 'client-id-1', title: 'Title', content: '<p>Body</p>', tags: ['a'] });

    const result = await call(noteById, {
      method: 'PATCH',
      query: { id: 'client-id-1' },
      body: { isFavorite: true },
      headers: { cookie },
    });

    expect(result.body.note).toMatchObject({ title: 'Title', content: '<p>Body</p>', tags: ['a'], isFavorite: true });
  });

  describe('import', () => {
    const importNotes = (body: unknown, as = cookie) => call(notes, { body, query: { action: 'import' }, headers: { cookie: as } });
    const list = async (as = cookie) => (await call(notes, { method: 'GET', headers: { cookie: as } })).body.notes;

    it('adds notes to an account that already has some, keeping their dates', async () => {
      await create({ id: 'mine-1', title: 'Existing' });

      const result = await importNotes({
        notes: [{ id: 'old-1', title: 'Old', createdAt: '2024-01-02T03:04:05.000Z', updatedAt: '2024-02-03T04:05:06.000Z' }],
      });

      expect(result.body).toEqual({ imported: 1, skipped: 0, failed: 0 });
      expect(await list()).toHaveLength(2);
      expect((await list()).find((n: { id: string }) => n.id === 'old-1')).toMatchObject({
        createdAt: '2024-01-02T03:04:05.000Z',
        updatedAt: '2024-02-03T04:05:06.000Z',
      });
    });

    it('importing the same export twice adds nothing', async () => {
      const backup = { notes: [{ id: 'note-a', title: 'A' }, { id: 'note-b', title: 'B' }] };

      await importNotes(backup);
      const again = await importNotes(backup);

      expect(again.body).toEqual({ imported: 0, skipped: 2, failed: 0 });
      expect(await list()).toHaveLength(2);
    });

    it('counts notes it cannot read instead of stopping at the first one', async () => {
      const result = await importNotes({ notes: [{ id: 'note-a', title: 'A' }, { id: 'note-x', title: 'X', content: 'x'.repeat(60001) }, { id: 'note-c', title: 'C' }] });

      expect(result.body).toEqual({ imported: 2, skipped: 0, failed: 1 });
    });

    it('keeps another account’s note out of reach when the ids collide, and stays idempotent', async () => {
      await create({ id: 'shared-id', title: 'Private' });
      const stranger = await signUp('omar@example.com');

      const first = await importNotes({ notes: [{ id: 'shared-id', title: 'Omar copy' }] }, stranger);
      const second = await importNotes({ notes: [{ id: 'shared-id', title: 'Omar copy' }] }, stranger);

      expect(first.body.imported).toBe(1);
      expect(second.body.imported).toBe(0);
      expect((await list())[0]).toMatchObject({ id: 'shared-id', title: 'Private' });
      expect(await list(stranger)).toHaveLength(1);
    });
  });

  describe('conflicts between devices', () => {
    const patch = (body: Record<string, unknown>, as = cookie) =>
      call(noteById, { method: 'PATCH', query: { id: 'n-1' }, body, headers: { cookie: as } });

    it('saves a change made from the current version', async () => {
      const created = await create({ id: 'n-1', title: 'v1' });

      const result = await patch({ title: 'v2', baseUpdatedAt: created.body.note.updatedAt });

      expect(result.status).toBe(200);
      expect(result.body.note.title).toBe('v2');
    });

    it('answers 409 with the current note when the text changed elsewhere, and keeps the other device’s text', async () => {
      const created = await create({ id: 'n-1', title: 'v1' });
      await patch({ title: 'from phone', baseUpdatedAt: created.body.note.updatedAt });

      const stale = await patch({ title: 'from laptop', baseUpdatedAt: created.body.note.updatedAt });

      expect(stale.status).toBe(409);
      expect(stale.body.code).toBe('conflict');
      expect(stale.body.note.title).toBe('from phone');
    });

    it('does not call a retried save a conflict', async () => {
      const created = await create({ id: 'n-1', title: 'v1' });
      await patch({ title: 'v2', baseUpdatedAt: created.body.note.updatedAt });

      const retry = await patch({ title: 'v2', baseUpdatedAt: created.body.note.updatedAt });

      expect(retry.status).toBe(200);
    });

    it('lets a favourite toggle through without a version check', async () => {
      await create({ id: 'n-1', title: 'v1' });

      const result = await patch({ isFavorite: true });

      expect(result.status).toBe(200);
    });
  });

  it('answers a validation failure with one readable sentence and the field', async () => {
    const result = await create({ title: 'x'.repeat(181) });

    expect(result.status).toBe(400);
    expect(result.body).toMatchObject({ error: 'Titles must be at most 180 characters.', field: 'title' });
  });

  it('never saves a note body larger than the limit and says why', async () => {
    const result = await create({ title: 'Long', content: 'x'.repeat(60001) });

    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/60,000/);
  });

  it('cleans tags instead of refusing the save', async () => {
    const result = await create({ title: 'Tags', tags: ['My Tag', 'x'.repeat(40), '###', 'Mixed_Case', 'mixed_case'] });

    expect(result.status).toBe(201);
    expect(result.body.note.tags).toEqual(['my-tag', 'x'.repeat(32), 'mixed_case']);
  });

  it('strips script, event handlers and javascript: links, and marks links safe', async () => {
    const dirty =
      '<p>a<img src=x onerror=alert(1)></p><a href="javascript:alert(1)">bad</a><a href="//evil.test">proto</a><a href="https://ok.test" target="_blank">ok</a>';

    const result = await create({ title: 'XSS', content: dirty });

    const html: string = result.body.note.content;
    expect(html).not.toMatch(/onerror|javascript:|<img|\/\/evil/);
    expect(html).toContain('<a href="https://ok.test" target="_blank" rel="noopener noreferrer nofollow">ok</a>');
  });
});
