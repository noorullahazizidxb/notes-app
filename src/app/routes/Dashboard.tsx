import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, WifiOff } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useNotesStore } from '../../store/notesStore';
import NoteGrid from '../../components/NoteGrid';
import NoteGridSkeleton from '../../components/NoteGridSkeleton';
import DashboardHero from '../../components/dashboard/DashboardHero';
import FilterToolbar from '../../components/dashboard/FilterToolbar';
import EmptyNotesState from '../../components/dashboard/EmptyNotesState';

export const Dashboard = () => {
  const navigate = useNavigate();
  const {
    notes,
    filteredNotes,
    setSearchQuery,
    searchQuery,
    activeTag,
    setActiveTag,
    sortKey,
    setSortKey,
    deleteNote,
    toggleFavorite,
    addNote,
    loadNotes,
    dataMode,
    isLoading,
    pending,
    failed,
    retry,
  } = useNotesStore();

  const displayedNotes = filteredNotes();
  const unsent = Object.keys(pending).length;

  const favorites = useMemo(() => notes.filter((n) => n.isFavorite).length, [notes]);
  const allTags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags))].sort(), [notes]);

  const refused = Object.entries(failed);

  const handleQuickCreate = async (title: string) => {
    try {
      const created = await addNote({ title, content: '<p></p>', tags: [], isFavorite: false });
      navigate(`/editor/${created.id}`, { state: { focus: title ? 'body' : 'title' } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the note.');
    }
  };

  const handleTagClick = (tag: string) => setActiveTag(activeTag === tag ? null : tag);

  return (
    <section className="space-y-6">
      <DashboardHero totalNotes={notes.length} favoriteNotes={favorites} onQuickCreate={handleQuickCreate} />

      {dataMode === 'local' && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning-line bg-warning-subtle px-4 py-3 text-sm text-warning"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 basis-56">
            Can’t reach the server.{' '}
            {unsent > 0
              ? `${unsent} ${unsent === 1 ? 'change is' : 'changes are'} saved on this device and will sync later.`
              : 'Changes you make are saved on this device and will sync later.'}
          </p>
          <button type="button" onClick={() => void loadNotes()} disabled={isLoading} className="btn btn-secondary btn-sm">
            {isLoading ? 'Retrying…' : 'Retry now'}
          </button>
        </div>
      )}

      {refused.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-[color:var(--color-danger)] px-4 py-3 text-sm text-[color:var(--color-danger)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 basis-56">
            {refused.length === 1 ? 'A note couldn’t be saved' : `${refused.length} notes couldn’t be saved`}: {refused[0][1]} The text is kept on
            this device.
          </p>
          <button type="button" onClick={() => refused.forEach(([id]) => void retry(id))} className="btn btn-secondary btn-sm">
            Retry
          </button>
        </div>
      )}

      <div className="space-y-5">
        <FilterToolbar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortKey={sortKey}
          onSortChange={setSortKey}
          allTags={allTags}
          activeTag={activeTag}
          onTagClick={handleTagClick}
          onClearTag={() => setActiveTag(null)}
          totalNotes={displayedNotes.length}
        />

        {isLoading && notes.length === 0 ? (
          <NoteGridSkeleton />
        ) : displayedNotes.length === 0 ? (
          <EmptyNotesState
            isFiltered={Boolean(searchQuery.trim() || activeTag)}
            onClearFilters={() => {
              setSearchQuery('');
              setActiveTag(null);
            }}
          />
        ) : (
          <NoteGrid
            notes={displayedNotes}
            activeTag={activeTag}
            onDelete={(id) => void deleteNote(id)}
            onToggleFavorite={(id) => void toggleFavorite(id)}
            onOpen={(id) => navigate(`/editor/${id}`)}
            onTagClick={handleTagClick}
          />
        )}
      </div>
    </section>
  );
};

export default Dashboard;
