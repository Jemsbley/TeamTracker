import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useDialogStore, type DialogRequest } from '../../dialogStore';

/** Shows the oldest open dialog (see dialogStore). Mounted once at the app root. */
export default function DialogHost() {
  const current = useDialogStore((s) => s.queue[0]);
  if (!current) return null;
  // Keyed so every dialog starts with fresh input state.
  return <Dialog key={dialogKey(current)} req={current} />;
}

const keys = new WeakMap<DialogRequest, number>();
let keySeq = 0;
function dialogKey(req: DialogRequest) {
  if (!keys.has(req)) keys.set(req, ++keySeq);
  return keys.get(req)!;
}

function Dialog({ req }: { req: DialogRequest }) {
  const [value, setValue] = useState(req.kind === 'prompt' ? req.defaultValue ?? '' : '');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const cancel = () => {
    if (req.kind === 'alert') req.resolve();
    else if (req.kind === 'confirm') req.resolve(false);
    else req.resolve(null);
  };

  useEffect(() => {
    if (req.kind === 'prompt') inputRef.current?.select();
    else confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (req.kind === 'alert') return req.resolve();
    if (req.kind === 'confirm') return req.resolve(true);
    const problem = req.validate?.(value) ?? null;
    if (problem) {
      setError(problem);
      inputRef.current?.focus();
      return;
    }
    req.resolve(value);
  };

  const titleId = 'dialog-title';
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={submit}
        className="card w-full max-w-sm space-y-3 shadow-2xl"
      >
        <h2 id={titleId} className="text-base font-semibold text-white">
          {req.title}
        </h2>
        {req.message && <p className="text-sm text-valorant-muted whitespace-pre-line">{req.message}</p>}
        {req.kind === 'prompt' && (
          <div>
            {req.label && (
              <label className="label" htmlFor="dialog-input">
                {req.label}
              </label>
            )}
            <input
              id="dialog-input"
              ref={inputRef}
              className="input"
              value={value}
              placeholder={req.placeholder}
              aria-label={req.label ?? req.title}
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
            />
            {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          {req.kind !== 'alert' && (
            <button type="button" className="btn-ghost" onClick={cancel}>
              {req.cancelLabel ?? 'Cancel'}
            </button>
          )}
          <button ref={confirmRef} type="submit" className={req.danger ? 'btn-danger' : 'btn-primary'}>
            {req.confirmLabel ?? 'OK'}
          </button>
        </div>
      </form>
    </div>
  );
}
