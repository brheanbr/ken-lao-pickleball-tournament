// Event times are entered as local "YYYY-MM-DDTHH:mm" strings, which the
// browser reads in its own time zone.

/** e.g. "Fri, Oct 30, 6:00 PM". */
export function formatEventDate(startsAt) {
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const isInFuture = (startsAt, now = Date.now()) => new Date(startsAt).getTime() > now;

/** The current local time as "YYYY-MM-DDTHH:mm", for a new event's default. */
export function localDateTime(now = new Date()) {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
