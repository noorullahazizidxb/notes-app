import { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Plus, Tag, X } from 'lucide-react';
import { listItem } from '../../lib/motion/tokens';
import { normalizeTag } from '../../utils/tags';

type EditorTagBarProps = {
  tags: string[];
  onAddTag: (tag: string) => void;
  /** Returns a sentence when the tag cannot be removed (it is still written in the note). */
  onRemoveTag: (tag: string) => string | null;
};

export const EditorTagBar = ({ tags, onAddTag, onRemoveTag }: EditorTagBarProps) => {
  const [tagInput, setTagInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const add = () => {
    const raw = tagInput.trim();
    if (!raw) return;
    if (normalizeTag(raw) === null) {
      setNotice('Tags can use letters, numbers, “-” and “_”.');
      return;
    }
    setNotice(null);
    onAddTag(raw);
    setTagInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    }
  };

  return (
    <div>
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted">
        <Tag className="h-3.5 w-3.5" aria-hidden="true" />
        Tags
      </span>

      <AnimatePresence mode="popLayout" initial={false}>
        {tags.map((tag) => (
          <m.span
            key={tag}
            layout
            variants={listItem}
            initial="hidden"
            animate="show"
            exit="exit"
            className="inline-flex h-10 items-center rounded-lg border border-border bg-paper pl-3 text-xs font-medium text-text shadow-sm"
          >
            <span>#{tag}</span>
            <button
              type="button"
              onClick={() => setNotice(onRemoveTag(tag))}
              aria-label={`Remove tag ${tag}`}
              className="inline-flex h-10 w-9 items-center justify-center rounded-r-lg text-text-muted transition hover:text-rose-500"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </m.span>
        ))}
      </AnimatePresence>

      <m.div
        layout="position"
        className="inline-flex h-10 items-center rounded-lg border border-border bg-paper pl-3 transition-colors focus-within:border-accent focus-within:ring-4 focus-within:ring-accent-ring"
      >
        <label htmlFor="editor-tag-input" className="sr-only">
          Add tag
        </label>
        <input
          id="editor-tag-input"
          type="text"
          value={tagInput}
          onChange={(e) => {
            setTagInput(e.target.value);
            setNotice(null);
          }}
          aria-describedby={notice ? 'editor-tag-notice' : undefined}
          onKeyDown={handleKeyDown}
          placeholder="Add tag…"
          className="w-24 border-0 bg-transparent p-0 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-0 focus-visible:outline-none"
        />
        <button
          type="button"
          onClick={add}
          disabled={!tagInput.trim()}
          aria-label="Add tag"
          className="inline-flex h-10 w-9 items-center justify-center rounded-r-lg text-accent transition hover:text-accent-hover disabled:text-text-muted disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </m.div>
    </div>
      <p id="editor-tag-notice" role="status" className="mt-1.5 min-h-0 text-xs text-text-muted empty:hidden">
        {notice}
      </p>
    </div>
  );
};

export default EditorTagBar;
