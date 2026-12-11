import { useEffect, type RefObject } from 'react';

/**
 * For a horizontally scrolling strip of links or tabs (the header nav and
 * the Stats tabs on phones): whenever `key` changes, scroll the strip so its
 * active item — the first child matching `activeSelector` — sits centered.
 * Moves the strip only, never the page, and does nothing when the strip
 * isn't overflowing.
 */
export function useKeepActiveInView(
  ref: RefObject<HTMLElement>,
  activeSelector: string,
  key: unknown
) {
  useEffect(() => {
    const strip = ref.current;
    const active = strip?.querySelector<HTMLElement>(activeSelector);
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
    const s = strip.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    const target =
      strip.scrollLeft + (a.left - s.left) - (s.width - a.width) / 2;
    strip.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [ref, activeSelector, key]);
}
