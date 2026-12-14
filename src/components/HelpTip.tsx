import { useId, useRef, useState, type ReactNode } from 'react';
import { useSettingsStore } from '../settingsStore';
import { useDismiss } from './useDismiss';

/**
 * A small "?" badge that reveals its children as a tooltip: on hover with a
 * mouse, and on tap (tap again, tap elsewhere or Escape to close) on touch
 * screens, where hover doesn't exist.
 */
export default function HelpTip({
  children,
  widthClass = 'w-64',
}: {
  children: ReactNode;
  /** Tailwind width class for the tooltip box. */
  widthClass?: string;
}) {
  // Settings → "Hide help tips".
  const hidden = useSettingsStore((s) => s.settings.hideHelpTips);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tipId = useId();
  useDismiss(wrapRef, open, setOpen);
  if (hidden) return null;
  return (
    <span ref={wrapRef} className="group relative flex -translate-y-px">
      <button
        type="button"
        aria-label="Help"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={(e) => {
          // Inside labels and clickable rows, a tap shouldn't also trigger them.
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-white/30 text-[10px] font-bold text-valorant-muted cursor-help"
      >
        ?
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={`pointer-events-none absolute right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 bottom-full mb-2 z-20 ${widthClass} rounded-md border border-white/10 bg-valorant-panel px-2.5 py-1.5 text-xs text-white shadow-lg transition-opacity duration-100 group-hover:opacity-100 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {children}
      </span>
    </span>
  );
}
