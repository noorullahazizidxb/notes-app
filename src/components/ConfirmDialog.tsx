import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { m } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { backdrop, dialog } from '../lib/motion/tokens';

type ConfirmDialogProps = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Safer choices shown above the destructive one, e.g. "Sync now". */
  extra?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Confirmation for a destructive action, portalled to <body> so transformed ancestors (animated cards)
 * never trap its fixed positioning. Render inside <AnimatePresence> for the exit animation.
 * Cancel comes first in the DOM, so it receives initial focus.
 */
export const ConfirmDialog = ({ title, children, confirmLabel, cancelLabel = 'Cancel', extra, onConfirm, onCancel }: ConfirmDialogProps) => {
  useBodyScrollLock(true);
  const titleId = useId();
  const bodyId = useId();

  // Handles Escape, Tab cycling and focus return.
  const panelRef = useFocusTrap<HTMLDivElement>({ isOpen: true, onClose: onCancel });

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
    >
      <m.div
        variants={backdrop}
        initial="hidden"
        animate="show"
        exit="exit"
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onCancel}
        aria-hidden="true"
      />
      <m.div
        ref={panelRef}
        variants={dialog}
        initial="hidden"
        animate="show"
        exit="exit"
        className="relative w-full max-w-sm rounded-2xl border border-border bg-paper p-6 shadow-2xl"
      >
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-300">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 id={titleId} className="font-display text-xl font-bold text-text">
          {title}
        </h2>
        <p id={bodyId} className="mt-2 break-words text-sm leading-relaxed text-text-muted">
          {children}
        </p>
        {extra ? <div className="mt-5 flex flex-col gap-3 sm:flex-row">{extra}</div> : null}
        <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row-reverse">
          <button type="button" onClick={onCancel} className="btn btn-secondary flex-1 sm:order-2">
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="btn flex-1 bg-rose-700 text-white shadow-sm hover:bg-rose-800 sm:order-1"
          >
            {confirmLabel}
          </button>
        </div>
      </m.div>
    </div>,
    document.body,
  );
};

export default ConfirmDialog;
