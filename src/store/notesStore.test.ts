import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from './authStore';
import { useNotesStore } from './notesStore';
import type { Note } from '../types/note';

vi.hoisted(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
    clear: () => storage.clear(),
  });
});

/** Minimal notes API: enough behaviour to observe what the store sends. */
const server = new Map<string, Note>();
let failure: 'offline' | 401 | 400 | null = null;
/** The next save reaches the server but its answer never arrives. */
let loseResponse = false;
/** Saving a note with this title crashes the server. */
let crashOn: string | null = null;
/** The account the shared session cookie belongs to. */
let cookieUser = 'sara';
/** Runs while a create request is in flight. */
let duringCreate: (() => void) | null = null;
const importSizes: number[] = [];

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

/** Strictly increasing, so two saves in the same millisecond still get different versions. */
let clock = Date.parse('2026-01-01T00:00:00.000Z');
const stamp = () => new Date((clock += 1000)).toISOString();
const requests: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];

vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  if (failure === 'offline') throw new TypeError('Failed to fetch');
  const method = init.method ?? 'GET';
  const id = url.match(/\/api\/notes\/([^/?]+)/)?.[1];
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  requests.push({ method, path: url, body });
  if (failure === 401) return reply(401, { error: 'Unauthorized.' });
  if (failure === 400 && method !== 'GET') return reply(400, { error: 'Note is too long.' });
  const expected = new Headers(init.headers).get('x-notes-user');
  if (expected && expected !== cookieUser) return reply(409, { error: 'You are signed in to a different account now.', code: 'account_changed' });
  if (crashOn && body?.title === crashOn) return reply(500, { error: 'Something went wrong.' });
  if (url.endsWith('action=import')) {
    importSizes.push(new TextEncoder().encode(String(init.body)).length);
    return reply(200, { imported: body.notes.length, skipped: 0, failed: 0 });
  }
  if (!id && method === 'GET') return reply(200, { notes: [...server.values()] });
  if (!id) {
    const note: Note = { createdAt: stamp(), updatedAt: stamp(), ...body };
    server.set(note.id, note);
    duringCreate?.();
    return reply(201, { note });
  }
  const existing = server.get(id);
  if (!existing) return reply(404, { error: 'Note not found.' });
  if (method === 'DELETE') {
    server.delete(id);
    return reply(204);
  }
  const { baseUpdatedAt, ...changes } = body;
  if (baseUpdatedAt && baseUpdatedAt !== existing.updatedAt) {
    return reply(409, { error: 'This note changed on another device.', code: 'conflict', note: existing });
  }
  const note = { ...existing, ...changes, updatedAt: stamp() };
  server.set(id, note);
  if (loseResponse) {
    loseResponse = false;
    throw new TypeError('Failed to fetch');
  }
  return reply(200, { note });
});

const store = () => useNotesStore.getState();
const titles = () => store().notes.map((n) => n.title).sort();
const draft = (title: string) => ({ title, content: '<p></p>', tags: [] });
const sara = { id: 'sara', email: 'sara@example.com', name: null, googleLinked: false };

beforeEach(async () => {
  failure = null;
  loseResponse = false;
  crashOn = null;
  cookieUser = 'sara';
  duringCreate = null;
  importSizes.length = 0;
  requests.length = 0;
  vi.useRealTimers();
  localStorage.clear();
  server.clear();
  store().closeWorkspace();
  useAuthStore.getState().setAuth(sara);
  await store().openWorkspace('sara');
});

describe('offline changes', () => {
  it('are sent, not overwritten, when the connection returns', async () => {
    failure = 'offline';
    await store().addNote(draft('Written on the train'));
    expect(store().dataMode).toBe('local');

    failure = null;
    await store().loadNotes();

    expect(titles()).toEqual(['Written on the train']);
    expect([...server.values()].map((n) => n.title)).toEqual(['Written on the train']);
    expect(store().pending).toEqual({});
  });

  it('keep the local edit over the older server copy', async () => {
    const note = await store().addNote(draft('Before'));
    failure = 'offline';
    await store().updateNote(note.id, { title: 'After' });

    failure = null;
    await store().loadNotes();

    expect(titles()).toEqual(['After']);
    expect(server.get(note.id)?.title).toBe('After');
  });

  it('do not bring a deleted note back', async () => {
    const note = await store().addNote(draft('Old'));
    failure = 'offline';
    await store().deleteNote(note.id);

    failure = null;
    await store().loadNotes();

    expect(titles()).toEqual([]);
    expect(server.size).toBe(0);
  });
});

describe('failures', () => {
  it('report a rejected save and keep the text on this device', async () => {
    const note = await store().addNote(draft('Draft'));
    failure = 400;

    await expect(store().updateNote(note.id, { title: 'Too long' })).rejects.toThrow('Note is too long.');

    expect(titles()).toEqual(['Too long']);
    expect(store().pending[note.id]).toBe('update');
  });

  it('end an expired session without losing the unsent change', async () => {
    failure = 401;

    await store().addNote(draft('Unsent'));

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().sessionExpired).toBe(true);
    expect(titles()).toEqual(['Unsent']);
  });
});

describe('accounts sharing a browser', () => {
  it('never show or upload each other’s unsent notes, and give them back later', async () => {
    failure = 'offline';
    await store().addNote(draft('Sara’s secret'));

    failure = null;
    cookieUser = 'omar';
    useAuthStore.getState().setAuth({ ...sara, id: 'omar' });
    await store().openWorkspace('omar');
    expect(titles()).toEqual([]);
    expect(server.size).toBe(0);

    cookieUser = 'sara';
    useAuthStore.getState().setAuth(sara);
    await store().openWorkspace('sara');
    expect(titles()).toEqual(['Sara’s secret']);
    expect(server.size).toBe(1);
  });
});

describe('undoing a delete', () => {
  it('brings the note back, here and on the server, with its creation date', async () => {
    const note = await store().addNote({ title: 'Keep me', content: '<p>words</p>', tags: [] });
    await store().deleteNote(note.id);
    expect(server.size).toBe(0);

    await store().restoreNote(note);

    expect(titles()).toEqual(['Keep me']);
    expect(server.get(note.id)).toMatchObject({ content: '<p>words</p>', createdAt: note.createdAt });
    expect(store().pending).toEqual({});
  });

  it('works offline, before the delete was ever sent', async () => {
    const note = await store().addNote(draft('Keep me'));
    failure = 'offline';
    await store().deleteNote(note.id);
    await store().restoreNote(note);

    failure = null;
    await store().loadNotes();

    expect(titles()).toEqual(['Keep me']);
    expect(server.size).toBe(1);
  });

  it('does nothing once another account is signed in', async () => {
    const note = await store().addNote(draft('Sara’s'));
    await store().deleteNote(note.id);
    cookieUser = 'omar';
    useAuthStore.getState().setAuth({ ...sara, id: 'omar' });
    await store().openWorkspace('omar');

    await store().restoreNote(note);

    expect(titles()).toEqual([]);
  });
});

describe('writes after signing out', () => {
  it('are refused, so they cannot surface in the next account', async () => {
    store().closeWorkspace();

    await expect(store().addNote(draft('Late autosave'))).rejects.toThrow();

    expect(store().notes).toEqual([]);
    expect(store().pending).toEqual({});
  });
});

describe('titles', () => {
  it('keep an empty title empty instead of typing "Untitled note" into the field', async () => {
    const note = await store().addNote(draft(''));

    expect(note.title).toBe('');
    expect(server.get(note.id)?.title).toBe('');
  });
});

describe('two devices', () => {
  const otherDeviceEdits = (id: string, title: string) => {
    const existing = server.get(id) as Note;
    server.set(id, { ...existing, title, updatedAt: stamp() });
  };

  it('keep this device’s text as a conflicted copy and the other device’s text on the note', async () => {
    const note = await store().addNote({ title: 'Plan', content: '<p>v1</p>', tags: [] });
    otherDeviceEdits(note.id, 'Plan (phone)');

    await store().updateNote(note.id, { content: '<p>laptop words</p>' });

    expect(server.get(note.id)?.title).toBe('Plan (phone)');
    const copy = [...server.values()].find((n) => n.id !== note.id);
    expect(copy).toMatchObject({ title: 'Plan (conflicted copy)', content: '<p>laptop words</p>' });
    expect(store().conflicts[note.id]).toBe(copy?.id);
    expect(store().pending).toEqual({});
  });

  it('does not make a copy when only the favourite changed elsewhere', async () => {
    const note = await store().addNote({ title: 'Plan', content: '<p>v1</p>', tags: [] });
    server.set(note.id, { ...(server.get(note.id) as Note), isFavorite: true, updatedAt: stamp() });

    await store().updateNote(note.id, { content: '<p>v2</p>' });

    expect(server.size).toBe(1);
    expect(server.get(note.id)).toMatchObject({ content: '<p>v2</p>', isFavorite: true });
  });

  it('does not take its own save with a lost answer for another device', async () => {
    const note = await store().addNote({ title: 'Plan', content: '<p>v1</p>', tags: [] });
    loseResponse = true;
    await store().updateNote(note.id, { content: '<p>v2</p>' });

    await store().updateNote(note.id, { content: '<p>v3</p>' });

    expect(server.size).toBe(1);
    expect(server.get(note.id)?.content).toBe('<p>v3</p>');
    expect(store().pending).toEqual({});
  });

  it('sends only the fields that changed, so a favourite toggle cannot overwrite the text', async () => {
    const note = await store().addNote(draft('Plan'));
    requests.length = 0;

    await store().toggleFavorite(note.id);

    expect(requests).toHaveLength(1);
    expect(requests[0].body).toEqual({ isFavorite: true });
  });
});

describe('failed actions', () => {
  it('put the heart back when the server refuses a favourite', async () => {
    const note = await store().addNote(draft('Plan'));
    failure = 400;

    await store().toggleFavorite(note.id);

    expect(store().notes[0].isFavorite).toBe(false);
    expect(store().pending).toEqual({});
  });

  it('delete a note that was never sent without leaving anything behind', async () => {
    failure = 'offline';
    const note = await store().addNote(draft('Never sent'));
    failure = null;

    await store().deleteNote(note.id);
    await store().loadNotes();

    expect(server.size).toBe(0);
    expect(titles()).toEqual([]);
    expect(store().pending).toEqual({});
  });

  it('keep a note deleted when it is deleted while its create is still in flight', async () => {
    let deleted: Promise<void> | undefined;
    duringCreate = () => {
      duringCreate = null;
      deleted = store().deleteNote('in-flight');
    };

    await store().addNote({ ...draft('Gone'), id: 'in-flight' });
    await deleted;
    await store().loadNotes();

    expect(server.size).toBe(0);
    expect(titles()).toEqual([]);
  });

  it('retry sends a refused change again once it is fixed', async () => {
    const note = await store().addNote(draft('Draft'));
    failure = 400;
    await store().updateNote(note.id, { title: 'Refused' }).catch(() => undefined);
    expect(store().failed[note.id]).toBeTruthy();

    failure = null;
    await store().retry(note.id);

    expect(server.get(note.id)?.title).toBe('Refused');
    expect(store().failed[note.id]).toBeUndefined();
  });
});

describe('a note the server cannot save', () => {
  it('does not hold back the changes queued after it', async () => {
    failure = 'offline';
    await store().addNote(draft('Broken'));
    await store().addNote(draft('Fine'));
    failure = null;
    crashOn = 'Broken';

    await store().loadNotes();

    expect([...server.values()].map((n) => n.title)).toEqual(['Fine']);
    expect(titles()).toEqual(['Broken', 'Fine']);
    expect(Object.values(store().failed)).toEqual(['Something went wrong.']);
  });
});

describe('a session cookie swapped by another tab', () => {
  it('stops the upload and asks for a new sign-in', async () => {
    failure = 'offline';
    await store().addNote(draft('Sara’s secret'));
    failure = null;
    cookieUser = 'omar';

    await store().loadNotes();

    expect(server.size).toBe(0);
    expect(useAuthStore.getState().user).toBeNull();
    expect(Object.keys(store().pending)).toHaveLength(1);
  });
});

describe('a large backup', () => {
  it('is sent in requests the server accepts', async () => {
    const big = Array.from({ length: 150 }, (_, i) => ({ id: `n${i}`, title: `n${i}`, content: 'é'.repeat(10_000) }));

    const result = await store().importBackup(big);

    expect(result.imported).toBe(150);
    expect(Math.max(...importSizes)).toBeLessThan(2 * 1024 * 1024);
  });
});

describe('reconnecting', () => {
  it('retries by itself with growing pauses, without waiting for the browser to say it is online', async () => {
    vi.useFakeTimers();
    failure = 'offline';
    await store().addNote(draft('Queued'));
    expect(server.size).toBe(0);

    failure = null;
    await vi.advanceTimersByTimeAsync(2_100);

    expect(server.size).toBe(1);
    expect(store().pending).toEqual({});
    expect(store().dataMode).toBe('api');
  });
});

describe('search', () => {
  it('matches the words in a note, not its markup', async () => {
    await store().addNote({ title: 'Bold', content: '<p><strong>hello</strong> world</p>', tags: [] });

    store().setSearchQuery('strong');
    expect(store().filteredNotes()).toHaveLength(0);
    store().setSearchQuery('hello');
    expect(store().filteredNotes()).toHaveLength(1);
  });
});

describe('upgrading from the previous version', () => {
  const oldCache = (notes: Note[]) => {
    // The old app's cache is on disk while the new store is empty in memory.
    store().closeWorkspace();
    localStorage.setItem('notes-storage', JSON.stringify({ state: { notes, theme: 'dark', sortKey: 'updatedAt' }, version: 0 }));
  };
  const oldNote = (id: string, title: string, updatedAt: string): Note => ({
    id, title, content: `<p>${title}</p>`, tags: [], isFavorite: false, createdAt: updatedAt, updatedAt,
  });

  it('backs the old cache up, then uploads notes the server never had without touching the rest', async () => {
    server.set('on-server', oldNote('on-server', 'Server copy', '2026-02-01T00:00:00.000Z'));
    useAuthStore.getState().setAuth(sara);
    localStorage.setItem('auth-storage', JSON.stringify({ state: { user: sara } }));
    oldCache([
      oldNote('on-server', 'Server copy', '2026-01-01T00:00:00.000Z'),
      oldNote('offline-only', 'Written offline', '2026-03-01T00:00:00.000Z'),
    ]);

    await useNotesStore.persist.rehydrate();
    await store().openWorkspace('sara');

    expect(localStorage.getItem('notes-legacy-backup')).toContain('Written offline');
    expect(server.get('offline-only')?.title).toBe('Written offline');
    expect(server.get('on-server')?.title).toBe('Server copy');
    expect(titles()).toEqual(['Server copy', 'Written offline']);
  });

  it('keeps a newer offline edit of a note that exists on the server as a separate note', async () => {
    server.set('shared', oldNote('shared', 'Old title', '2026-01-01T00:00:00.000Z'));
    localStorage.setItem('auth-storage', JSON.stringify({ state: { user: sara } }));
    oldCache([oldNote('shared', 'Edited offline', '2026-05-01T00:00:00.000Z')]);

    await useNotesStore.persist.rehydrate();
    await store().openWorkspace('sara');

    expect(server.get('shared')?.title).toBe('Old title');
    expect(titles()).toEqual(['Edited offline (from this device)', 'Old title']);
  });

  it('does not hand an unattributed old cache to whoever signs in next', async () => {
    // By the time the new account's workspace opens, the auth cache already names it.
    localStorage.removeItem('auth-storage');
    oldCache([oldNote('someone', 'Someone’s note', '2026-03-01T00:00:00.000Z')]);

    await useNotesStore.persist.rehydrate();
    localStorage.setItem('auth-storage', JSON.stringify({ state: { user: { ...sara, id: 'omar' } } }));
    cookieUser = 'omar';
    useAuthStore.getState().setAuth({ ...sara, id: 'omar' });
    // Offline, so no server list comes along to replace what the cache holds.
    failure = 'offline';
    await store().openWorkspace('omar');

    expect(titles()).toEqual([]);
    expect(server.size).toBe(0);
    expect(localStorage.getItem('notes-legacy-backup')).toContain('Someone’s note');
  });
});
