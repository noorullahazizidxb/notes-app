import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Heart, PencilLine, Trash2 } from 'lucide-react';
import type { Note } from '../types/note';
import DeleteConfirmModal from './DeleteConfirmModal';
import { htmlToText } from '../utils/htmlText';

type NoteCardProps = {
  note: Note;
  activeTag: string | null;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onOpen: (id: string) => void;
  onTagClick: (tag: string) => void;
};

const formatDate = (isoDate: string): string =>
  new Date(isoDate).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

export const NoteCard = ({
  note,
  activeTag,
  onDelete,
  onToggleFavorite,
  onOpen,
  onTagClick,
}: NoteCardProps) => {
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const preview = htmlToText(note.content) || 'No additional text in this note…';

  return (
    <>
      <article className="group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-border bg-paper p-5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-accent/40 hover:shadow-md">
        {/* Top subtle accent line */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 origin-left bg-gradient-to-r from-accent via-accent-soft to-accent-2 opacity-60 transition-opacity duration-200 group-hover:opacity-100" />

        <div>
          {/* Header: Title, Timestamp, and Favorite Toggle */}
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-text transition-colors group-hover:text-accent">
                <button type="button" onClick={() => onOpen(note.id)} className="line-clamp-1 break-all rounded-lg text-left">
                  {note.title || 'Untitled note'}
                </button>
              </h3>
              <p className="mt-1 text-xs text-text-muted">Updated {formatDate(note.updatedAt)}</p>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(note.id);
              }}
              className={`-mr-2 -mt-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition active:scale-90 ${
                note.isFavorite
                  ? 'bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 dark:text-amber-400'
                  : 'text-text-muted hover:bg-paper-elevated hover:text-amber-500'
              }`}
              aria-label={note.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              aria-pressed={note.isFavorite}
            >
              <Heart className="h-4 w-4" fill={note.isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
          </div>

          <p className="mb-4 line-clamp-3 break-words text-sm leading-relaxed text-text-muted">{preview}</p>
        </div>

        <div>
          {/* Tags */}
          {note.tags.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-x-1.5 gap-y-2">
              {note.tags.slice(0, 4).map((tag) => {
                const isSelected = activeTag === tag;
                return (
                  <button
                    key={`${note.id}-${tag}`}
                    type="button"
                    onClick={() => onTagClick(tag)}
                    aria-label={`Filter by tag ${tag}`}
                    aria-pressed={isSelected}
                    className={`tap-target inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors ${
                      isSelected
                        ? 'bg-accent/15 text-accent font-semibold dark:bg-accent/25'
                        : 'bg-paper-elevated text-text-muted hover:bg-accent/10 hover:text-accent'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
              {note.tags.length > 4 && (
                <span className="text-xs text-text-muted">+{note.tags.length - 4}</span>
              )}
            </div>
          )}

          {/* Actions: Edit & Delete */}
          <div className="flex items-center gap-2 border-t border-border/80 pt-3">
            <button
              type="button"
              onClick={() => onOpen(note.id)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border bg-paper-elevated px-3 text-xs font-semibold text-text transition hover:border-accent hover:text-accent active:scale-[0.97]"
            >
              <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-transparent px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/10 active:scale-[0.97] dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      </article>

      <AnimatePresence>
        {showDeleteModal && (
          <DeleteConfirmModal
            title={note.title || 'Untitled note'}
            onConfirm={() => {
              setShowDeleteModal(false);
              onDelete(note.id);
            }}
            onCancel={() => setShowDeleteModal(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
};

export default NoteCard;
