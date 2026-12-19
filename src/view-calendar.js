/**
 * The agenda's calendar views: a day, three days, a week, a month, and a week
 * by person — beside the list it always had. Which one is shown is kept on the
 * device (`prefs.agendaMode`); the day it looks at, only while the app is open.
 *
 * Called by the agenda (view-spends.js), and calls back into app.js only from
 * inside functions.
 */

import { render, state, view } from './app.js';
import { escapeHtml, whenText } from './format.js';
import { pollTitle } from './view-polls.js';
import { groupFilter, OUTSIDE_GROUPS, rosterOf, shownDocs } from './view-groups.js';
import { isLive, dayNow, isActivity } from './dashboard.js';
import { eventName } from './ics.js';
import { savePrefs } from './storage.js';
import { t, getLanguage } from './i18n.js';
import {
  CALENDAR_MODES, calPeriod, calStep, calOn, calHourOn, calHours, calMonthWeeks, calPeople, calComes, calWeekStart,
} from './calendar.js';

/** How the agenda is shown: one of CALENDAR_MODES, the list unless chosen. */
export function agendaMode() {
  return CALENDAR_MODES.includes(state.prefs.agendaMode) ? state.prefs.agendaMode : 'list';
}

/** English weeks begin on Sunday, French ones on Monday. */
function calFirstDay() {
  return getLanguage() === 'en' ? 0 : 1;
}

function calAnchor() {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(state.agendaDay || '')) ? state.agendaDay : dayNow();
}

function calDate(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function calFormat(day, options) {
  try {
    return calDate(day).toLocaleDateString(getLanguage(), options);
  } catch {
    return day;
  }
}

/** The buttons that switch the agenda from one view to another. */
export function agendaModesHtml() {
  const mode = agendaMode();
  return `
    <div class="segmented segmented--kinds cal-modes" role="group" aria-label="${escapeHtml(t('cal.modes'))}">
      ${CALENDAR_MODES.map((option) => `
        <button type="button" class="segmented__option" data-agenda-mode="${option}"
                aria-pressed="${option === mode}">${escapeHtml(t(`cal.mode.${option}`))}</button>`).join('')}
    </div>`;
}

/** Every dated event and activity shown in the agenda, its group filter applied. */
function calEvents() {
  return shownDocs(state.polls).filter((poll) => isLive(poll) && poll.date);
}

function calName(poll) {
  return eventName(poll) || pollTitle(poll);
}

/** What the period being looked at is called: « décembre 2026 », « 14 – 20 déc. ». */
function calTitle(mode, days) {
  if (mode === 'month') {
    const anchor = calAnchor();
    return calFormat(`${anchor.slice(0, 8)}01`, { month: 'long', year: 'numeric' });
  }
  if (mode === 'day') return calFormat(days[0], { weekday: 'long', day: 'numeric', month: 'long' });
  const first = days[0];
  const last = days[days.length - 1];
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  return `${calFormat(first, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${calFormat(last, { day: 'numeric', month: 'short' })}`;
}

/** The agenda in one of its calendar views. */
export function calendarHtml() {
  const mode = agendaMode();
  const anchor = calAnchor();
  const days = calPeriod(mode, anchor, calFirstDay());
  const events = calEvents();
  const body = mode === 'month'
    ? calMonthHtml(events, anchor)
    : mode === 'people'
      ? calPeopleHtml(events, days)
      : calHoursHtml(events, days);
  const today = dayNow();
  const showsToday = mode === 'month' ? anchor.slice(0, 7) === today.slice(0, 7) : days.includes(today);
  return `
    <section class="section cal" data-cal-mode="${mode}">
      <div class="cal__bar">
        <button type="button" class="button button--small button--ghost cal__step" data-cal-step="-1" aria-label="${escapeHtml(t('cal.previous'))}">‹</button>
        <h2 class="cal__title">${escapeHtml(calTitle(mode, days))}</h2>
        <button type="button" class="button button--small button--ghost cal__step" data-cal-step="1" aria-label="${escapeHtml(t('cal.next'))}">›</button>
        <button type="button" class="button button--small cal__today" data-cal-today ${showsToday ? 'disabled' : ''}>${escapeHtml(t('cal.today'))}</button>
      </div>
      ${body}
    </section>`;
}

/* ------------------------------------------------------------------ month --- */

function calMonthHtml(events, anchor) {
  const [year, month] = anchor.split('-').map(Number);
  const weeks = calMonthWeeks(year, month, calFirstDay());
  const today = dayNow();
  const chosen = state.agendaPick && state.agendaPick.slice(0, 7) === anchor.slice(0, 7) ? state.agendaPick : null;
  // Only the events themselves: an event's programme shows inside it.
  const main = events.filter((poll) => !isActivity(poll, state.polls));
  const heads = weeks[0].map((cell) => `<span class="cal-month__head">${escapeHtml(calFormat(cell.day, { weekday: 'narrow' }))}</span>`).join('');
  const cells = weeks.flat().map(({ day, inMonth }) => {
    const on = calOn(main, day);
    const chips = on.slice(0, 2).map((poll) => `<span class="cal-chip">${escapeHtml(calName(poll))}</span>`).join('');
    const more = on.length > 2 ? `<span class="cal-more">${escapeHtml(t('cal.more', { count: on.length - 2 }))}</span>` : '';
    const classes = ['cal-month__day', inMonth ? '' : 'cal-month__day--out', day === today ? 'cal-month__day--today' : '', day === chosen ? 'cal-month__day--chosen' : '']
      .filter(Boolean).join(' ');
    const label = `${calFormat(day, { weekday: 'long', day: 'numeric', month: 'long' })}${on.length ? ` · ${t('cal.count', { count: on.length })}` : ''}`;
    return `
      <button type="button" class="${classes}" data-cal-pick="${day}" aria-label="${escapeHtml(label)}" aria-pressed="${day === chosen}">
        <span class="cal-month__num">${Number(day.slice(8))}</span>
        ${chips}${more}
      </button>`;
  }).join('');
  return `
    <div class="cal-month">${heads}${cells}</div>
    ${chosen ? calDayListHtml(main, chosen) : `<p class="muted small">${escapeHtml(t('cal.pickHint'))}</p>`}`;
}

/** Under the month, what the day touched holds, and a way to add to it. */
function calDayListHtml(events, day) {
  const on = calOn(events, day);
  return `
    <div class="cal-dayList">
      <h3>${escapeHtml(calFormat(day, { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>
      ${on.length ? `<div class="game-list">${on.map(calCardHtml).join('')}</div>` : `<p class="muted small">${escapeHtml(t('cal.nothing'))}</p>`}
      <button type="button" class="button button--small" data-goto="#/agenda/new?jour=${day}">${escapeHtml(t('cal.addThatDay'))}</button>
    </div>`;
}

function calCardHtml(poll) {
  return `
    <button type="button" class="game-card" data-goto="#/poll/${escapeHtml(poll.id)}">
      <span class="game-card__title">${escapeHtml(calName(poll))}
        <span class="pill">${escapeHtml(whenText(poll, { long: true }))}</span>
      </span>
    </button>`;
}

/* ------------------------------------------------- day, three days, week --- */

/**
 * Days side by side, the hours down the side: what has no hour in a strip at
 * the top, the rest at its hour — two at the same hour share the width.
 */
function calHoursHtml(events, days) {
  const hours = calHours(events, days);
  const first = hours[0];
  const today = dayNow();
  const heads = days.map((day) => `
    <button type="button" class="cal-grid__head${day === today ? ' cal-grid__head--today' : ''}" data-cal-open="${day}">
      <span>${escapeHtml(calFormat(day, { weekday: days.length > 3 ? 'narrow' : 'short' }))}</span>
      <span class="cal-grid__num">${Number(day.slice(8))}</span>
    </button>`).join('');
  const allDay = days.map((day) => {
    const on = calOn(events, day).filter((poll) => calHourOn(poll, day) === null);
    return `<div class="cal-grid__allday">${on.map((poll) => calEventButton(poll)).join('')}</div>`;
  }).join('');
  const columns = days.map((day) => {
    const timed = calOn(events, day).filter((poll) => calHourOn(poll, day) !== null);
    const blocks = calLayout(timed.map((poll) => ({ poll, hour: calHourOn(poll, day) }))).map(({ poll, hour, column, columns }) => {
      const style = `--cal-top:${hour - first};--cal-share:${columns};--cal-index:${column}`;
      return calEventButton(poll, 'cal-block', style, poll.at);
    }).join('');
    return `<div class="cal-grid__col${day === today ? ' cal-grid__col--today' : ''}">${blocks}</div>`;
  }).join('');
  const marks = hours.map((hour) => `<span class="cal-grid__hour">${String(hour).padStart(2, '0')}:00</span>`).join('');
  return `
    <div class="cal-grid" style="--cal-days:${days.length};--cal-hours:${hours.length}">
      <span></span>${heads}
      <span class="cal-grid__hour cal-grid__hour--allday">${escapeHtml(t('cal.allDay'))}</span>${allDay}
      <div class="cal-grid__hours">${marks}</div>
      <div class="cal-grid__body">${columns}</div>
    </div>
    ${days.length === 1 ? `<button type="button" class="button button--small" data-goto="#/agenda/new?jour=${days[0]}">${escapeHtml(t('cal.addThatDay'))}</button>` : ''}`;
}

/**
 * Where each timed event goes in its day's column: an hour tall, those that
 * would overlap side by side, sharing the width of their cluster.
 */
function calLayout(items) {
  const sorted = [...items].sort((a, b) => a.hour - b.hour);
  const placed = [];
  let cluster = [];
  let ends = [];
  const close = () => {
    for (const item of cluster) item.columns = ends.length;
    cluster = [];
    ends = [];
  };
  for (const item of sorted) {
    if (cluster.length && ends.every((end) => end <= item.hour)) close();
    let column = ends.findIndex((end) => end <= item.hour);
    if (column === -1) column = ends.length;
    ends[column] = item.hour + 1;
    const one = { ...item, column, columns: 1 };
    cluster.push(one);
    placed.push(one);
  }
  close();
  return placed;
}

function calEventButton(poll, extra = 'cal-chip', style = '', hour = '') {
  return `<button type="button" class="${extra}" data-goto="#/poll/${escapeHtml(poll.id)}"${style ? ` style="${style}"` : ''}>${hour ? `<span class="cal-block__hour">${escapeHtml(hour)}</span> ` : ''}${escapeHtml(calName(poll))}</button>`;
}

/* ---------------------------------------------------------------- people --- */

/**
 * A week, a row a day and a column a person: who comes to what. The group's
 * list of first names gives the columns when one group is chosen; otherwise
 * whoever appears that week. What names nobody gets a column of its own.
 */
function calPeopleHtml(events, days) {
  const inWeek = events.filter((poll) => days.some((day) => calOn([poll], day).length));
  const filter = groupFilter();
  const roster = filter && filter !== OUTSIDE_GROUPS ? rosterOf(filter) : [];
  const people = calPeople(inWeek, roster);
  const nobody = inWeek.some((poll) => !(poll.people || []).some((person) => String(person.name || '').trim()));
  const columns = [...people.map((name) => ({ name, has: (poll) => calComes(poll, name) })),
    ...(nobody ? [{ name: t('cal.nobody'), has: (poll) => !(poll.people || []).some((person) => String(person.name || '').trim()) }] : [])];
  if (!columns.length) {
    return `<p class="muted small">${escapeHtml(t('cal.nothingWeek'))}</p>`;
  }
  const today = dayNow();
  const head = `<span></span>${columns.map((column) => `<span class="cal-people__name">${escapeHtml(column.name)}</span>`).join('')}`;
  const rows = days.map((day) => {
    const on = calOn(events, day);
    return `
      <button type="button" class="cal-people__day${day === today ? ' cal-people__day--today' : ''}" data-cal-open="${day}">
        <span>${escapeHtml(calFormat(day, { weekday: 'short' }))}</span>
        <span class="cal-grid__num">${Number(day.slice(8))}</span>
      </button>
      ${columns.map((column) => `<div class="cal-people__cell">${on.filter(column.has).map((poll) => calEventButton(poll)).join('')}</div>`).join('')}`;
  }).join('');
  return `
    <div class="cal-people__scroll">
      <div class="cal-people" style="--cal-cols:${columns.length}">${head}${rows}</div>
    </div>`;
}

/* ------------------------------------------------------------------ bind --- */

export function bindCalendar() {
  view.querySelectorAll('[data-agenda-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      state.prefs = { ...state.prefs, agendaMode: button.dataset.agendaMode };
      savePrefs(state.prefs);
      render();
    });
  });
  view.querySelectorAll('[data-cal-step]').forEach((button) => {
    button.addEventListener('click', () => {
      const mode = agendaMode();
      const anchor = mode === 'week' || mode === 'people' ? calWeekStart(calAnchor(), calFirstDay()) : calAnchor();
      state.agendaDay = calStep(mode, anchor, Number(button.dataset.calStep));
      render();
    });
  });
  view.querySelector('[data-cal-today]')?.addEventListener('click', () => {
    state.agendaDay = null;
    state.agendaPick = dayNow();
    render();
  });
  view.querySelectorAll('[data-cal-pick]').forEach((button) => {
    button.addEventListener('click', () => {
      const day = button.dataset.calPick;
      state.agendaPick = state.agendaPick === day ? null : day;
      if (day.slice(0, 7) !== calAnchor().slice(0, 7)) state.agendaDay = day;
      render();
      view.querySelector('.cal-dayList')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });
  // A day's head, in the week or by person: open that day on its own.
  view.querySelectorAll('[data-cal-open]').forEach((button) => {
    button.addEventListener('click', () => {
      state.prefs = { ...state.prefs, agendaMode: 'day' };
      savePrefs(state.prefs);
      state.agendaDay = button.dataset.calOpen;
      render();
    });
  });
}
