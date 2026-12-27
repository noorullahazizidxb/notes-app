import { useState } from 'react';
import { ArrowRight, BookOpen, Heart } from 'lucide-react';

type DashboardHeroProps = {
  totalNotes: number;
  favoriteNotes: number;
  onQuickCreate: (title: string) => Promise<void>;
};

/** Page heading with counts and one-line quick capture, kept short so notes stay above the fold. */
export const DashboardHero = ({ totalNotes, favoriteNotes, onQuickCreate }: DashboardHeroProps) => {
  const [draftTitle, setDraftTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onQuickCreate(draftTitle.trim());
      setDraftTitle('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="surface-card hero-glow space-y-5 rounded-3xl p-5 sm:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-3xl font-bold leading-tight text-text sm:text-4xl">Your notes</h1>
        <ul className="flex flex-wrap gap-2 text-xs font-medium text-text-muted">
          <li className="inline-flex items-center gap-1.5 rounded-full border border-border bg-paper px-3 py-1.5">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">{totalNotes}</span> {totalNotes === 1 ? 'note' : 'notes'}
          </li>
          <li className="inline-flex items-center gap-1.5 rounded-full border border-border bg-paper px-3 py-1.5">
            <Heart className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            <span className="tabular-nums">{favoriteNotes}</span> {favoriteNotes === 1 ? 'favorite' : 'favorites'}
          </li>
        </ul>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="quick-capture-title" className="sr-only">
          Title of the new note
        </label>
        <input
          id="quick-capture-title"
          type="text"
          value={draftTitle}
          maxLength={180}
          onChange={(e) => setDraftTitle(e.target.value)}
          placeholder="What’s on your mind?"
          className="field-input sm:flex-1"
        />
        <button type="submit" disabled={isSubmitting} className="btn btn-primary">
          <span>Create note</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
};

export default DashboardHero;
