/**
 * A group's page, the part that says what is going on: three numbers on top,
 * then the thread — its events in order, today marked, and under each what is
 * made for it with where it stands. fil.js reads it all from the documents;
 * this draws it.
 *
 * Calls back into app.js only from inside functions.
 */

import { render, state, view } from './app.js';
import { escapeHtml, chainLabel, documentHref, documentTitle, formatDayLong, whenText } from './format.js';
import { kindIconHtml } from './view-bits.js';
import { money } from './view-spends.js';
import { myNameIn } from './view-groups.js';
import { FIL_STAGES, filOnly, groupFil } from './fil.js';
import { dayNow, kindOf } from './dashboard.js';
import { eventName } from './ics.js';
import { progress } from './lists.js';
import { tally } from './polls.js';
import { gameStatus } from './scoring.js';
import { balances } from './spends.js';
import { getLanguage, t } from './i18n.js';

/** The stage each group's thread is kept to, while the app is open: none at first. */
const filShown = new Map();

/** The mark of each kind, as Home cards carry it. */
const FIL_MARK = { list: 'lists', poll: 'polls', spend: 'spends', game: 'games', board: 'ideas' };

/** A month as a heading: « décembre 2026 ». */
function filMonth(year, month) {
  try {
    return new Date(year, month - 1, 1).toLocaleDateString(getLanguage(), { month: 'long', year: 'numeric' });
  } catch {
    return `${month}/${year}`;
  }
}

/** Where a document stands, in a few words after its kind. */
function filMeta(item) {
  const one = item.document;
  const kind = kindOf(one);
  const parts = [t(`chain.kind.${kind || 'game'}`)];
  if (kind === 'poll') {
    parts.push(item.stage
      ? t('fil.answered', { count: tally(one).answered, total: (one.people || []).length })
      : t('fil.decided'));
  } else if (kind === 'list') {
    const { done, total } = progress(one);
    parts.push(t('fil.ticked', { done, total }));
  } else if (kind === 'spend') {
    const owed = balances(one).reduce((sum, row) => sum + (row.balance > 0 ? row.balance : 0), 0);
    if (item.owes) parts.push(t('spends.iOwe', { amount: money(item.owes, one) }));
    else if (owed) parts.push(t('fil.toSettle', { amount: money(owed, one) }));
    else parts.push(t('fil.settled'));
  } else if (kind === 'board') {
    parts.push(t('fil.ideas', { count: (one.cards || []).length }));
  } else {
    parts.push(t(gameStatus(one).finished ? 'fil.gameOver' : 'fil.gameOn'));
  }
  return parts.join(' · ');
}

function filItemHtml(item) {
  const one = item.document;
  const pill = item.mine
    ? `<span class="pill pill--mine">${escapeHtml(t('fil.mine'))}</span>`
    : item.waits.length
      ? `<span class="pill pill--waits">${escapeHtml(t('fil.waits', { name: item.waits.map(chainLabel).join(', ') }))}</span>`
      : item.done && kindOf(one) !== 'poll'
        ? `<span class="pill pill--done">${escapeHtml(t('relate.isDone'))}</span>`
        : '';
  const bar = kindOf(one) === 'list' && progress(one).total
    ? `<span class="fil__bar" aria-hidden="true"><span style="width:${Math.round((100 * progress(one).done) / progress(one).total)}%"></span></span>`
    : '';
  return `
    <button type="button" class="fil__item${item.done ? ' fil__item--done' : ''}" data-goto="${escapeHtml(documentHref(one))}">
      ${kindIconHtml(FIL_MARK[kindOf(one)] || 'games')}
      <span class="fil__text">
        <span class="fil__name">${escapeHtml(documentTitle(one))}</span>
        <span class="fil__meta">${escapeHtml(filMeta(item))}</span>
        ${bar}
      </span>
      ${pill}
    </button>`;
}

function filRowHtml(row) {
  if (row.type === 'year') return '';
  if (row.type === 'month') return `<li class="fil__month">${escapeHtml(filMonth(row.year, row.month))}</li>`;
  if (row.type === 'today') {
    return `<li class="fil__today">${escapeHtml(t('timeline.today', { day: formatDayLong(row.day) }))}</li>`;
  }
  const { poll, when, items, activities } = row;
  const meta = [whenText(poll, { long: true }), when === 'now' ? t('timeline.now') : '',
    activities ? t('count.activities', { count: activities }) : ''].filter(Boolean).join(' · ');
  return `
    <li class="fil__event fil__event--${when}">
      <div class="fil__card">
        <button type="button" class="fil__head" data-goto="${escapeHtml(documentHref(poll))}">
          <span class="fil__title">${escapeHtml(eventName(poll) || documentTitle(poll))}</span>
          <span class="fil__when">${escapeHtml(meta)}</span>
        </button>
        ${items.map((item) => filItemHtml(item)).join('')}
      </div>
    </li>`;
}

/**
 * The thread of a group, with its three numbers, and a last line to open each
 * tab already set on this group. Empty, a word to say so.
 */
export function filHtml(group) {
  const me = myNameIn(group.id) || '';
  const whole = groupFil(state, group.id, { me, today: dayNow() });
  const stage = FIL_STAGES.includes(filShown.get(group.id)) ? filShown.get(group.id) : '';
  const fil = filOnly(whole, stage);
  const anything = whole.rows.some((row) => row.type === 'event') || whole.undated.length;

  const counts = FIL_STAGES.map((one) => `
    <button type="button" class="fil-count fil-count--${one}" data-fil-stage="${one}"
            aria-pressed="${stage === one}">
      <span class="fil-count__n">${whole.counts[one]}</span>
      <span class="fil-count__label">${escapeHtml(t(`fil.stage.${one}`, { count: whole.counts[one] }))}</span>
    </button>`).join('');

  const rows = fil.rows.map((row) => filRowHtml(row)).join('');
  const undated = fil.undated.length
    ? `<div class="fil__card fil__card--undated">
         <h3 class="fil__title">${escapeHtml(t('fil.undated'))}</h3>
         ${fil.undated.map((item) => filItemHtml(item)).join('')}
       </div>`
    : '';
  const empty = stage && !fil.rows.some((row) => row.type === 'event') && !fil.undated.length
    ? `<p class="muted small">${escapeHtml(t('fil.noneAt'))}</p>`
    : '';

  const tabs = [['#/agenda', 'tab.agenda'], ['#/lists', 'tab.lists'], ['#/polls', 'tab.polls'],
    ['#/spends', 'tab.spends'], ['#/games', 'tab.games'], ['#/ideas', 'tab.ideas']]
    .map(([goto, label]) => `<button type="button" class="chip" data-group-tile="${escapeHtml(group.id)}" data-tile-goto="${goto}">${escapeHtml(t(label))}</button>`)
    .join('');

  return `
    <section class="section fil-page" aria-label="${escapeHtml(t('fil.title'))}">
      ${anything ? `<div class="fil-counts" role="group" aria-label="${escapeHtml(t('fil.filter'))}">${counts}</div>` : ''}
      ${rows ? `<ol class="fil">${rows}</ol>` : ''}
      ${undated}
      ${empty}
      ${anything ? '' : `<p class="muted small">${escapeHtml(t('group.nothing'))}</p>`}
      <div class="fil-tabs">
        <span class="muted small">${escapeHtml(t('group.seeAll'))}</span>
        ${tabs}
      </div>
    </section>`;
}

/** The three numbers: one touch keeps the thread to that stage, a second lets it go. */
export function bindFil(group) {
  view.querySelectorAll('[data-fil-stage]').forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.filStage;
      filShown.set(group.id, filShown.get(group.id) === next ? '' : next);
      render();
    });
  });
}
