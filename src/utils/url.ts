/** Schemes that run code or embed content when clicked. */
const UNSAFE_PROTOCOLS = new Set(['javascript:', 'data:', 'vbscript:']);

/**
 * `url` as a link target, or undefined when clicking it would run script.
 * Parsed the way the browser will resolve it, so tricks like
 * "java\tscript:" or leading spaces are caught too.
 */
export function safeHref(url: string): string | undefined {
  try {
    return UNSAFE_PROTOCOLS.has(new URL(url, window.location.href).protocol) ? undefined : url;
  } catch {
    return undefined;
  }
}
