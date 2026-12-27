import { create } from 'zustand';
import { toast } from 'react-hot-toast';
import { authApi } from '../lib/notesApi';
import { downloadNotes } from '../utils/exportNotes';
import { useAuthStore } from './authStore';
import { useNotesStore } from './notesStore';

/** Fired before unsent work is counted, so an open editor can hand over its draft. */
export const FLUSH_EVENT = 'notes:flush';

type SignOutState = {
  /** Number of unsent changes awaiting a decision, or null when no prompt is open. */
  unsynced: number | null;
  syncing: boolean;
  requestSignOut: () => Promise<void>;
  /** Try once more to send the changes; signs out when nothing is left. */
  syncNow: () => Promise<void>;
  /** Download the notes that have not reached the server. The prompt stays open. */
  exportUnsynced: () => void;
  /** Sign out and drop what could not be sent. */
  confirmSignOut: () => Promise<void>;
  cancelSignOut: () => void;
};

const unsentCount = (): number => {
  const { pending, legacyNotes } = useNotesStore.getState();
  return Object.keys(pending).length + legacyNotes.length;
};

const finish = async (): Promise<void> => {
  let serverSignedOut = true;
  await authApi.logout().catch(() => {
    serverSignedOut = false;
  });
  useNotesStore.getState().closeWorkspace();
  useAuthStore.getState().clearAuth(!serverSignedOut);
  toast.success('Signed out.');
};

/** One sign-out path for the account menu, drawer and settings, so none can silently discard work. */
export const useSignOutStore = create<SignOutState>()((set) => ({
  unsynced: null,
  syncing: false,
  requestSignOut: async () => {
    window.dispatchEvent(new Event(FLUSH_EVENT));
    await useNotesStore.getState().sync();
    const count = unsentCount();
    if (count > 0) set({ unsynced: count });
    else await finish();
  },
  syncNow: async () => {
    set({ syncing: true });
    try {
      await useNotesStore.getState().sync();
    } finally {
      set({ syncing: false });
    }
    const count = unsentCount();
    if (count > 0) {
      set({ unsynced: count });
      toast.error('Still can’t reach the server.');
    } else {
      set({ unsynced: null });
      await finish();
    }
  },
  exportUnsynced: () => {
    const { notes, pending, legacyNotes } = useNotesStore.getState();
    const unsent = [
      ...notes.flatMap((note) => {
        if (pending[note.id] === 'create') return [note];
        // Import skips ids the account already has, so an edit needs its own to come back.
        if (pending[note.id] === 'update') return [{ ...note, id: crypto.randomUUID(), title: `${note.title || 'Untitled note'} (unsent edit)`.slice(0, 180) }];
        return [];
      }),
      ...legacyNotes,
    ];
    downloadNotes(unsent, 'notes-unsynced');
    toast.success(`Saved ${unsent.length} ${unsent.length === 1 ? 'note' : 'notes'} to a file.`);
  },
  confirmSignOut: async () => {
    set({ unsynced: null });
    await finish();
  },
  cancelSignOut: () => set({ unsynced: null }),
}));
