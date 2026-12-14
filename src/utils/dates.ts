/**
 * A moment's calendar date (yyyy-mm-dd) where the user is. Prefer this to
 * `toISOString().slice(0, 10)`, which gives the UTC date: tomorrow's, every
 * evening, anywhere west of Greenwich.
 */
export function localISODate(d: Date = new Date()): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
