import { useRef } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import type { Note } from '../types/note';
import { LIFT, SPRING, listItem } from '../lib/motion/tokens';
import NoteCard from './NoteCard';

type NoteGridProps = {
  notes: Note[];
  activeTag: string | null;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onOpen: (id: string) => void;
  onTagClick: (tag: string) => void;
};

/** Responsive card grid; cards reflow smoothly as filters, sorting or favorites change. */
export const NoteGrid = ({ notes, onDelete, ...cardHandlers }: NoteGridProps) => {
  const list = useRef<HTMLUListElement>(null);

  /**
   * Keyboard users carry on from the neighbouring note. Focus moves before the card leaves, so the
   * closing dialog finds it already placed. With no neighbour, the dialog falls back to the page.
   */
  const deleteAndMoveOn = (id: string, index: number) => {
    const neighbour = notes[index + 1] ?? notes[index - 1];
    if (neighbour) list.current?.querySelector<HTMLElement>(`[data-note="${CSS.escape(neighbour.id)}"] h3 button`)?.focus();
    onDelete(id);
  };

  return (
    <ul ref={list} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <AnimatePresence mode="popLayout">
        {notes.map((note, index) => (
          <m.li
            key={note.id}
            data-note={note.id}
            layout
            custom={index}
            variants={listItem}
            initial="hidden"
            animate="show"
            exit="exit"
            whileHover={LIFT}
            transition={SPRING.gentle}
            className="h-full min-w-0"
          >
            <NoteCard
              note={note}
              {...cardHandlers}
              onDelete={(id) => deleteAndMoveOn(id, index)}
            />
          </m.li>
        ))}
      </AnimatePresence>
    </ul>
  );
};

export default NoteGrid;
