import { useEffect, type RefObject } from 'react';

/** Close a dropdown on a click outside `ref` or on Escape, while it's open. */
export function useDismiss(
  ref: RefObject<HTMLElement>,
  open: boolean,
  setOpen: (open: boolean) => void
) {
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, ref, setOpen]);
}
