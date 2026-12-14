import { useState, type RefObject } from 'react';
import { toast } from '../toastStore';

/** The card color (valorant-panel), so the PNG isn't transparent. */
export const PANEL_BG = '#1A2632';
/** The page color (valorant-dark), for captures of several cards. */
export const PAGE_BG = '#0F1923';

/** Mark an element inside a captured node to leave it out of the image. */
export const CAPTURE_IGNORE = 'data-capture-ignore';

type Props = {
  /** The element to capture. */
  target: RefObject<HTMLElement>;
  /** Download name, without ".png", used when the image can't be copied. */
  filename: string;
  /** Background behind the capture (default: the card color). */
  background?: string;
  className?: string;
};

/** Can this browser put a PNG on the clipboard? (Not older Firefox.) */
function canCopyImages(): boolean {
  return (
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function'
  );
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Render `node` to a PNG, minus anything marked CAPTURE_IGNORE. */
async function renderPng(node: HTMLElement, background: string): Promise<Blob> {
  // Loaded on first use: only needed when someone actually copies an image.
  const { toBlob } = await import('html-to-image');
  const blob = await toBlob(node, {
    backgroundColor: background,
    pixelRatio: Math.max(2, window.devicePixelRatio || 1),
    filter: (el) => !(el instanceof Element && el.hasAttribute(CAPTURE_IGNORE)),
  });
  if (!blob) throw new Error('Nothing to capture');
  return blob;
}

/**
 * Copies a DOM node to the clipboard as a PNG (for pasting into Discord),
 * or downloads it where the browser can't copy images. The button marks
 * itself to be left out of the capture.
 */
export default function CopyImageButton({ target, filename, background = PANEL_BG, className = '' }: Props) {
  const [busy, setBusy] = useState(false);

  const onClick = async () => {
    const node = target.current;
    if (!node || busy) return;
    setBusy(true);
    // Started before any await: Safari only allows the clipboard write if
    // the ClipboardItem is made during the click, holding a pending blob.
    const png = renderPng(node, background);
    png.catch(() => {}); // handled below; don't report it as unhandled
    try {
      if (canCopyImages()) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
          toast({ kind: 'success', message: 'Image copied — paste it anywhere' });
          return;
        } catch {
          // Not allowed or not supported here: save the file instead.
        }
      }
      download(await png, filename);
      toast({ message: "Image downloaded (this browser can't copy images)" });
    } catch {
      toast({ kind: 'error', message: "Couldn't create the image" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label="Copy as image"
      title="Copy as image"
      {...{ [CAPTURE_IGNORE]: '' }}
      className={`inline-flex h-6 w-6 items-center justify-center rounded text-valorant-muted hover:bg-white/10 hover:text-white disabled:opacity-50 ${className}`}
    >
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3.5 w-3.5" aria-hidden="true">
        <rect x="2.5" y="4" width="15" height="12" rx="2" />
        <circle cx="7.5" cy="8.5" r="1.5" />
        <path d="M17.5 13l-4-4-7.5 7" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
