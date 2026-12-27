import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from './authStore';
import { useNotesStore } from './notesStore';
import { FLUSH_EVENT, useSignOutStore } from './signOut';
import { restoreSession } from '../lib/session';
import { downloadNotes } from '../utils/exportNotes';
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
vi.mock('../utils/exportNotes', () => ({ downloadNotes: vi.fn() }));

const calls: string[] = [];
let online = false;
vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { pathname: '/notes' } }));
vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  calls.push(`${init.method ?? 'GET'} ${url}`);
  if (!online) throw new TypeError('Failed to fetch');
  return new Response(JSON.stringify(url.endsWith('/me') ? { user: sara } : { notes: [] }), { status: 200 });
});

const sara = { id: 'sara', email: 'sara@example.com', name: null, googleLinked: false };
const note = (id: string): Note => ({
  id, title: id, content: '<p>x</p>', tags: [], isFavorite: false,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});

beforeEach(async () => {
  online = false;
  calls.length = 0;
  vi.mocked(downloadNotes).mockClear();
  useNotesStore.getState().closeWorkspace();
  useSignOutStore.setState({ unsynced: null });
  useAuthStore.setState({ logoutPending: false });
  useAuthStore.getState().setAuth(sara);
  await useNotesStore.getState().openWorkspace('sara');
});

describe('signing out with unsent work', () => {
  it('counts the draft still open in the editor', async () => {
    const flush = () => void useNotesStore.getState().addNote({ title: 'Draft', content: '<p>x</p>', tags: [] });
    window.addEventListener(FLUSH_EVENT, flush);

    await useSignOutStore.getState().requestSignOut();
    window.removeEventListener(FLUSH_EVENT, flush);

    expect(useSignOutStore.getState().unsynced).toBe(1);
  });

  it('counts and exports notes from the old version that were never reconciled', async () => {
    useNotesStore.setState({ legacyNotes: [note('old')] });

    await useSignOutStore.getState().requestSignOut();
    useSignOutStore.getState().exportUnsynced();

    expect(useSignOutStore.getState().unsynced).toBe(1);
    expect(vi.mocked(downloadNotes).mock.calls[0][0].map((n) => n.title)).toEqual(['old']);
  });

  it('exports an unsent edit under a new id, so importing the file brings it back', async () => {
    useNotesStore.setState({ notes: [note('edited'), note('new')], pending: { edited: 'update', new: 'create' } });

    useSignOutStore.getState().exportUnsynced();

    const [edited, created] = vi.mocked(downloadNotes).mock.calls[0][0];
    expect(edited.id).not.toBe('edited');
    expect(edited.title).toBe('edited (unsent edit)');
    expect(created.id).toBe('new');
  });
});

describe('a sign-out that happened offline', () => {
  it('does not undo the Google sign-in that just finished', async () => {
    online = true;
    useAuthStore.setState({ logoutPending: true });
    window.location.pathname = '/auth/google/complete';

    await restoreSession();
    window.location.pathname = '/notes';

    expect(calls).not.toContain('POST /api/auth/logout');
    expect(useAuthStore.getState().logoutPending).toBe(false);
  });
});
