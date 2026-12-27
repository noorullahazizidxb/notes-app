import type { Note } from '../types/note';

/** Saves notes as a JSON file the Import button in Settings can read back. */
export const downloadNotes = (notes: Note[], prefix = 'notes-backup'): void => {
  const blob = new Blob([JSON.stringify(notes, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
};
