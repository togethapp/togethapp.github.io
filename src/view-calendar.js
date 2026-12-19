/**
 * The agenda's calendar views: a day, three days, a week and a month — beside the list it always had. Which one is shown is kept on the
 * device (`prefs.agendaMode`); the day it looks at, only while the app is open.
 *
 * Called by the agenda (view-spends.js), and calls back into app.js only from
 * inside functions.
 */

import { flash, render, state, view } from './app.js';
import { escapeHtml, whenText } from './format.js';
import { pollTitle, replacePoll } from './view-polls.js';
import { shownDocs, isOrganiser } from './view-groups.js';
import { EVENT_CATEGORIES, eventCategory, setPollDate, seeksDay } from './polls.js';
import { isLive, dayNow, isActivity } from './dashboard.js';
import { eventName } from './ics.js';
import { savePrefs } from './storage.js';
import { t, getLanguage } from './i18n.js';
import {
  CALENDAR_MODES, calPeriod, calStep, calOn, calHourOn, calHours, calMonthWeeks, calWeekStart, calClock, calMoved, calProposed,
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

/**
 * The slots of what still looks for its day — the same questions the agenda
 * lists under « À décider » —, drawn dashed on the days they offer.
 */
function calStillToVote() {
  return calProposed(shownDocs(state.polls).filter((poll) => isLive(poll) && !poll.date && !poll.closedAt && seeksDay(poll)));
}

function calName(entry) {
  const poll = entry.proposed ? entry.poll : entry;
  const name = eventName(poll) || pollTitle(poll);
  return entry.proposed ? `${name} ?` : name;
}

/** The class and spoken words that set a slot to vote on apart from an event. */
function calMaybe(entry) {
  return entry.proposed ? { extra: ' cal-maybe', label: ` aria-label="${escapeHtml(`${calName(entry)} · ${t('cal.proposed')}`)}"` } : { extra: '', label: '' };
}

/** Whether this device may drag an entry: an event it organises, not a slot to vote on. */
function calCanMove(entry) {
  return !entry.proposed && isOrganiser(entry);
}

/** ` data-cat="sport"`: what colours an event in the agenda, or nothing. */
export function catAttr(poll) {
  const kind = eventCategory(poll);
  return kind ? ` data-cat="${kind}"` : '';
}

/** An event's category as a small coloured label, for its card in the list. */
export function catTagHtml(poll) {
  const kind = eventCategory(poll);
  return kind ? `<span class="cat-tag" data-cat="${kind}">${escapeHtml(t(`events.cat.${kind}`))}</span>` : '';
}

/**
 * The categories to pick from, a tap each, the one held pressed — a second
 * tap on it takes it away. `attr` names the data attribute the screen binds.
 */
export function catPickHtml(current, attr) {
  return `
    <div class="stack stack--tight">
      <span>${escapeHtml(t('events.category'))}</span>
      <div class="row row--chips cat-pick" role="group" aria-label="${escapeHtml(t('events.category'))}">
        ${EVENT_CATEGORIES.map((kind) => `
          <button type="button" class="chip${kind === current ? ' chip--on' : ''}" ${attr}="${kind}" aria-pressed="${kind === current}">
            <span class="cat-dot" data-cat="${kind}" aria-hidden="true"></span>${escapeHtml(t(`events.cat.${kind}`))}
          </button>`).join('')}
      </div>
    </div>`;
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
  const proposed = calStillToVote();
  const body = mode === 'month' ? calMonthHtml(events, anchor, proposed) : calHoursHtml([...events, ...proposed], days);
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

function calMonthHtml(events, anchor, proposed = []) {
  const [year, month] = anchor.split('-').map(Number);
  const weeks = calMonthWeeks(year, month, calFirstDay());
  const today = dayNow();
  const chosen = state.agendaPick && state.agendaPick.slice(0, 7) === anchor.slice(0, 7) ? state.agendaPick : null;
  // Only the events themselves: an event's programme shows inside it.
  const main = [...events.filter((poll) => !isActivity(poll, state.polls)), ...proposed];
  const heads = weeks[0].map((cell) => `<span class="cal-month__head">${escapeHtml(calFormat(cell.day, { weekday: 'narrow' }))}</span>`).join('');
  const cells = weeks.flat().map(({ day, inMonth }) => {
    const on = calOn(main, day);
    const chips = on.slice(0, 2).map((poll) => `<span class="cal-chip${calMaybe(poll).extra}"${catAttr(poll)}>${escapeHtml(calName(poll))}</span>`).join('');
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
  const when = whenText(poll, { long: true });
  return `
    <button type="button" class="game-card" data-goto="#/poll/${escapeHtml(poll.id)}">
      <span class="game-card__title">${escapeHtml(calName(poll))}
        <span class="pill">${escapeHtml(poll.proposed ? `${when} · ${t('cal.proposed')}` : when)}</span>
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
    return `<div class="cal-grid__allday" data-cal-allday="${day}">${on.map((poll) => calEventButton(poll, day)).join('')}</div>`;
  }).join('');
  const columns = days.map((day) => {
    const timed = calOn(events, day).filter((poll) => calHourOn(poll, day) !== null);
    const blocks = calLayout(timed.map((poll) => ({ poll, hour: calHourOn(poll, day) }))).map(({ poll, hour, column, columns }) => {
      const style = `--cal-top:${hour - first};--cal-share:${columns};--cal-index:${column}`;
      return calEventButton(poll, day, 'cal-block', style, poll.at);
    }).join('');
    return `<div class="cal-grid__col${day === today ? ' cal-grid__col--today' : ''}" data-cal-col="${day}">${blocks}</div>`;
  }).join('');
  const marks = hours.map((hour) => `<span class="cal-grid__hour">${String(hour).padStart(2, '0')}:00</span>`).join('');
  const movable = days.some((day) => calOn(events, day).some(calCanMove));
  return `
    <div class="cal-grid" style="--cal-days:${days.length};--cal-hours:${hours.length}" data-cal-first="${first}" data-cal-count="${hours.length}">
      <span></span>${heads}
      <span class="cal-grid__hour cal-grid__hour--allday">${escapeHtml(t('cal.allDay'))}</span>${allDay}
      <div class="cal-grid__hours">${marks}</div>
      <div class="cal-grid__body">${columns}</div>
    </div>
    ${movable ? `<p class="muted small">${escapeHtml(t('cal.dragHint'))}</p>` : ''}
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

/**
 * An event in a day, three days or a week. Its organiser can pick it up and
 * put it down elsewhere (bindCalDrag): `day` is the day it was picked up on.
 */
function calEventButton(poll, day, extra = 'cal-chip', style = '', hour = '') {
  const drag = calCanMove(poll) ? ` data-cal-drag="${escapeHtml(poll.id)}" data-cal-from="${day}"` : '';
  const maybe = calMaybe(poll);
  return `<button type="button" class="${extra}${maybe.extra}"${maybe.label} data-goto="#/poll/${escapeHtml(poll.id)}"${catAttr(poll)}${drag}${style ? ` style="${style}"` : ''}>${hour ? `<span class="cal-block__hour">${escapeHtml(hour)}</span> ` : ''}${escapeHtml(calName(poll))}</button>`;
}

/* ------------------------------------------------------------------ drag --- */

/** How long a finger rests on an event before it lifts, in milliseconds. */
const CAL_HOLD = 350;

/**
 * Move an event by dragging it: with a mouse, as soon as it moves; with a
 * finger, once held still a moment — moving at once is scrolling the page.
 * Put down in a day's column, it takes that day and the hour under it (to the
 * quarter); in the strip at the top, that day and no hour. A tap still opens it.
 */
function bindCalDrag() {
  const grid = view.querySelector('.cal-grid');
  if (!grid) return;
  const first = Number(grid.dataset.calFirst);
  const count = Number(grid.dataset.calCount);
  grid.querySelectorAll('[data-cal-drag]').forEach((node) => {
    let start = null;
    let timer = 0;
    let dragging = false;
    let swallow = false;
    let drop = null;
    const mark = document.createElement('div');
    mark.className = 'cal-drop';

    const target = (x, y) => {
      const under = document.elementsFromPoint(x, y).find((element) => !node.contains(element) && element !== mark);
      const column = under?.closest('[data-cal-col]');
      if (column && grid.contains(column)) {
        const box = column.getBoundingClientRect();
        const hours = first + (y - start.grab - box.top) / (box.height / count);
        const clock = calClock(Math.min(first + count - 0.25, Math.max(first, hours)));
        return { day: column.dataset.calCol, at: clock, column };
      }
      const strip = under?.closest('[data-cal-allday]');
      if (strip && grid.contains(strip)) return { day: strip.dataset.calAllday, at: null, strip };
      return null;
    };
    const show = (spot) => {
      grid.querySelectorAll('.cal-grid__allday--over').forEach((one) => one.classList.remove('cal-grid__allday--over'));
      mark.remove();
      if (!spot) return;
      if (spot.strip) {
        spot.strip.classList.add('cal-grid__allday--over');
        return;
      }
      const [h, m] = spot.at.split(':').map(Number);
      mark.style.setProperty('--cal-top', String(h + m / 60 - first));
      mark.textContent = spot.at;
      spot.column.append(mark);
    };
    const lift = () => {
      dragging = true;
      node.classList.add('cal-dragging');
      if (start.touch) navigator.vibrate?.(10);
    };
    const reset = () => {
      clearTimeout(timer);
      start = null;
      dragging = false;
      drop = null;
      node.classList.remove('cal-dragging');
      node.style.removeProperty('transform');
      show(null);
    };

    node.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const box = node.getBoundingClientRect();
      start = { x: event.clientX, y: event.clientY, id: event.pointerId, touch: event.pointerType !== 'mouse', grab: node.classList.contains('cal-block') ? event.clientY - box.top : 0 };
      // A mouse keeps sending its moves here even once off the event; a finger
      // only once held, so that until then the page can still scroll.
      if (!start.touch) node.setPointerCapture?.(start.id);
      if (start.touch) {
        timer = setTimeout(() => {
          if (!start) return;
          node.setPointerCapture?.(start.id);
          lift();
        }, CAL_HOLD);
      }
    });
    node.addEventListener('pointermove', (event) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!dragging) {
        if (Math.hypot(dx, dy) < 6) return;
        // A finger that moves before the hold is over is scrolling the page.
        if (start.touch) {
          reset();
          return;
        }
        lift();
      }
      event.preventDefault();
      node.style.transform = `translate(${dx}px, ${dy}px)`;
      drop = target(event.clientX, event.clientY);
      show(drop);
    });
    // Held, a finger drags the event, not the page under it.
    node.addEventListener('touchmove', (event) => {
      if (dragging) event.preventDefault();
    }, { passive: false });
    node.addEventListener('contextmenu', (event) => {
      if (start) event.preventDefault();
    });
    node.addEventListener('pointerup', () => {
      const spot = dragging ? drop : null;
      if (dragging) swallow = true;
      const id = node.dataset.calDrag;
      const from = node.dataset.calFrom;
      reset();
      // After the click that follows, which is not a tap to open it.
      if (spot) setTimeout(() => calPutDown(id, from, spot), 0);
      setTimeout(() => { swallow = false; }, 0);
    });
    node.addEventListener('pointercancel', reset);
    // Let go elsewhere without a pointerup here: never stay half picked up.
    node.addEventListener('lostpointercapture', () => {
      if (dragging) reset();
    });
    node.addEventListener('click', (event) => {
      if (!swallow) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  });
}

/** Write where an event was put down, unless it is where it already was. */
function calPutDown(id, from, spot) {
  const poll = state.polls.find((one) => one.id === id);
  if (!poll || !isOrganiser(poll)) return;
  // Into a column, the event begins there; into the top strip, the day it
  // was picked up on lands on the day it was put down on.
  const { date, at, until } = calMoved(poll, spot.at ? poll.date : from, spot.day, spot.at);
  const next = setPollDate(poll, date, at, until);
  if (next === poll) return;
  flash(t('cal.moved', { name: calName(next), when: whenText(next, { long: true }) }));
  replacePoll(next);
}

/* ------------------------------------------------------------------ bind --- */

export function bindCalendar() {
  bindCalDrag();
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
      const anchor = mode === 'week' ? calWeekStart(calAnchor(), calFirstDay()) : calAnchor();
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
  // A day's head, in three days or a week: open that day on its own.
  view.querySelectorAll('[data-cal-open]').forEach((button) => {
    button.addEventListener('click', () => {
      state.prefs = { ...state.prefs, agendaMode: 'day' };
      savePrefs(state.prefs);
      state.agendaDay = button.dataset.calOpen;
      render();
    });
  });
}
