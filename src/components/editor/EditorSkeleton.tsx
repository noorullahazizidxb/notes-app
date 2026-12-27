/** Placeholder with the editor's real proportions, so nothing jumps when the note arrives. */
export const EditorSkeleton = () => (
  <div role="status" aria-busy="true" className="space-y-6">
    <span className="sr-only">Loading note…</span>
    <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
      <div className="flex items-center justify-between border-b border-border/80 pb-4">
        <div className="h-10 w-24 rounded-xl bg-paper-elevated" />
        <div className="h-10 w-28 rounded-xl bg-paper-elevated" />
      </div>
      <div className="h-10 w-3/4 rounded-lg bg-paper-elevated" />
      <div className="h-96 rounded-2xl border border-border bg-paper" />
    </div>
  </div>
);

export default EditorSkeleton;
