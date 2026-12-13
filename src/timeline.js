/**
 * The agenda as one line through time: every dated event, past and coming, in
 * order, each year and month announced once, and today marked where it falls —
 * so which year a day belongs to never has to be guessed.
 *
 * Pure: the agenda (view-spends.js) draws the rows this returns.
 */

/** The last day an event covers: its own, or the end of its range. */
function lastDayOf(poll) {
  return poll.until && poll.until > poll.date ? poll.until : poll.date;
}

/**
 * The rows of the timeline, top to bottom: `{ type: 'year', year }`,
 * `{ type: 'month', year, month }`, `{ type: 'today', day }` and
 * `{ type: 'event', poll, when }`, `when` being 'past', 'now' or 'coming'.
 * Today always has its row — under its own year and month, even when nothing
 * happens then — so the line says where one stands. An event of today comes
 * after it; one begun before and still running, before it, marked 'now'.
 */
export function timelineRows(polls = [], today = '') {
  const dated = polls
    .filter((poll) => poll && /^\d{4}-\d{2}-\d{2}$/.test(String(poll.date || '')))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.at || '').localeCompare(String(b.at || '')));
  const entries = dated.map((poll) => ({ day: poll.date, poll }));
  if (/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    const at = entries.findIndex((entry) => entry.day >= today);
    entries.splice(at === -1 ? entries.length : at, 0, { day: today, today: true });
  }

  const rows = [];
  let year = '';
  let month = '';
  for (const entry of entries) {
    const [y, m] = entry.day.split('-');
    if (y !== year) {
      rows.push({ type: 'year', year: Number(y) });
      year = y;
      month = '';
    }
    if (m !== month) {
      rows.push({ type: 'month', year: Number(y), month: Number(m) });
      month = m;
    }
    if (entry.today) {
      rows.push({ type: 'today', day: entry.day });
      continue;
    }
    const last = lastDayOf(entry.poll);
    const when = !today ? 'coming' : last < today ? 'past' : entry.poll.date <= today ? 'now' : 'coming';
    rows.push({ type: 'event', poll: entry.poll, when });
  }
  return rows;
}

/**
 * Where a year begins in a list of days sorted one way or the other: the year
 * to announce before each, or '' when it is the same as the one before. The
 * first is announced only when it is not `year` (this one): a list of this
 * year's events needs no heading, one reaching into the next does.
 */
export function yearBreaks(days = [], year = 0) {
  let previous = String(year);
  return days.map((day) => {
    const own = String(day || '').slice(0, 4);
    if (!own || own === previous) return '';
    previous = own;
    return own;
  });
}
