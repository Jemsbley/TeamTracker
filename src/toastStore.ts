import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'error';

export type Toast = {
  id: number;
  message: string;
  kind: ToastKind;
  /** One button on the toast, e.g. Undo or Retry. Clicking it also closes it. */
  action?: { label: string; onClick: () => void };
};

type ToastOptions = Omit<Toast, 'id' | 'kind'> & {
  kind?: ToastKind;
  /** ms before it closes itself; null keeps it until dismissed. */
  duration?: number | null;
};

/** At most this many show at once; the oldest go first. */
const MAX_TOASTS = 3;

export const useToastStore = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));

let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function dismissToast(id: number) {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  useToastStore.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/** Show a toast; returns its id. Errors and toasts with a button stay up longer. */
export function toast({ kind = 'info', duration, ...rest }: ToastOptions): number {
  const id = nextId++;
  const t: Toast = { id, kind, ...rest };
  useToastStore.setState((s) => {
    const kept = s.toasts.slice(-(MAX_TOASTS - 1));
    for (const old of s.toasts) if (!kept.includes(old)) dismissToastTimer(old.id);
    return { toasts: [...kept, t] };
  });
  const ms = duration === undefined ? (kind === 'error' ? 8000 : t.action ? 6000 : 3500) : duration;
  if (ms !== null) timers.set(id, setTimeout(() => dismissToast(id), ms));
  return id;
}

function dismissToastTimer(id: number) {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
}
