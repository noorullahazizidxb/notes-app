import { useNotesStore } from '../store/notesStore';

const TONES = {
  ok: 'border-success-line bg-success-subtle text-success',
  warn: 'border-warning-line bg-warning-subtle text-warning',
} as const;

/** Where the latest changes live: on the server, on their way, or only on this device. */
export const SyncBadge = ({ className = '', compactBelowSm = false }: { className?: string; compactBelowSm?: boolean }) => {
  const offline = useNotesStore((s) => s.dataMode === 'local');
  const unsent = useNotesStore((s) => Object.keys(s.pending).length);
  const syncing = useNotesStore((s) => s.syncing);

  const label = offline
    ? unsent > 0
      ? `Offline · ${unsent} waiting`
      : 'Offline'
    : syncing
      ? 'Syncing'
      : unsent > 0
        ? `${unsent} waiting`
        : 'Synced';
  const warn = offline || (!syncing && unsent > 0);

  return (
    <span
      role="status"
      title={label}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
        warn ? TONES.warn : TONES.ok
      } ${compactBelowSm ? 'max-sm:h-8 max-sm:w-8 max-sm:justify-center max-sm:p-0' : ''} ${className}`}
    >
      <span
        className={`h-2 w-2 rounded-full bg-current ${syncing && !offline ? 'motion-safe:animate-pulse' : ''}`}
        aria-hidden="true"
      />
      <span className={compactBelowSm ? 'max-sm:sr-only' : ''}>{label}</span>
    </span>
  );
};

export default SyncBadge;
