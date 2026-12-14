import { describe, expect, it } from 'vitest';
import { safeHref } from '../../src/utils/url';

describe('safeHref', () => {
  it.each([
    'https://www.youtube.com/watch?v=abc',
    'http://example.com/vod',
    '/series/123',
    'series/123',
    '#notes',
    '?tab=maps',
    'mailto:coach@example.com',
    'HTTPS://EXAMPLE.COM',
  ])('keeps %s', (url) => {
    expect(safeHref(url)).toBe(url);
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'JAVASCRIPT:alert(1)',
    ' javascript:alert(1)',
    '\n\tjavascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'DATA:text/html;base64,PHNjcmlwdD4=',
    'vbscript:msgbox(1)',
    ' VBScript:msgbox(1)',
  ])('blocks %j', (url) => {
    expect(safeHref(url)).toBeUndefined();
  });

  it('blocks a URL the browser could not parse', () => {
    expect(safeHref('http://[::1')).toBeUndefined();
  });
});
