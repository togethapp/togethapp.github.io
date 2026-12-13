/**
 * Words and numbers as the screens show them: HTML escaping, scores typed in,
 * the title of anything, days and dates.
 *
 * Split out of app.js, which it calls back into: only from inside functions,
 * so the two may import each other.
 */

import { getPreset } from './games.js';
import { eventName } from './ics.js';
import { isValidList } from './lists.js';
import { isValidPoll } from './polls.js';
import { isValidSpend } from './spends.js';
import { isValidBoard } from './ideas.js';
import { allDocuments, ancestorsOf, isEventDoc, kindOf } from './dashboard.js';
import { getLanguage, t } from './i18n.js';
import { pollTitle } from './view-polls.js';
import { listTitle } from './view-lists.js';
import { spendTitle } from './view-spends.js';
import { boardTitle } from './view-ideas.js';
import { state } from './app.js';

/* ------------------------------------------------------------- utilities --- */

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]),
  );
}

/** Read a score input: '' means "not filled in" (null), otherwise a number. */
export function parseScore(raw) {
  const value = String(raw ?? '').trim().replace(',', '.');
  if (value === '') return null;
  const number = Number(value);
  return Number.isNaN(number) ? NaN : number;
}

export function parseIntOrNull(raw) {
  const value = String(raw ?? '').trim();
  if (value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : null;
}

export function presetLabel(preset) {
  return preset.labelKey ? t(preset.labelKey) : preset.name;
}

export function gameTitle(game) {
  if (game.name) return game.name;
  const preset = getPreset(game.presetId);
  return preset ? presetLabel(preset) : t('new.customLabel');
}

/** The title of a game or of a list, whichever this is. */
export function documentTitle(document_) {
  if (isValidList(document_)) return listTitle(document_);
  if (isValidPoll(document_)) return pollTitle(document_);
  if (isValidBoard(document_)) return boardTitle(document_);
  if (isValidSpend(document_)) return spendTitle(document_);
  return gameTitle(document_);
}

/** Where a document's page is, whatever its kind. */
export function documentHref(document_) {
  const page = { list: 'list', poll: 'poll', spend: 'spend', board: 'idea', game: 'game' }[kindOf(document_)] || 'game';
  return `#/${page}/${document_.id}`;
}

/** Every document this device holds, of every kind. */
export function everything() {
  return allDocuments(state);
}

/** What a document hangs from, up to its event: the farthest first. */
export function chainOf(document_) {
  return ancestorsOf(document_, everything());
}

/** A link in the chain, as it reads: an event says its day. */
export function chainLabel(document_) {
  const title = isEventDoc(document_) ? eventName(document_) || pollTitle(document_) : documentTitle(document_);
  return isEventDoc(document_) && document_.date ? t('event.named', { name: title, day: formatDay(document_.date) }) : title;
}

/**
 * A day written `AAAA-MM-JJ`, shown the way the reader's language shows days.
 * Built field by field rather than handed to Date(), which reads that form as
 * UTC midnight and so shows the day before, west of Greenwich.
 */
export function formatDay(day) {
  const [year, month, date] = String(day || '').split('-').map(Number);
  if (!year || !month || !date) return String(day || '');
  try {
    return new Date(year, month - 1, date).toLocaleDateString(getLanguage(), {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return String(day);
  }
}

/**
 * When an event is: its day — or its first and last, when it runs over
 * several — and its hour. `long` adds the weekday, as an agenda wants it.
 */
export function whenText(poll, { long = false } = {}) {
  const show = long ? formatDayLong : formatDay;
  const days = poll.until && poll.until > poll.date
    ? t('events.range', { from: show(poll.date), to: show(poll.until) })
    : show(poll.date);
  return [days, poll.at].filter(Boolean).join(' · ');
}

/**
 * A day in an agenda: the weekday matters as much as the number, since "jeudi"
 * is how anyone actually holds a date in their head. A day of another year
 * says its year: « ven. 8 janv. » in December reads as this year's otherwise.
 */
export function formatDayLong(day) {
  const [year, month, date] = String(day || '').split('-').map(Number);
  if (!year || !month || !date) return String(day || '');
  try {
    return new Date(year, month - 1, date).toLocaleDateString(getLanguage(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(year === new Date().getFullYear() ? {} : { year: 'numeric' }),
    });
  } catch {
    return formatDay(day);
  }
}

export function formatDate(timestamp) {
  try {
    return new Date(timestamp).toLocaleDateString(getLanguage(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

/** The app's own address, with no game attached to it. */
export function appLink() {
  const { origin, pathname, search } = location;
  return `${origin}${pathname}${search}`;
}
