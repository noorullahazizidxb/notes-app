import { useEditor, EditorContent, type Editor as TiptapEditor } from '@tiptap/react';
import Link from '@tiptap/extension-link';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, Link as LinkIcon, List, ListOrdered, Quote, Undo2, Redo2, Code, Heading1, Heading2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  /** Change this to replace the text with `value` (when another device saved a newer copy). */
  syncKey?: number;
  onReady?: (editor: TiptapEditor) => void;
};

const ToolbarButton = ({
  onClick,
  active,
  children,
  title,
}: {
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
  title: string;
}) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    onClick={onClick}
    className={`inline-flex h-9 w-9 items-center justify-center rounded-lg text-sm transition sm:h-10 sm:w-10 ${
      active
        ? 'bg-accent text-accent-text font-semibold shadow-xs'
        : 'text-text-muted hover:bg-paper-elevated hover:text-text'
    }`}
  >
    {children}
  </button>
);

/** ARIA toolbar pattern: the whole bar is one tab stop, and the arrow keys move inside it. */
const toolbarButtons = (bar: HTMLElement) => [...bar.querySelectorAll('button')];
const setTabStop = (bar: HTMLElement, stop: HTMLButtonElement) =>
  toolbarButtons(bar).forEach((button) => (button.tabIndex = button === stop ? 0 : -1));

const initToolbar = (bar: HTMLDivElement | null) => {
  if (bar && !bar.querySelector('button[tabindex="0"]')) setTabStop(bar, toolbarButtons(bar)[0]);
};

const moveInToolbar = (event: KeyboardEvent<HTMLDivElement>) => {
  const buttons = toolbarButtons(event.currentTarget);
  const at = buttons.indexOf(event.target as HTMLButtonElement);
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[event.key];
  if (at < 0 || to === undefined) return;
  event.preventDefault();
  const next = buttons[(to + buttons.length) % buttons.length];
  setTabStop(event.currentTarget, next);
  next.focus();
};

const LINK_REL = 'noopener noreferrer nofollow';

/** Only schemes the server keeps; a bare address gets https. */
export const toSafeUrl = (raw: string): string | null => {
  const value = raw.trim();
  if (!value) return null;
  if (/^(https?:|mailto:)/i.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) return null;
  return `https://${value}`;
};

/**
 * The editor owns its text. `value` seeds it, and later values are applied only when `syncKey`
 * changes, so a save response or re-render can never overwrite what is being typed.
 */
export const RichTextEditor = ({ value, onChange, syncKey = 0, onReady }: RichTextEditorProps) => {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({
        openOnClick: false,
        autolink: false,
        protocols: ['mailto'],
        HTMLAttributes: { rel: LINK_REL, target: '_blank' },
      }),
    ],
    content: value,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Note content',
        class:
          'min-h-[20rem] px-4 py-5 sm:px-6 focus:outline-none prose dark:prose-invert max-w-none text-text leading-relaxed font-sans',
      },
    },
    onUpdate: ({ editor: tiptapEditor }) => {
      onChange(tiptapEditor.getHTML());
    },
  });
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const firstSync = useRef(syncKey);
  const linkInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editor) onReady?.(editor);
  }, [editor, onReady]);

  // A newer copy from another device, applied only when asked for. The cursor stays about where it was.
  useEffect(() => {
    if (!editor || syncKey === firstSync.current) return;
    firstSync.current = syncKey;
    const { from, to } = editor.state.selection;
    // At the end stays at the end, so continuing to type appends.
    const atEnd = from >= editor.state.doc.content.size - 1;
    editor.commands.setContent(value || '<p></p>', false);
    const end = editor.state.doc.content.size;
    editor.commands.setTextSelection(atEnd ? end : { from: Math.min(from, end), to: Math.min(to, end) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `value` is deliberately read only when syncKey changes
  }, [editor, syncKey]);

  useEffect(() => {
    if (linkOpen) linkInput.current?.focus();
  }, [linkOpen]);

  const openLink = () => {
    if (!editor) return;
    setLinkValue((editor.getAttributes('link').href as string | undefined) ?? '');
    setLinkError(null);
    setLinkOpen(true);
  };

  const applyLink = () => {
    if (!editor) return;
    if (!linkValue.trim()) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const href = toSafeUrl(linkValue);
      if (!href) {
        setLinkError('Use a web address (https://…) or an email (mailto:…).');
        return;
      }
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setLinkOpen(false);
  };

  if (!editor) {
    return (
      <div className="rounded-2xl border border-border bg-paper p-8 text-center text-sm text-text-muted">
        Loading editor…
      </div>
    );
  }

  return (
    <div data-note-editor className="rounded-2xl border border-border bg-paper shadow-sm">
      {/* Stays under the navbar (h-16) while a long note scrolls. */}
      <div
        ref={initToolbar}
        role="toolbar"
        aria-label="Formatting"
        onKeyDown={moveInToolbar}
        onFocus={(event) => {
          if (event.target instanceof HTMLButtonElement) setTabStop(event.currentTarget, event.target);
        }}
        className="z-30 flex flex-wrap items-center gap-0.5 rounded-t-2xl sm:sticky sm:top-16 sm:gap-1 border-b border-border bg-paper p-2 sm:px-3">
        <ToolbarButton
          title="Bold (Ctrl+B)"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          title="Italic (Ctrl+I)"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" />
        </ToolbarButton>

        <div className="mx-1 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />

        <ToolbarButton
          title="Heading 1"
          active={editor.isActive('heading', { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          title="Heading 2"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>

        <div className="mx-1 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />

        <ToolbarButton title="Link" active={editor.isActive('link')} onClick={openLink}>
          <LinkIcon className="h-4 w-4" />
        </ToolbarButton>

        <div className="mx-1 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />

        <ToolbarButton
          title="Bullet List"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          title="Numbered List"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          title="Blockquote"
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          title="Code Block"
          active={editor.isActive('codeBlock')}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <Code className="h-4 w-4" />
        </ToolbarButton>

        <div className="mx-1 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />

        <ToolbarButton
          title="Undo (Ctrl+Z)"
          onClick={() => editor.chain().focus().undo().run()}
        >
          <Undo2 className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarButton
          title="Redo (Ctrl+Y)"
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo2 className="h-4 w-4" />
        </ToolbarButton>
      </div>

      {linkOpen && (
        <form
          className="flex flex-wrap items-center gap-2 border-b border-border bg-paper-elevated/50 p-2 sm:px-3"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setLinkOpen(false);
              editor.commands.focus();
            }
          }}
        >
          <label htmlFor="editor-link-url" className="sr-only">
            Link address
          </label>
          <input
            ref={linkInput}
            id="editor-link-url"
            type="text"
            inputMode="url"
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            placeholder="https://example.com"
            aria-invalid={linkError ? true : undefined}
            aria-describedby={linkError ? 'editor-link-error' : undefined}
            className="field-input min-w-0 flex-1 basis-48"
          />
          <button type="submit" className="btn btn-primary btn-sm">
            {linkValue.trim() ? 'Apply' : 'Remove link'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLinkOpen(false)}>
            Cancel
          </button>
          {linkError && (
            <p id="editor-link-error" role="alert" className="w-full text-xs font-medium text-[color:var(--color-danger)]">
              {linkError}
            </p>
          )}
        </form>
      )}

      {/* Editor Surface */}
      <div className="relative">
        <EditorContent editor={editor} />
        {editor.isEmpty && (
          <p aria-hidden="true" className="pointer-events-none absolute left-4 top-5 text-text-muted sm:left-6">
            Start writing. Type #hashtags anywhere to tag the note.
          </p>
        )}
      </div>
    </div>
  );
};

export default RichTextEditor;
