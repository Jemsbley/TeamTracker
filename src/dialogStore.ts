import { create } from 'zustand';

type Base = {
  title: string;
  message?: string;
  /** Label of the main button (default "OK"). */
  confirmLabel?: string;
  /** Style the main button as destructive. */
  danger?: boolean;
};

export type DialogRequest =
  | (Base & { kind: 'alert'; resolve: () => void })
  | (Base & { kind: 'confirm'; cancelLabel?: string; resolve: (ok: boolean) => void })
  | (Base & {
      kind: 'prompt';
      cancelLabel?: string;
      label?: string;
      defaultValue?: string;
      placeholder?: string;
      /** Error to show for this value, or null to accept it. */
      validate?: (value: string) => string | null;
      resolve: (value: string | null) => void;
    });

/** Open dialogs, oldest first; only the first is shown. */
export const useDialogStore = create<{ queue: DialogRequest[] }>(() => ({ queue: [] }));

function open<T>(make: (resolve: (v: T) => void) => DialogRequest): Promise<T> {
  return new Promise<T>((resolve) => {
    const req = make((v) => {
      useDialogStore.setState((s) => ({ queue: s.queue.filter((d) => d !== req) }));
      resolve(v);
    });
    useDialogStore.setState((s) => ({ queue: [...s.queue, req] }));
  });
}

/** In-app replacement for window.confirm. Resolves true for the main button. */
export function confirmDialog(opts: Omit<Extract<DialogRequest, { kind: 'confirm' }>, 'kind' | 'resolve'>) {
  return open<boolean>((resolve) => ({ kind: 'confirm', ...opts, resolve }));
}

/** In-app replacement for window.prompt. Resolves the entered text (trimmed
 * values are the caller's job), or null when cancelled. */
export function promptDialog(opts: Omit<Extract<DialogRequest, { kind: 'prompt' }>, 'kind' | 'resolve'>) {
  return open<string | null>((resolve) => ({ kind: 'prompt', ...opts, resolve }));
}

/** In-app replacement for window.alert. */
export function alertDialog(opts: Omit<Extract<DialogRequest, { kind: 'alert' }>, 'kind' | 'resolve'>) {
  return open<void>((resolve) => ({ kind: 'alert', ...opts, resolve }));
}
