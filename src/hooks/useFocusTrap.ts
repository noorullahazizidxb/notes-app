import { useEffect, useRef } from 'react';

type FocusTrapOptions = {
  isOpen: boolean;
  onClose?: () => void;
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const useFocusTrap = <T extends HTMLElement = HTMLElement>({
  isOpen,
  onClose,
}: FocusTrapOptions) => {
  const containerRef = useRef<T | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    // Save previously focused element to return focus later
    const previous = document.activeElement as HTMLElement | null;

    const container = containerRef.current;
    if (!container) return;

    let frame = 0;
    // Focus the first interactive element or container
    const focusable = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    if (focusable.length > 0) {
      // Small timeout to allow slide-in animation / DOM paint
      frame = requestAnimationFrame(() => {
        focusable[0]?.focus();
      });
    } else {
      container.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }

      if (e.key !== 'Tab') return;

      const currentFocusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);

      if (currentFocusables.length === 0) {
        e.preventDefault();
        return;
      }

      const firstElement = currentFocusables[0];
      const lastElement = currentFocusables[currentFocusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === firstElement || document.activeElement === container) {
          e.preventDefault();
          lastElement?.focus();
        }
      } else {
        if (document.activeElement === lastElement) {
          e.preventDefault();
          firstElement?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    // Runs on close and on unmount alike.
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKeyDown);
      const active = document.activeElement;
      // Leave focus alone when something else has already claimed it.
      if (active && active !== document.body && !container.contains(active)) return;
      const usable = previous?.isConnected && previous !== document.body && !previous.closest('[inert]');
      (usable ? previous : document.getElementById('main-content'))?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  return containerRef;
};
