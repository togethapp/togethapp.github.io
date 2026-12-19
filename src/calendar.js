/**
 * The agenda as a calendar: which days a view shows, and what falls on each.
 *
 * Five ways to look at the same events besides the list: a day, three days, a
 * week, a month, and a week by person (a column each). Days are 'YYYY-MM-DD'
 * texts throughout, counted in UTC so a change of clocks never skips or
 * doubles one.
 *
 * Pure: the agenda (view-calendar.js) draws what this returns.
 */

/** The ways the agenda can be shown, in the order of their buttons. */
export const CALENDAR_MODES = ['list', 'day', 'three', 'week', 'month', 'people'];

const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;

function calParse(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function calText(date) {
  return date.toISOString().slice(0, 10);
}

/** The day `count` days after `day` (before, when negative). */
export function calShift(day, count) {
  const date = calParse(day);
  date.setUTCDate(date.getUTCDate() + count);
  return calText(date);
}

/** 0 for Sunday to 6 for Saturday. */
export function calWeekday(day) {
  return calParse(day).getUTCDay();
}

/** The first day of the week holding `day`, a week starting on `firstDay` (1: Monday). */
export function calWeekStart(day, firstDay = 1) {
  return calShift(day, -((calWeekday(day) - firstDay + 7) % 7));
}

/** `count` days in a row from `from`. */
export function calDays(from, count) {
  return Array.from({ length: count }, (_, index) => calShift(from, index));
}

/**
 * The weeks of a month as a grid, each a row of seven days: the month's own,
 * with the end of the month before and the start of the one after to fill the
 * first and last rows — `{ day, inMonth }`.
 */
export function calMonthWeeks(year, month, firstDay = 1) {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const start = calWeekStart(first, firstDay);
  const nextMonth = calStep('month', first, 1);
  const weeks = [];
  for (let from = start; from < nextMonth; from = calShift(from, 7)) {
    weeks.push(calDays(from, 7).map((day) => ({ day, inMonth: day.slice(0, 7) === first.slice(0, 7) })));
  }
  return weeks;
}

/** The days a view shows around `anchor`. */
export function calPeriod(mode, anchor, firstDay = 1) {
  if (mode === 'day') return [anchor];
  if (mode === 'three') return calDays(anchor, 3);
  if (mode === 'week' || mode === 'people') return calDays(calWeekStart(anchor, firstDay), 7);
  if (mode === 'month') {
    const [year, month] = anchor.split('-').map(Number);
    return calMonthWeeks(year, month, firstDay).flat().map((cell) => cell.day);
  }
  return [];
}

/** Where `anchor` moves for « previous » (-1) or « next » (1) in a view. */
export function calStep(mode, anchor, direction) {
  if (mode === 'day') return calShift(anchor, direction);
  if (mode === 'three') return calShift(anchor, 3 * direction);
  if (mode === 'month') {
    const [year, month] = anchor.split('-').map(Number);
    const index = year * 12 + (month - 1) + direction;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
  }
  return calShift(anchor, 7 * direction);
}

/** Whether an event takes up `day`: its own day, or any up to the one it runs until. */
export function calCovers(poll, day) {
  if (!poll || !DAY_TEXT.test(String(poll.date || ''))) return false;
  const last = poll.until && poll.until > poll.date ? poll.until : poll.date;
  return poll.date <= day && day <= last;
}

/**
 * What falls on `day`, in the order of a day: what has no hour first (it
 * takes the whole day), then by hour.
 */
export function calOn(polls, day) {
  return polls
    .filter((poll) => calCovers(poll, day))
    .sort((a, b) => {
      const ha = a.date === day && a.at ? a.at : '';
      const hb = b.date === day && b.at ? b.at : '';
      return ha.localeCompare(hb) || String(a.date).localeCompare(String(b.date));
    });
}

/** The hour an event begins on `day`, as a number of hours (19.5), or null for all day. */
export function calHourOn(poll, day) {
  if (poll.date !== day || !/^\d{2}:\d{2}$/.test(String(poll.at || ''))) return null;
  const [h, m] = poll.at.split(':').map(Number);
  return h + m / 60;
}

/**
 * The hours a day's grid shows: from 8 to 22 at least, widened to take in the
 * earliest and latest hour of what is shown.
 */
export function calHours(polls, days) {
  let first = 8;
  let last = 22;
  for (const day of days) {
    for (const poll of polls) {
      const hour = calHourOn(poll, day);
      if (hour === null) continue;
      first = Math.min(first, Math.floor(hour));
      last = Math.max(last, Math.min(23, Math.floor(hour) + 1));
    }
  }
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/**
 * Who appears in the events of a period, each once, as first written: the
 * columns of the view by person. A name written twice with other capitals is
 * one person.
 */
export function calPeople(polls, roster = []) {
  const seen = new Map();
  for (const name of [...roster, ...polls.flatMap((poll) => (poll.people || []).map((person) => person.name))]) {
    const clean = String(name || '').trim();
    if (clean && !seen.has(clean.toLowerCase())) seen.set(clean.toLowerCase(), clean);
  }
  return [...seen.values()];
}

/** Whether `name` is among who comes to an event. */
export function calComes(poll, name) {
  const wanted = String(name || '').trim().toLowerCase();
  return (poll.people || []).some((person) => String(person.name || '').trim().toLowerCase() === wanted);
}
