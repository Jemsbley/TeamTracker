import { dismissToast, useToastStore, type ToastKind } from '../../toastStore';

const ACCENT: Record<ToastKind, string> = {
  info: 'border-white/15',
  success: 'border-emerald-400/40',
  error: 'border-red-400/50',
};

/** The stack of toasts, bottom center. Mounted once at the app root. */
export default function ToastHost() {
  const toasts = useToastStore((s) => s.toasts);
  if (toasts.length === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-3 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg border bg-valorant-panel px-3 py-2 text-sm text-valorant-accent shadow-xl ${ACCENT[t.kind]}`}
        >
          <span className="flex-1 min-w-0">{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="shrink-0 rounded px-2 py-1 text-sm font-semibold text-valorant-red hover:bg-white/5"
              onClick={() => {
                dismissToast(t.id);
                t.action!.onClick();
              }}
            >
              {t.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            className="shrink-0 px-1 text-valorant-muted hover:text-white"
            onClick={() => dismissToast(t.id)}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
