import { createElement } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { toast } from 'react-hot-toast';
import { NotesApiError, isNetworkFailure, notesApi, type ImportResult } from '../lib/notesApi';
import { useAuthStore } from './authStore';
import { htmlToText } from '../utils/htmlText';
import { mergeTags } from '../utils/tags';
import type { DataMode, Note, NoteCreateInput, NoteUpdateInput } from '../types/note';

export type ThemeMode = 'light' | 'dark' | 'system';
export type SortKey = 'updatedAt' | 'createdAt' | 'title';
/** A change made on this device that the server has not confirmed yet. */
export type PendingOp = 'create' | 'update' | 'delete';
/** Which groups of fields changed locally, so a save never sends (and overwrites) the rest. */
type Dirty = { text?: true; favorite?: true };
type Base = { version: string; text?: string };
export type RemoteChange = { previous: string; previousText?: string; current: string; otherTab?: 'text' | 'favorite' };

const MAX_TITLE_LENGTH = 180;
const PARKED_PREFIX = 'notes-parked:';
const LEGACY_BACKUP_KEY = 'notes-legacy-backup';
const STORE_VERSION = 2;
const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 60_000;
const IMPORT_BATCH = 200;
/** Comfortably under the API's 2 MB request limit. */
const IMPORT_BYTES = 1.5 * 1024 * 1024;
/** How many unanswered saves of one note are remembered, to recognise them as our own. */
const SENT_HISTORY = 5;

const getSystemTheme = (): 'light' | 'dark' =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';

export const resolveTheme = (theme: ThemeMode): 'light' | 'dark' =>
  theme === 'system' ? getSystemTheme() : theme;

/** Start from the theme index.html already applied so first paint and React agree. */
const initialTheme = (): ThemeMode => {
  if (typeof document !== 'undefined') {
    const mode = document.documentElement.dataset.themeMode;
    if (mode === 'light' || mode === 'dark' || mode === 'system') return mode;
  }
  return 'system';
};

type NotesState = {
  /** Account the cached notes belong to. */
  ownerId: string | null;
  notes: Note[];
  pending: Record<string, PendingOp>;
  dirty: Record<string, Dirty>;
  /** `updatedAt` of the server copy each local note was last based on. */
  bases: Record<string, string>;
  /** Fingerprint of the text in that server copy. */
  baseText: Record<string, string>;
  /** Fingerprints of text sent but not yet confirmed: its answer may have been lost on the way back. */
  sent: Record<string, string[]>;
  /** Notes written by the app before accounts were kept apart; reconciled with the server once. */
  legacyNotes: Note[];
  /** Why the server refused a pending change, by note id. */
  failed: Record<string, string>;
  /** Notes changed by another device or tab since this one last saw them. Not persisted. */
  remoteChanged: Record<string, RemoteChange>;
  /** Note id that lost a conflict -> id of the copy that holds this device's text. Not persisted. */
  conflicts: Record<string, string>;
  /** Notes deleted since this account's workspace opened, so the delete can be undone. Not persisted. */
  deleted: Record<string, Note>;
  syncing: boolean;
  theme: ThemeMode;
  drawerOpen: boolean;
  searchQuery: string;
  activeTag: string | null;
  sortKey: SortKey;
  dataMode: DataMode;
  isLoading: boolean;
  /** True once a list from the server has been merged in for this account. */
  loaded: boolean;
  openWorkspace: (userId: string) => Promise<void>;
  closeWorkspace: () => void;
  loadNotes: () => Promise<void>;
  sync: () => Promise<void>;
  retry: (id: string) => Promise<void>;
  addNote: (note: NoteCreateInput) => Promise<Note>;
  /** `base` is the server copy the new text was written on, when that is older than the cached one. */
  updateNote: (id: string, updates: NoteUpdateInput, base?: Base) => Promise<Note>;
  /** Saves text that can no longer go on its own note as a new one, and returns the new id. */
  keepCopy: (id: string, text: NoteCreateInput) => string;
  /** Picks up what another tab wrote, and records which notes it changed. */
  adoptOtherTab: () => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  /** Undoes a delete, whether or not the server has been told about it. */
  restoreNote: (note: Note) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  importBackup: (raw: unknown[]) => Promise<ImportResult>;
  setTheme: (theme: ThemeMode) => void;
  setDrawerOpen: (isOpen: boolean) => void;
  setSearchQuery: (query: string) => void;
  setActiveTag: (tag: string | null) => void;
  setSortKey: (key: SortKey) => void;
  filteredNotes: () => Note[];
};

type PersistedState = Pick<
  NotesState,
  'ownerId' | 'notes' | 'pending' | 'dirty' | 'bases' | 'baseText' | 'sent' | 'legacyNotes' | 'theme' | 'sortKey'
>;

const sortNotes = (notes: Note[], key: SortKey): Note[] =>
  [...notes].sort((a, b) => {
    if (key === 'title') return a.title.localeCompare(b.title);
    return new Date(b[key]).getTime() - new Date(a[key]).getTime();
  });

/** An empty title stays empty; cards and the editor show a placeholder instead. */
const cleanTitle = (title: string): string => title.trim().slice(0, MAX_TITLE_LENGTH);

const textFields = (note: Note) => ({
  title: cleanTitle(note.title),
  content: note.content,
  tags: mergeTags(note.tags),
});

const without = <T>(record: Record<string, T>, key: string): Record<string, T> => {
  const next = { ...record };
  delete next[key];
  return next;
};

/** The text of a note, ignoring the differences the server's sanitiser makes to the same HTML. */
const fingerprint = (note: Pick<Note, 'title' | 'content' | 'tags'>): string =>
  JSON.stringify([
    cleanTitle(note.title),
    note.content
      .replace(/<br\s*\/>/g, '<br>')
      .replace(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>/g, '<a href="$1">')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, '\u00a0'),
    mergeTags(note.tags),
  ]);

/** Records `note` as the server copy that local edits are now based on. */
const basedOn = (s: Pick<NotesState, 'bases' | 'baseText'>, note: Note) => ({
  bases: { ...s.bases, [note.id]: note.updatedAt },
  baseText: { ...s.baseText, [note.id]: fingerprint(note) },
});

const isAccountChanged = (error: unknown): boolean => error instanceof NotesApiError && error.code === 'account_changed';

const isStatus = (error: unknown, status: number): boolean => error instanceof NotesApiError && error.status === status;

/** Server requests run one at a time, in the order the changes were made. */
let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
  const result = queue.then(job, job);
  queue = result.catch(() => undefined);
  return result;
};

/** Bumped whenever the cache changes owner, so late responses for the old account are ignored. */
let generation = 0;
let attempts = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

/** Plain text of each note's HTML, computed once per version of the note. */
const textCache = new WeakMap<Note, string>();
const searchText = (note: Note): string => {
  let text = textCache.get(note);
  if (text === undefined) {
    text = `${note.title}\n${htmlToText(note.content)}`.toLowerCase();
    textCache.set(note, text);
  }
  return text;
};

/** Signed-in user of the previous (cookie-less, unscoped) version of the app, if any. */
const legacyUserId = (): string | null => {
  try {
    const raw = localStorage.getItem('auth-storage');
    return (JSON.parse(raw ?? 'null') as { state?: { user?: { id?: string } } } | null)?.state?.user?.id ?? null;
  } catch {
    return null;
  }
};

export const useNotesStore = create<NotesState>()(
  persist(
    (set, get) => {
      const stopRetrying = () => {
        attempts = 0;
        clearTimeout(retryTimer);
        retryTimer = undefined;
      };

      /** Try again later, a little more slowly each time; `online` also triggers an immediate attempt. */
      const retryLater = () => {
        if (retryTimer) return;
        const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempts);
        attempts += 1;
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          void get().loadNotes();
        }, delay);
      };

      const send = async (id: string, op: PendingOp, note: Note | undefined): Promise<Note | undefined> => {
        if (op === 'delete') {
          await notesApi.delete(id).catch((error) => {
            if (!isStatus(error, 404)) throw error;
          });
          return undefined;
        }
        if (!note) return undefined;
        const create = () => notesApi.create({ id, ...textFields(note), isFavorite: note.isFavorite, createdAt: note.createdAt });
        if (op === 'create') return create();

        const { dirty, bases } = get();
        const changed = dirty[id];
        const sendText = !changed || Boolean(changed.text);
        const sendFavorite = !changed || Boolean(changed.favorite);
        const base = bases[id];
        if (sendText) {
          set((s) => ({ sent: { ...s.sent, [id]: [...(s.sent[id] ?? []), fingerprint(note)].slice(-SENT_HISTORY) } }));
        }
        return notesApi
          .update(id, {
            ...(sendText ? textFields(note) : {}),
            ...(sendFavorite ? { isFavorite: note.isFavorite } : {}),
            ...(sendText && base ? { baseUpdatedAt: base } : {}),
          })
          .catch((error) => {
            // Deleted elsewhere while edited here: keep the edit by creating it again.
            if (isStatus(error, 404)) return create();
            throw error;
          });
      };

      const conflictedCopy = (source: Note): Note => {
        const now = new Date().toISOString();
        return {
          ...source,
          id: crypto.randomUUID(),
          title: `${cleanTitle(source.title || 'Untitled note').slice(0, MAX_TITLE_LENGTH - 18)} (conflicted copy)`,
          createdAt: now,
          updatedAt: now,
        };
      };

      /** Another device saved first: keep that version, and keep this device's text as a separate note. */
      const keepConflictedCopy = (id: string, remote: Note): string => {
        const copy = conflictedCopy(get().notes.find((n) => n.id === id) ?? remote);
        set((s) => ({
          notes: sortNotes([copy, ...s.notes.map((n) => (n.id === id ? remote : n))], s.sortKey),
          pending: { ...without(s.pending, id), [copy.id]: 'create' },
          dirty: without(s.dirty, id),
          ...basedOn(s, remote),
          sent: without(s.sent, id),
          failed: without(s.failed, id),
          conflicts: { ...s.conflicts, [id]: copy.id },
        }));
        toast(`“${remote.title || 'Untitled note'}” changed on another device. Your text was kept as a copy.`, { duration: 6000 });
        return copy.id;
      };

      const flush = async (): Promise<void> => {
        const run = generation;
        const ids = Object.keys(get().pending);
        set({ syncing: ids.length > 0 });
        const rebased = new Set<string>();
        let crashed = false;
        try {
          for (let i = 0; i < ids.length; i += 1) {
            const id = ids[i];
            const op = get().pending[id];
            if (!op) continue;
            if (!useAuthStore.getState().user || run !== generation) return;
            const sent = get().notes.find((n) => n.id === id);
            try {
              const saved = await send(id, op, sent);
              if (run !== generation) return;
              stopRetrying();
              set((s) => {
                const failed = without(s.failed, id);
                if (s.pending[id] !== op) return { failed, dataMode: 'api' };
                const current = s.notes.find((n) => n.id === id);
                // Edited again while the request was in flight: send the newer version next time.
                if (op !== 'delete' && current !== sent) {
                  return {
                    failed,
                    dataMode: 'api',
                    pending: { ...s.pending, [id]: 'update' },
                    ...(saved ? basedOn(s, saved) : {}),
                    sent: without(s.sent, id),
                    notes: saved && current ? s.notes.map((n) => (n.id === id ? { ...n, createdAt: saved.createdAt } : n)) : s.notes,
                  };
                }
                return {
                  failed,
                  dataMode: 'api',
                  pending: without(s.pending, id),
                  dirty: without(s.dirty, id),
                  ...(saved ? basedOn(s, saved) : { bases: without(s.bases, id), baseText: without(s.baseText, id) }),
                  sent: without(s.sent, id),
                  notes: saved ? s.notes.map((n) => (n.id === id ? saved : n)) : s.notes,
                };
              });
            } catch (error) {
              if (run !== generation || isStatus(error, 401) || isAccountChanged(error)) return;
              if (error instanceof NotesApiError && error.code === 'conflict' && error.note) {
                const remote = error.note;
                const theirs = fingerprint(remote);
                const { baseText, sent: unanswered } = get();
                // Only the version moved (a favourite), or it is our own save whose answer was lost.
                if (!rebased.has(id) && (theirs === baseText[id] || unanswered[id]?.includes(theirs))) {
                  rebased.add(id);
                  set((s) => basedOn(s, remote));
                  ids.push(id);
                } else ids.push(keepConflictedCopy(id, remote));
                continue;
              }
              // A 500 is about this note alone; the others must not wait behind it.
              if (isStatus(error, 500)) crashed = true;
              else if (isNetworkFailure(error)) {
                set({ dataMode: 'local' });
                retryLater();
                return;
              }
              set((s) => ({
                dataMode: 'api',
                failed: { ...s.failed, [id]: error instanceof Error ? error.message : 'Could not save.' },
              }));
            }
          }
          if (crashed) retryLater();
        } finally {
          if (run === generation) set({ syncing: false });
        }
      };

      /** Notes from before accounts were kept apart: never lost, never allowed to overwrite the server. */
      const reconcileLegacy = (remote: Note[]): void => {
        const { legacyNotes } = get();
        if (legacyNotes.length === 0) return;
        const onServer = new Map(remote.map((n) => [n.id, n]));
        const now = new Date().toISOString();
        const added: Note[] = [];
        for (const note of legacyNotes) {
          const server = onServer.get(note.id);
          if (!server) added.push(note);
          else if (
            new Date(note.updatedAt) > new Date(server.updatedAt) &&
            (note.title !== server.title || note.content !== server.content)
          ) {
            added.push({ ...note, id: crypto.randomUUID(), title: `${note.title || 'Untitled note'} (from this device)`.slice(0, MAX_TITLE_LENGTH), createdAt: now, updatedAt: now });
          }
        }
        set((s) => ({
          legacyNotes: [],
          notes: sortNotes([...s.notes.filter((n) => !added.some((a) => a.id === n.id)), ...added], s.sortKey),
          pending: { ...s.pending, ...Object.fromEntries(added.map((n) => [n.id, 'create' as const])) },
        }));
        if (added.length > 0) toast.success(`Kept ${added.length} ${added.length === 1 ? 'note' : 'notes'} from this device and syncing ${added.length === 1 ? 'it' : 'them'}.`);
      };

      const fetchRemote = async (run: number): Promise<void> => {
        const remote = await notesApi.list();
        if (run !== generation) return;

        set((s) => {
          const local = new Map(s.notes.map((n) => [n.id, n]));
          const onServer = new Set(remote.map((n) => n.id));
          const merged = remote
            .filter((n) => s.pending[n.id] !== 'delete')
            .map((n) => (s.pending[n.id] ? (local.get(n.id) ?? n) : n));
          const unsent = s.notes.filter((n) => s.pending[n.id] && s.pending[n.id] !== 'delete' && !onServer.has(n.id));
          const bases = { ...s.bases };
          const remoteChanged = { ...s.remoteChanged };
          const baseText = { ...s.baseText };
          for (const n of remote) {
            if (s.pending[n.id] && s.pending[n.id] !== 'delete') continue;
            const previous = bases[n.id];
            if (previous && previous !== n.updatedAt) {
              remoteChanged[n.id] = { previous, previousText: baseText[n.id], current: n.updatedAt };
            }
            bases[n.id] = n.updatedAt;
            baseText[n.id] = fingerprint(n);
          }
          return {
            notes: sortNotes([...merged, ...unsent], s.sortKey),
            bases,
            baseText,
            remoteChanged,
            dataMode: 'api',
            loaded: true,
          };
        });
        reconcileLegacy(remote);
      };

      const park = (owner: string): void => {
        const { notes, pending, dirty, bases, baseText, sent } = get();
        if (Object.keys(pending).length === 0) return;
        const unsent = { notes: notes.filter((n) => pending[n.id]), pending, dirty, bases, baseText, sent };
        localStorage.setItem(`${PARKED_PREFIX}${owner}`, JSON.stringify(unsent));
      };

      const unpark = (owner: string): void => {
        const key = `${PARKED_PREFIX}${owner}`;
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parked = JSON.parse(raw) as Pick<NotesState, 'notes' | 'pending'> & Partial<Pick<NotesState, 'dirty' | 'bases' | 'baseText' | 'sent'>>;
        set((s) => ({
          notes: sortNotes([...s.notes.filter((n) => !parked.pending[n.id]), ...parked.notes], s.sortKey),
          pending: { ...s.pending, ...parked.pending },
          dirty: { ...s.dirty, ...parked.dirty },
          bases: { ...s.bases, ...parked.bases },
          baseText: { ...s.baseText, ...parked.baseText },
          sent: { ...s.sent, ...parked.sent },
        }));
        localStorage.removeItem(key);
      };

      const emptyWorkspace = {
        ownerId: null,
        notes: [],
        pending: {},
        dirty: {},
        bases: {},
        baseText: {},
        sent: {},
        legacyNotes: [],
        failed: {},
        remoteChanged: {},
        conflicts: {},
        deleted: {},
        syncing: false,
        searchQuery: '',
        activeTag: null,
        isLoading: false,
        loaded: false,
      };

      const writeLocally = (note: Note, op: PendingOp, changed?: Dirty) =>
        set((s) => ({
          notes: sortNotes([note, ...s.notes.filter((n) => n.id !== note.id)], s.sortKey),
          pending: { ...s.pending, [note.id]: op },
          dirty: changed ? { ...s.dirty, [note.id]: { ...s.dirty[note.id], ...changed } } : s.dirty,
          failed: without(s.failed, note.id),
        }));

      return {
        ...emptyWorkspace,
        theme: initialTheme(),
        drawerOpen: false,
        sortKey: 'updatedAt',
        dataMode: 'api',

        openWorkspace: async (userId) => {
          const { ownerId } = get();
          if (ownerId !== userId) {
            generation += 1;
            stopRetrying();
            if (ownerId) {
              park(ownerId);
              set({ ...emptyWorkspace, notes: [] });
            } else if (get().notes.length > 0) {
              // A cache nobody can be shown to own (`migrate` already claimed any that could be).
              set({ ...emptyWorkspace, notes: [] });
            }
            unpark(userId);
            set({ ownerId: userId });
          }
          await get().loadNotes();
        },

        closeWorkspace: () => {
          generation += 1;
          stopRetrying();
          set(emptyWorkspace);
        },

        loadNotes: () =>
          enqueue(async () => {
            if (!useAuthStore.getState().user) return;
            const run = generation;
            set({ isLoading: true });
            try {
              await flush();
              if (run !== generation) return;
              await fetchRemote(run);
              // Notes adopted from the old cache are queued while reconciling; send them now.
              if (run === generation && Object.keys(get().pending).length > 0) await flush();
            } catch (error) {
              if (run !== generation) return;
              if (isNetworkFailure(error)) {
                set({ dataMode: 'local' });
                retryLater();
              } else if (!isStatus(error, 401) && !isAccountChanged(error)) toast.error(error instanceof Error ? error.message : 'Could not load notes.');
            } finally {
              if (run === generation) set({ isLoading: false });
            }
          }),

        sync: () => enqueue(flush),

        retry: async (id) => {
          set((s) => ({ failed: without(s.failed, id) }));
          await get().sync();
        },

        addNote: async (input) => {
          // After sign-out a late autosave has no owner, and must not reach the next account.
          if (!get().ownerId) throw new Error('Sign in to save notes.');
          const now = new Date().toISOString();
          const note: Note = {
            id: input.id ?? crypto.randomUUID(),
            title: cleanTitle(input.title),
            content: input.content,
            tags: mergeTags(input.tags),
            isFavorite: input.isFavorite ?? false,
            createdAt: now,
            updatedAt: now,
          };
          writeLocally(note, 'create');
          await get().sync();
          return get().notes.find((n) => n.id === note.id) ?? note;
        },

        updateNote: async (id, updates, base) => {
          const existing = get().notes.find((n) => n.id === id);
          if (!existing) throw new Error('Note not found.');
          const updated: Note = {
            ...existing,
            ...updates,
            title: updates.title !== undefined ? cleanTitle(updates.title) : existing.title,
            tags: updates.tags !== undefined ? mergeTags(updates.tags) : existing.tags,
            updatedAt: new Date().toISOString(),
          };
          const touchesText = updates.title !== undefined || updates.content !== undefined || updates.tags !== undefined;
          if (base) {
            set((s) => ({
              bases: { ...s.bases, [id]: base.version },
              baseText: base.text ? { ...s.baseText, [id]: base.text } : s.baseText,
            }));
          }
          writeLocally(updated, get().pending[id] === 'create' ? 'create' : 'update', {
            ...(touchesText ? { text: true as const } : {}),
            ...(updates.isFavorite !== undefined ? { favorite: true as const } : {}),
          });
          await get().sync();
          const reason = get().failed[id];
          if (reason) throw new Error(reason);
          return get().notes.find((n) => n.id === id) ?? updated;
        },

        deleteNote: async (id) => {
          const note = get().notes.find((n) => n.id === id);
          set((s) => ({
            deleted: note ? { ...s.deleted, [id]: note } : s.deleted,
            notes: s.notes.filter((n) => n.id !== id),
            // Queued even for a note still marked unsent: its create may be in flight, or have arrived
            // without an answer. Deleting a note the server never saw is a harmless 404.
            pending: { ...s.pending, [id]: 'delete' },
            dirty: without(s.dirty, id),
            sent: without(s.sent, id),
            failed: without(s.failed, id),
          }));
          toast(
            (t) =>
              createElement(
                'span',
                { className: 'flex items-center gap-3' },
                'Note deleted.',
                note &&
                  createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-secondary btn-sm',
                      onClick: () => {
                        toast.dismiss(t.id);
                        void get().restoreNote(note);
                      },
                    },
                    'Undo',
                  ),
              ),
            { id: `deleted-${id}`, duration: 8000 },
          );
          await get().sync();
        },

        restoreNote: async ({ id }) => {
          // Emptied on sign-out and account switch, so one account cannot restore into another.
          const note = get().deleted[id];
          if (!note) return;
          set((s) => ({ deleted: without(s.deleted, id) }));
          // A create also updates, so it is right whether the delete was sent, is in flight, or neither.
          writeLocally(note, 'create');
          await get().sync();
        },

        keepCopy: (id, text) => {
          const original = get().notes.find((n) => n.id === id);
          const copy = conflictedCopy({
            ...(original as Note),
            ...text,
            isFavorite: text.isFavorite ?? false,
          });
          writeLocally(copy, 'create');
          set((s) => ({ conflicts: { ...s.conflicts, [id]: copy.id } }));
          toast(`“${original?.title || 'Untitled note'}” changed in another tab. Your text was kept as a copy.`, { duration: 6000 });
          void get().sync();
          return copy.id;
        },

        adoptOtherTab: async () => {
          const { notes, bases, baseText } = get();
          await useNotesStore.persist.rehydrate();
          const before = new Map(notes.map((n) => [n.id, n]));
          set((s) => {
            const remoteChanged = { ...s.remoteChanged };
            for (const note of s.notes) {
              const old = before.get(note.id);
              if (!old) continue;
              const textChanged = fingerprint(old) !== fingerprint(note);
              if (!textChanged && old.isFavorite === note.isFavorite) continue;
              remoteChanged[note.id] = {
                previous: bases[note.id] ?? old.updatedAt,
                previousText: baseText[note.id],
                current: note.updatedAt,
                otherTab: textChanged ? 'text' : 'favorite',
              };
            }
            return { remoteChanged };
          });
        },

        toggleFavorite: async (id) => {
          const note = get().notes.find((n) => n.id === id);
          if (!note) return;
          const previous = { isFavorite: note.isFavorite, op: get().pending[id], dirty: get().dirty[id] };
          try {
            await get().updateNote(id, { isFavorite: !note.isFavorite });
          } catch (error) {
            // Refused by the server: put the heart back instead of leaving a change that can never sync.
            set((s) => ({
              notes: s.notes.map((n) => (n.id === id ? { ...n, isFavorite: previous.isFavorite } : n)),
              pending: previous.op ? { ...s.pending, [id]: previous.op } : without(s.pending, id),
              dirty: previous.dirty ? { ...s.dirty, [id]: previous.dirty } : without(s.dirty, id),
              failed: without(s.failed, id),
            }));
            toast.error(error instanceof Error ? error.message : 'Could not update the favourite.');
          }
        },

        importBackup: async (raw) => {
          const total: ImportResult = { imported: 0, skipped: 0, failed: 0 };
          let batch: unknown[] = [];
          let size = 0;
          const send = async () => {
            if (batch.length === 0) return;
            const part = await notesApi.import(batch);
            total.imported += part.imported;
            total.skipped += part.skipped;
            total.failed += part.failed;
            batch = [];
            size = 0;
          };
          const encoder = new TextEncoder();
          for (const note of raw) {
            const bytes = encoder.encode(JSON.stringify(note) ?? 'null').length + 1;
            // Far beyond any note the API accepts, and it would get the whole request refused.
            if (bytes > IMPORT_BYTES) {
              total.failed += 1;
              continue;
            }
            if (batch.length === IMPORT_BATCH || size + bytes > IMPORT_BYTES) await send();
            batch.push(note);
            size += bytes;
          }
          await send();
          await get().loadNotes();
          return total;
        },

        setTheme: (theme) => set({ theme }),
        setDrawerOpen: (isOpen) => set({ drawerOpen: isOpen }),
        setSearchQuery: (query) => set({ searchQuery: query }),
        setActiveTag: (tag) => set({ activeTag: tag }),
        setSortKey: (key) => set((s) => ({ sortKey: key, notes: sortNotes(s.notes, key) })),

        filteredNotes: () => {
          const { notes, searchQuery, activeTag } = get();
          const query = searchQuery.trim().toLowerCase();

          return notes.filter((note) => {
            if (activeTag && !note.tags.includes(activeTag)) return false;
            if (!query) return true;
            return searchText(note).includes(query) || note.tags.some((tag) => `#${tag}`.includes(query));
          });
        },
      };
    },
    {
      name: 'notes-storage',
      version: STORE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): PersistedState => ({
        ownerId: state.ownerId,
        notes: state.notes,
        pending: state.pending,
        dirty: state.dirty,
        bases: state.bases,
        baseText: state.baseText,
        sent: state.sent,
        legacyNotes: state.legacyNotes,
        theme: state.theme,
        sortKey: state.sortKey,
      }),
      migrate: (persisted, version) => {
        const old = persisted as Partial<PersistedState> | undefined;
        if (version >= STORE_VERSION || !old?.notes?.length) return persisted as PersistedState;
        // The previous version replaced notes freely, so keep a full copy before anything is reconciled.
        try {
          if (!localStorage.getItem(LEGACY_BACKUP_KEY)) localStorage.setItem(LEGACY_BACKUP_KEY, JSON.stringify(persisted));
        } catch {
          /* storage full: the notes themselves stay in the store */
        }
        const owner = legacyUserId();
        return { ...old, ownerId: owner, legacyNotes: owner ? old.notes : [], pending: {}, dirty: {}, bases: {} } as PersistedState;
      },
    }
  )
);
