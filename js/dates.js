// Dates are kept as ISO text ("2026-11-24") and times as "17:00", like the Room converters.
// ISO dates compare correctly as plain strings, so ranges need no Date objects.

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');

export function toIso(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight of the given day (never UTC, so the day cannot shift). */
export function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today() {
  return toIso(new Date());
}

export function addDays(iso, days) {
  const date = parseIso(iso);
  date.setDate(date.getDate() + days);
  return toIso(date);
}

export function mondayOf(iso) {
  const date = parseIso(iso);
  return addDays(iso, -((date.getDay() + 6) % 7));
}

export function isValidIsoDate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  return toIso(parseIso(text)) === text;
}

export function isValidTime(text) {
  return typeof text === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
}

/** "24" */
export const formatDay = (iso) => String(parseIso(iso).getDate());

/** "24 Nov" */
export function formatDayMonth(iso) {
  const d = parseIso(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "Mon 24 Nov" */
export function formatWeekdayDayMonth(iso) {
  const d = parseIso(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function dayLabel(iso, todayIso = today()) {
  if (iso === todayIso) return 'Today';
  if (iso === addDays(todayIso, 1)) return 'Tomorrow';
  if (iso === addDays(todayIso, -1)) return 'Yesterday';
  return formatWeekdayDayMonth(iso);
}
