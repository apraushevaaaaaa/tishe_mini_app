// Original outline icons. Text labels carry the accessible names.
const line = (artwork) =>
  '<svg class="activity" viewBox="0 0 48 48" width="46" height="46" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  artwork +
  '</svg>'
export const activities = {
  talk: line(
    '<path d="M20 5C11 5 4 11 4 19c0 3 1 5 3 8l-2 8 9-4q3 1.5 6 1.5c9 0 16-6 16-13.5S29 5 20 5Z"/><path d="M39 21c7 5 6 11 3 15l1.5 7-8-3A14 14 0 0 1 20 36"/><path stroke-width="3.3" d="M13 19h.01M20 19h.01M27 19h.01"/>',
  ),
  eat: line(
    '<path d="M35 19h4c8 0 7 12-6 12M5 17h30v6a15 15 0 0 1-30 0Zm-2 23h37M13 12c3-4-3-4 0-8m8 7c3-4-3-4 0-8m8 9c3-4-3-4 0-8"/>',
  ),
  walk: line(
    '<path d="M13 32c-9 0-12-10-7-15C5 2 22 1 23 14c8 6 5 18-5 18M4 42h40M15 42V16m0 9 5-5M31 34c-3-3-3-7 0-10-1-8 9-10 10-1 6 5 2 11-2 11M35 42V28"/>',
  ),
  art: line(
    '<path d="m3 15 21-11 21 11v2H3ZM8 22v12m11-12v12m10-12v12m11-12v12M6 39h36M3 43h42"/><circle cx="24" cy="12" r="1" fill="currentColor"/>',
  ),
  study: line(
    '<path d="M24 13C19 9 11 8 4 9v28c7-1 15 0 20 4 5-4 13-5 20-4V9c-7-1-15 0-20 4v28M32 10v12l3.5-2.8L39 22V9"/><path d="M10 17q4 0 8 2m-8 5q4 0 8 2"/>',
  ),
  rest: line(
    '<path d="M5 30v-7C5-2 43-2 43 23v7"/><path d="M5 30c0-6 11-9 11-3v12c0 5-11 2-11-3Zm38 0c0-6-11-9-11-3v12c0 5 11 2 11-3Z"/>',
  ),
}
