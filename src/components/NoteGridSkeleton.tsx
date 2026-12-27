import SkeletonCard from './SkeletonCard';

/** Placeholder with the same grid as NoteGrid, so content arrives without a layout jump. */
export const NoteGridSkeleton = () => (
  <div role="status" aria-live="polite" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
    <span className="sr-only">Loading your notes…</span>
    {Array.from({ length: 6 }).map((_, i) => (
      <SkeletonCard key={i} />
    ))}
  </div>
);

export default NoteGridSkeleton;
