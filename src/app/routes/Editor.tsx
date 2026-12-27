import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { FileQuestion } from 'lucide-react';
import { toast } from 'react-hot-toast';
import type { Editor as TiptapEditor } from '@tiptap/react';
import RichTextEditor from '../../components/RichTextEditor';
import DeleteConfirmModal from '../../components/DeleteConfirmModal';
import EmptyPanel from '../../components/EmptyPanel';
import EditorHeader from '../../components/editor/EditorHeader';
import EditorTagBar from '../../components/editor/EditorTagBar';
import EditorSkeleton from '../../components/editor/EditorSkeleton';
import { useNotesStore } from '../../store/notesStore';
import { FLUSH_EVENT } from '../../store/signOut';
import { countWords } from '../../utils/htmlText';
import { extractHashtags, mergeTags, reconcileTags } from '../../utils/tags';
import type { Note } from '../../types/note';

const AUTOSAVE_DELAY_MS = 1200;
const EMPTY_CONTENT = '<p></p>';
/** The server refuses longer notes, so say so before the text is lost to a failed save. */
const MAX_CONTENT_LENGTH = 60_000;

type Draft = { title: string; content: string; tags: string[]; isFavorite: boolean };

const NoteForm = ({ id, note }: { id: string; note: Note | undefined }) => {
  const navigate = useNavigate();
  const addNote = useNotesStore((s) => s.addNote);
  const keepCopy = useNotesStore((s) => s.keepCopy);
  const updateNote = useNotesStore((s) => s.updateNote);
  const deleteNote = useNotesStore((s) => s.deleteNote);
  const retrySync = useNotesStore((s) => s.retry);
  const queuedOffline = useNotesStore((s) => s.dataMode === 'local' && Boolean(s.pending[id]));
  const rejection = useNotesStore((s) => s.failed[id]);
  const conflictCopy = useNotesStore((s) => s.conflicts[id]);
  const remoteChange = useNotesStore((s) => s.remoteChanged[id]);

  const [title, setTitle] = useState(note?.title ?? '');
  const [content, setContent] = useState(note?.content || EMPTY_CONTENT);
  const [tags, setTags] = useState(note?.tags ?? []);
  const [isFavorite, setIsFavorite] = useState(note?.isFavorite ?? false);
  const [status, setStatus] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [syncKey, setSyncKey] = useState(0);

  // The latest values, readable by timers and unmount handlers without stale closures.
  const draft = useRef<Draft>({ title, content, tags, isFavorite });
  /** What the stored note held when the draft last matched it: only differences from this are saved. */
  const saved = useRef<Draft>({ title, content, tags, isFavorite });
  const unsaved = useRef(false);
  const timer = useRef<number>();
  const gone = useRef(false);
  /** The last change from elsewhere that the text here has taken into account. */
  const seenRemote = useRef(remoteChange);
  const editorRef = useRef<TiptapEditor | null>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const firstConflict = useRef(conflictCopy);

  const save = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!unsaved.current || gone.current) return;
    unsaved.current = false;

    const nextTags = reconcileTags(draft.current.tags, saved.current.content, draft.current.content);
    draft.current.tags = nextTags;
    setTags(nextTags);
    setStatus('saving');

    const next = { ...draft.current };
    const changes: Partial<Draft> = {
      ...(next.title !== saved.current.title ? { title: next.title } : {}),
      ...(next.content !== saved.current.content ? { content: next.content } : {}),
      ...(next.tags.join() !== saved.current.tags.join() ? { tags: next.tags } : {}),
      ...(next.isFavorite !== saved.current.isFavorite ? { isFavorite: next.isFavorite } : {}),
    };
    saved.current = next;
    const state = useNotesStore.getState();
    const exists = state.notes.some((n) => n.id === id);
    const change = state.remoteChanged[id];
    const unseen = change !== seenRemote.current ? change : undefined;
    seenRemote.current = change;
    const touchesText = 'title' in changes || 'content' in changes || 'tags' in changes;

    // Someone else wrote this note while this text was unsaved: both have to survive. Another tab
    // shares this cache, so copy here; for another device, name the version the text was written on
    // and the server refuses the overwrite.
    if (exists && touchesText && unseen?.otherTab === 'text') {
      keepCopy(id, next);
      return;
    }
    const base = unseen && !unseen.otherTab ? { version: unseen.previous, text: unseen.previousText } : undefined;
    // The store writes locally before syncing, and reports refusals through `failed`.
    if (!exists) await addNote({ id, ...next }).catch(() => undefined);
    else if (Object.keys(changes).length > 0) await updateNote(id, changes, base).catch(() => undefined);
    else await retrySync(id);
    setStatus(unsaved.current ? 'dirty' : 'saved');
  }, [addNote, keepCopy, retrySync, updateNote, id]);

  const edit = (changes: Partial<Draft>) => {
    Object.assign(draft.current, changes);
    if (changes.title !== undefined) setTitle(changes.title);
    if (changes.content !== undefined) setContent(changes.content);
    if (changes.tags !== undefined) setTags(changes.tags);
    if (changes.isFavorite !== undefined) setIsFavorite(changes.isFavorite);
    unsaved.current = true;
    setStatus('dirty');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
  };

  // A newer copy from another device is shown as soon as nothing here is waiting to be saved,
  // focused or not: text typed on top of a stale copy would overwrite the newer one.
  useEffect(() => {
    if (!note || unsaved.current || remoteChange === seenRemote.current) return;
    seenRemote.current = remoteChange;
    const changedText = note.title !== draft.current.title || note.content !== draft.current.content;
    if (changedText) toast('Updated with changes from another device.', { id: `remote-${id}` });
    const next = { title: note.title, content: note.content || EMPTY_CONTENT, tags: note.tags, isFavorite: note.isFavorite };
    draft.current = next;
    saved.current = { ...next };
    setTitle(next.title);
    setContent(next.content);
    setTags(next.tags);
    setIsFavorite(next.isFavorite);
    setSyncKey((key) => key + 1);
  }, [id, note, remoteChange]);

  // Another device saved first: this device's text now lives in a separate copy. Continue there.
  useEffect(() => {
    if (!conflictCopy || conflictCopy === firstConflict.current) return;
    window.clearTimeout(timer.current);
    const copyId = conflictCopy;
    const pendingText = unsaved.current ? { ...draft.current } : null;
    unsaved.current = false;
    gone.current = true;
    if (pendingText) void updateNote(copyId, pendingText).catch(() => undefined);
    toast('Continuing in your copy. The other device’s version stays on the original note.');
    navigate(`/editor/${copyId}`, { replace: true });
  }, [conflictCopy, navigate, updateNote]);

  // Leaving the page or closing the tab inside the autosave delay must not drop the last edits.
  useEffect(() => {
    const flush = () => void save();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!unsaved.current) return;
      flush();
      event.preventDefault();
      event.returnValue = '';
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        flush();
      }
    };
    window.addEventListener('pagehide', flush);
    // Signing out asks for the draft before it counts what is unsent.
    window.addEventListener(FLUSH_EVENT, flush);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener(FLUSH_EVENT, flush);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKeyDown);
      flush();
    };
  }, [save]);

  // A new note starts at its title, so no tabbing is needed to begin writing.
  const startsAt = useRef((useLocation().state as { focus?: 'title' | 'body' } | null)?.focus ?? (note ? undefined : 'title'));
  useEffect(() => {
    if (startsAt.current === 'title') titleRef.current?.focus();
  }, []);

  // Grows with its text, so a long title is never cut off at 320px.
  useEffect(() => {
    const field = titleRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }, [title]);

  const handleDelete = () => {
    window.clearTimeout(timer.current);
    unsaved.current = false;
    gone.current = true;
    const exists = useNotesStore.getState().notes.some((n) => n.id === id);
    navigate('/notes');
    if (exists) void deleteNote(id);
  };

  const removeTag = (tag: string): string | null => {
    // A tag that is still written in the note would come straight back.
    if (extractHashtags(draft.current.content).includes(tag)) return `Delete #${tag} from the text to remove this tag.`;
    edit({ tags: draft.current.tags.filter((t) => t !== tag) });
    return null;
  };

  const wordCount = useMemo(() => countWords(content), [content]);
  const tooLong = content.length > MAX_CONTENT_LENGTH;
  const headerStatus = rejection
    ? 'failed'
    : status === 'saved' && queuedOffline
      ? 'offline'
      : status;

  return (
    <section className="space-y-6">
      <h1 className="sr-only">{note ? 'Edit note' : 'New note'}</h1>
      <EditorHeader
        onBack={() => navigate('/notes')}
        status={headerStatus}
        isFavorite={isFavorite}
        onToggleFavorite={() => edit({ isFavorite: !isFavorite })}
        onDelete={() => setShowDeleteModal(true)}
        onSave={() => {
          unsaved.current = true;
          void save();
        }}
        onRetry={() => {
          if (unsaved.current) void save();
          else void retrySync(id);
        }}
        wordCount={wordCount}
      />

      {rejection && (
        <p
          role="alert"
          className="rounded-xl border border-[color:var(--color-danger)] px-4 py-3 text-sm font-medium text-[color:var(--color-danger)]"
        >
          Not synced: {rejection} Your text is kept on this device.
        </p>
      )}
      {tooLong && !rejection && (
        <p role="alert" className="rounded-xl border border-warning-line bg-warning-subtle px-4 py-3 text-sm font-medium text-warning">
          This note is over the {MAX_CONTENT_LENGTH.toLocaleString('en-US')} character limit, so it cannot sync yet. Shorten it or split it into two notes.
        </p>
      )}

      <div>
        <label htmlFor="editor-title" className="sr-only">
          Note title
        </label>
        <textarea
          ref={titleRef}
          id="editor-title"
          rows={1}
          value={title}
          maxLength={180}
          onChange={(e) => edit({ title: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              editorRef.current?.commands.focus('start');
            }
          }}
          placeholder="Untitled note"
          className="block w-full resize-none overflow-hidden rounded-lg border-0 bg-transparent px-0 font-display text-3xl font-bold leading-tight text-text placeholder:text-text-muted focus:outline-none focus:ring-0 focus-visible:ring-2 focus-visible:ring-accent-ring sm:text-4xl"
        />
      </div>

      <EditorTagBar
        tags={tags}
        onAddTag={(tag) => edit({ tags: mergeTags([...draft.current.tags, tag]) })}
        onRemoveTag={removeTag}
      />

      <RichTextEditor
        value={content}
        syncKey={syncKey}
        onReady={(instance) => {
          editorRef.current = instance;
          // Once only: quick capture already has its title, so carry on in the body.
          if (startsAt.current === 'body') {
            startsAt.current = undefined;
            instance.commands.focus('end');
          }
        }}
        onChange={(html) => edit({ content: html })}
      />

      <AnimatePresence>
        {showDeleteModal && (
          <DeleteConfirmModal
            title={title || 'Untitled note'}
            onConfirm={() => {
              setShowDeleteModal(false);
              handleDelete();
            }}
            onCancel={() => setShowDeleteModal(false)}
          />
        )}
      </AnimatePresence>
    </section>
  );
};

/** Waits for the note to be available, then mounts the form once per note id. */
const NoteLoader = ({ id, isNew }: { id: string; isNew: boolean }) => {
  const navigate = useNavigate();
  const note = useNotesStore((s) => s.notes.find((n) => n.id === id));
  const settled = useNotesStore((s) => s.loaded || (!s.isLoading && s.dataMode === 'local'));
  const [ready, setReady] = useState(isNew || Boolean(note));
  if (!ready && note) setReady(true);

  if (ready) return <NoteForm id={id} note={note} />;
  if (!settled) return <EditorSkeleton />;
  return (
    <EmptyPanel
      icon={FileQuestion}
      iconClassName="bg-paper-elevated text-text-muted"
      title="This note doesn’t exist or was deleted"
      body="It may have been removed on another device, or it belongs to a different account."
      action={
        <button type="button" onClick={() => navigate('/notes')} className="btn btn-primary">
          Back to notes
        </button>
      }
    />
  );
};

export const Editor = () => {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();

  // A new note gets its id up front, so autosave can never create it twice.
  if (!id) return <Navigate to={`/editor/${crypto.randomUUID()}`} replace state={{ isNew: true }} />;

  const isNew = Boolean((location.state as { isNew?: boolean } | null)?.isNew);
  return <NoteLoader key={id} id={id} isNew={isNew} />;
};

export default Editor;
