// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Editor as TiptapEditor } from '@tiptap/react';
import Editor from './Editor';
import { useAuthStore } from '../../store/authStore';
import { useNotesStore } from '../../store/notesStore';
import type { Note } from '../../types/note';

// ProseMirror measures text with APIs jsdom does not implement.
const emptyRects = Object.assign([], { item: () => null });
Range.prototype.getClientRects = () => emptyRects as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
Element.prototype.scrollIntoView = () => {};

const server = new Map<string, Note>();
const requests: Array<{ method: string; id?: string; body?: Record<string, unknown> }> = [];
let saveDelay = 0;

/** The real sanitiser writes `<br />` where the editor writes `<br>`. */
const serverHtml = (html: string) => html.replace(/<br>/g, '<br />');

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  const method = init.method ?? 'GET';
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  const id = url.match(/\/api\/notes\/([^/?]+)/)?.[1];
  requests.push({ method, id: id ?? (body?.id as string | undefined), body });
  const reply = (status: number, payload?: unknown) => new Response(payload === undefined ? null : JSON.stringify(payload), { status });
  if (method === 'GET') return reply(200, { notes: [...server.values()] });
  if (saveDelay) await wait(saveDelay);
  const now = new Date().toISOString();
  if (method === 'POST') {
    const note = { createdAt: now, updatedAt: now, ...body } as unknown as Note;
    server.set(note.id, note);
    return reply(201, { note: { ...note, content: serverHtml(note.content) } });
  }
  if (method === 'PATCH' && id) {
    const { baseUpdatedAt, ...changes } = body ?? {};
    const current = server.get(id)!;
    if (baseUpdatedAt && baseUpdatedAt !== current.updatedAt) {
      return reply(409, { error: 'This note changed on another device.', code: 'conflict', note: current });
    }
    const note = { ...current, ...changes, updatedAt: new Date().toISOString() } as Note;
    server.set(id, note);
    return reply(200, { note: { ...note, content: serverHtml(note.content) } });
  }
  if (method === 'DELETE' && id) {
    server.delete(id);
    return reply(204);
  }
  return reply(404, { error: 'Not found.' });
});

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;

const mount = (path = '/editor/note-1') =>
  render(
    <StrictMode>
      <MemoryRouter initialEntries={[{ pathname: path, state: { isNew: true } }]}>
        <Where />
        <Routes>
          <Route path="/editor/:id" element={<Editor />} />
          <Route path="/notes" element={<p>Notes list</p>} />
        </Routes>
      </MemoryRouter>
    </StrictMode>,
  );

const proseMirror = () => document.querySelector('.ProseMirror') as HTMLElement & { editor: TiptapEditor };
const body = () => proseMirror().editor;
const type = (text: string) => act(() => void body().commands.insertContent(text));
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const where = () => screen.getByTestId('where').textContent;
const writes = () => requests.filter((r) => r.method !== 'GET');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  saveDelay = 0;
  server.clear();
  requests.length = 0;
  localStorage.clear();
  useNotesStore.getState().closeWorkspace();
  useAuthStore.getState().setAuth({ id: 'sara', email: 'sara@example.com', name: null });
  await useNotesStore.getState().openWorkspace('sara');
  requests.length = 0;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('autosave', () => {
  it('never erases or moves text typed while a slow save is in flight', async () => {
    saveDelay = 1500;
    mount();
    type('first');
    await advance(1300); // the save starts here and takes 1.5 s
    type(' second');
    act(() => void body().chain().setHardBreak().run());
    type('third');
    await advance(1600); // the save response arrives

    type(' fourth');
    await advance(10);

    expect(body().getHTML()).toBe('<p>first second<br>third fourth</p>');
    await advance(5000);
    expect(body().getHTML()).toBe('<p>first second<br>third fourth</p>');
    expect(server.get('note-1')?.content).toBe('<p>first second<br>third fourth</p>');
  });

  it('leaves the cursor where it was when a save completes, even after a line break', async () => {
    saveDelay = 1500;
    mount();
    type('first');
    act(() => void body().chain().setHardBreak().run());
    type('third');
    await advance(1300);
    act(() => void body().commands.setTextSelection(6)); // between "first" and the break
    await advance(1600); // the response arrives with nothing typed in the meantime

    type('X');
    await advance(10);

    expect(body().getHTML()).toBe('<p>firstX<br>third</p>');
  });

  it('keeps typing continuous across ten seconds of saves with line breaks', async () => {
    saveDelay = 1500;
    mount();
    let expected = '';
    for (let second = 0; second < 10; second += 1) {
      const word = `w${second}`;
      type(word);
      expected += word;
      if (second % 3 === 2) {
        act(() => void body().chain().setHardBreak().run());
        expected += '<br>';
      }
      await advance(1000);
    }

    await advance(4000);

    expect(body().getHTML()).toBe(`<p>${expected}</p>`);
  });
});

describe('leaving the editor', () => {
  it('saves an edit made inside the autosave delay and stays on the notes list', async () => {
    mount();
    type('quick thought');

    fireEvent.click(screen.getByRole('button', { name: 'Back to notes' }));
    await advance(50); // well inside the autosave delay: leaving must flush, not wait

    expect(where()).toBe('/notes');
    expect(writes()).toHaveLength(1);
    expect(server.get('note-1')?.content).toContain('quick thought');
  });

  it('creates nothing for a draft that was never touched', async () => {
    mount();
    await advance(3000);
    fireEvent.click(screen.getByRole('button', { name: 'Back to notes' }));
    await advance(3000);

    expect(writes()).toEqual([]);
    expect(useNotesStore.getState().notes).toHaveLength(0);
  });

  it('saves when the tab is hidden', async () => {
    mount();
    type('before switching tabs');

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await advance(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });

    expect(server.get('note-1')?.content).toContain('before switching tabs');
  });

  it('asks before closing the tab while an edit is unsaved', () => {
    mount();
    type('unsaved');

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('does not recreate a note that was deleted while an edit was pending', async () => {
    mount();
    type('doomed');
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete note' }));
    await advance(3000);

    expect(where()).toBe('/notes');
    expect(writes().filter((r) => r.method === 'POST')).toEqual([]);
    expect(server.size).toBe(0);
  });
});

describe('tags', () => {
  it('keeps only the finished hashtag after pauses inside a word, and explains why a written tag cannot be removed', async () => {
    mount();
    type('#wor');
    await advance(1300);
    type('ld');
    await advance(1300);

    expect(useNotesStore.getState().notes[0].tags).toEqual(['world']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove tag world' }));
    expect(document.getElementById('editor-tag-notice')?.textContent).toMatch(/Delete #world from the text/);
  });
});

describe('a newer copy from another device', () => {
  const OLD = '2026-01-01T00:00:00.000Z';
  const REMOTE = '2026-02-01T00:00:00.000Z';
  const stored = (content: string, updatedAt: string): Note => ({
    id: 'note-1', title: 'Shared', content, tags: [], isFavorite: false, createdAt: OLD, updatedAt,
  });
  const open = async () => {
    server.set('note-1', stored('<p>old</p>', OLD));
    await act(() => useNotesStore.getState().loadNotes());
    mount();
    act(() => {
      body().commands.setTextSelection(body().state.doc.content.size);
      proseMirror().focus();
    });
    expect(document.activeElement).toBe(proseMirror());
  };
  const remoteEdit = async () => {
    server.set('note-1', stored('<p>from my phone</p>', REMOTE));
    await act(() => useNotesStore.getState().loadNotes());
  };
  const originalAndCopies = () => ({
    original: server.get('note-1')?.content,
    copies: [...server.values()].filter((n) => n.id !== 'note-1').map((n) => n.content),
  });

  it('is shown in a focused editor with nothing typed, so a later save builds on it', async () => {
    await open();
    await remoteEdit();

    type(' plus this');
    await advance(3000);

    expect(originalAndCopies()).toEqual({ original: '<p>from my phone plus this</p>', copies: [] });
  });

  it('is shown after earlier edits here were saved', async () => {
    await open();
    type(' typed here');
    await advance(3000);
    await remoteEdit();

    type(' again');
    await advance(3000);

    expect(originalAndCopies()).toEqual({ original: '<p>from my phone again</p>', copies: [] });
  });

  it('is never overwritten by text that was still unsaved when it arrived', async () => {
    await open();
    type(' typed here');
    await remoteEdit();
    await advance(3000);

    expect(originalAndCopies()).toEqual({ original: '<p>from my phone</p>', copies: ['<p>old typed here</p>'] });
  });
});

describe('the same note open in another tab', () => {
  const open = async () => {
    mount();
    type('first tab');
    await advance(3000);
  };
  /** What the other tab leaves behind: the server updated, and the shared cache rewritten. */
  const otherTabSaves = async (changes: Partial<Note>) => {
    const note = { ...server.get('note-1')!, ...changes, updatedAt: '2027-02-01T00:00:00.000Z' };
    server.set('note-1', note);
    const cache = JSON.parse(localStorage.getItem('notes-storage')!);
    cache.state.notes = [note];
    cache.state.bases = { 'note-1': note.updatedAt };
    delete cache.state.baseText;
    localStorage.setItem('notes-storage', JSON.stringify(cache));
    await act(() => useNotesStore.getState().adoptOtherTab());
  };
  const copies = () => [...server.values()].filter((n) => n.id !== 'note-1');

  it('has its text shown here, so typing builds on it', async () => {
    await open();
    await otherTabSaves({ content: '<p>from the second tab</p>' });

    type(' and more');
    await advance(3000);

    expect(server.get('note-1')?.content).toBe('<p>from the second tab and more</p>');
    expect(copies()).toEqual([]);
  });

  it('is never overwritten by text still unsaved here, which is kept as a copy', async () => {
    await open();
    type(' unsaved');
    await otherTabSaves({ content: '<p>from the second tab</p>' });
    await advance(3000);

    expect(server.get('note-1')?.content).toBe('<p>from the second tab</p>');
    expect(copies().map((n) => n.content)).toEqual(['<p>first tab unsaved</p>']);
  });

  it('keeps its favourite when the text is edited here', async () => {
    await open();
    await otherTabSaves({ isFavorite: true });

    type(' again');
    await advance(3000);

    expect(server.get('note-1')).toMatchObject({ content: '<p>first tab again</p>', isFavorite: true });
  });
});

describe('what a save sends', () => {
  it('is only what changed since the last one', async () => {
    mount();
    type('text');
    await advance(3000);
    requests.length = 0;

    fireEvent.click(screen.getByRole('button', { name: /favorite/i }));
    await advance(3000);

    expect(writes().map((r) => r.body)).toEqual([{ isFavorite: true }]);
  });
});

describe('where typing starts', () => {
  it('is the title of a new note', () => {
    mount();
    expect(document.activeElement?.id).toBe('editor-title');
  });
});
