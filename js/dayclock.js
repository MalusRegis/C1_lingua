// Day arithmetic. A "day key" is a local calendar date string 'YYYY-MM-DD'.
// The learning day starts at 04:00 local time, so 02:30 still belongs to the previous day.

const pad = (n) => String(n).padStart(2, '0');

export function dayKey(date = new Date(), dayStartHour = 4) {
  const shifted = new Date(date.getTime() - dayStartHour * 3600 * 1000);
  return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}-${pad(shifted.getDate())}`;
}

function toUTC(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(key, n) {
  const t = new Date(toUTC(key) + n * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function diffDays(a, b) {
  return Math.round((toUTC(a) - toUTC(b)) / 86400000);
}

export function monthKey(key) {
  return key.slice(0, 7);
}

export function daysInMonth(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// Monday-based week id, used for the streak's "one missed day per week" rule.
export function weekStart(key) {
  const dow = (new Date(toUTC(key)).getUTCDay() + 6) % 7; // Mon = 0
  return addDays(key, -dow);
}
