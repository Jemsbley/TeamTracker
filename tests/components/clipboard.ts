import { afterEach } from 'vitest';

/**
 * Replace navigator.clipboard for one test (jsdom has none; `undefined`
 * simulates a browser without it). Restored after each test.
 */
const original = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');

export function setClipboard(value: Partial<Clipboard> | undefined) {
  Object.defineProperty(window.navigator, 'clipboard', { value, configurable: true });
}

afterEach(() => {
  if (original) Object.defineProperty(window.navigator, 'clipboard', original);
  else delete (window.navigator as { clipboard?: unknown }).clipboard;
});
