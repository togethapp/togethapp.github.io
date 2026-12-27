/** UI layer: hash router, views, event wiring. */

import { getPreset } from './games.js';
import { isValidGame, mergeGames } from './model.js';
import { gameStatus } from './scoring.js';
import { isValidList } from './lists.js';
import { isValidPoll } from './polls.js';
import { CURRENCIES, isValidSpend } from './spends.js';
import { isValidBoard } from './ideas.js';
import { isLive } from './dashboard.js';
import { loadBoards, loadGames, loadLists, loadPolls, loadPrefs, loadSpends, saveGames, savePrefs } from './storage.js';
import { connectStore } from './cloud.js';
import { createRemote } from './remote.js';
import { remoteConfig } from './config.js';
import { detectLanguage, getLanguage, loadLanguage, setLanguage, t } from './i18n.js';
import {
  adoptPoll, adoptSpend, bindNewPoll, bindPoll, getPoll, getSpend, newPollView, pollsView, pollView, pullPoll, pullSpend, watchPoll, watchSpend, whenAbsent,
} from './view-polls.js';
import {
  adoptList, archivedHtml, bindList, bindNewList, getGame, getList, listsView, listView, newListView, pullList,
} from './view-lists.js';
import {
  agendaView, bindAgenda, bindNewEvent, bindNewSpend, bindSpend, newEventView, newSpendView, spendsView, spendView,
} from './view-spends.js';
import {
  adoptBoard, bindBoard, bindNewBoard, boardView, getBoard, ideasView, newBoardView, pullBoard, watchBoard,
} from './view-ideas.js';
import { ask, makeDialog } from './view-share.js';
import {
  bindDocSwipes, bindEventChips, bindHome, copyToGroup, groups, hiddenByGroupHtml, myName, offerMeInForms, putInGroup, setGroupFilter, shownDocs, verifyGroups,
} from './view-groups.js';
import { openSet } from './view-lots.js';
import { catchUpAll, catchUpQuietly, checkAllPendings, pendingFor, pendings, refreshGate } from './view-knock.js';
import { openAttachDialog, openGatherDialog, openRelateDialog } from './view-chain.js';
import { bindFlows } from './view-flows.js';
import { endNewsVisit } from './view-news.js';
import { bindAccount, privacyView, syncAccount } from './view-account.js';
import { bindInstall, startInstall } from './view-install.js';
import { applyLook, applyRaclette, bindLook, refreshSky } from './view-look.js';
import { resendUnsent } from './send.js';
import { bindPullToRefresh, commitPendingDelete, swipeable } from './swipe.js';
import { prefillOf, withoutPrefill } from './prefill.js';
import { bindNotify, syncPush } from './view-notify.js';
import {
  bindGroup, bindHoloPlace, bindOverview, groupsView, groupView, openCreateMenu, overviewView, settingsView,
} from './view-home.js';
import { backView, bindBack, bindJoin, joinView, showsGate, watchGate, watchPending } from './view-join.js';
import { personView, renameEverywhere, statsView } from './view-people.js';
import { bindSearch, searchView } from './view-search.js';
import { arcadeHtml, bindArcadeRanking } from './view-arcade.js';
import { laterPart } from './later.js';
import { moveInto, takeMove } from './move.js';
import { route, routeOf, pollHome, navigate, hereHash, followTrail, backTarget } from './routes.js';
import { escapeHtml, presetLabel, gameTitle, everything } from './format.js';
import {
  flashHtml, newButtonHtml, faceColour, hintHtml, backButtonHtml, groupChipsHtml, gameCardHtml, kindsHtml, loadingHtml,
} from './view-bits.js';
import {
  listenLive, tellTheNotifier, startLive, watchList, watchGame, stopWatching, signature, isBusy,
} from './watch.js';

export const view = document.getElementById('view');

// Together moved address: what this phone kept at the old one may arrive in
// the address. It is put in place here, before anything below reads the
// storage (src/move.js); the app says so once it is on screen.
const arrival = (() => {
  try {
    return takeMove({ location, history, storage: localStorage, aside: sessionStorage, referrer: document.referrer });
  } catch {
    return null;
  }
})();

export const state = {
  games: loadGames(),
  lists: loadLists(),
  polls: loadPolls(),
  spends: loadSpends(),
  boards: loadBoards(),
  prefs: loadPrefs(),
  flash: null, // { message, kind: 'info' | 'error' }
  editingRoundId: null,
  // New-game form draft, kept across re-renders of that view.
  search: '',
  newPresetId: null,
  newConfig: null,
  newName: '',
  // Set once the host's document store answers; null means this browser only.
  store: null,
  // The shared database, when this copy of the app is configured for one.
  remote: createRemote(remoteConfig()),
  // Polling while a shared game is on screen.
  poll: null,
  // Changes heard as they happen, when the database announces them: live.js.
  live: null,
  // Why turning notifications on failed, shown in their section until the next
  // try: { reason, detail } (view-notify.js).
  notifyProblem: null,
  // The set of games being fetched, so a redraw does not start a second fetch.
  openingSet: null,
  // The same, for a shared list opened from its link.
  openingList: null,
  // And for a poll.
  openingPoll: null,
  // And for a shared account of expenses.
  openingSpend: null,
  // And for a board of ideas.
  openingBoard: null,
  // Whose lines are on screen in a list: null for everyone, 'none' for the
  // ones nobody has taken.
  listFilter: null,
  // The screens walked through to get here, oldest first, without loops: what
  // "Back" returns to. See followTrail().
  trail: [],
  // The control just touched, as a selector, to be found again in the redraw
  // its touch causes: see markTouched().
  touched: null,
  // The new-list form's draft, kept across re-renders like the new-game one:
  // adding a person must not throw away the lines already typed.
  newListName: '',
  newListPeople: ['', ''],
  newListLines: '',
  // And the new board's.
  newBoardName: '',
  // And the new account's.
  newSpendName: '',
  newSpendCurrency: 'EUR',
  // The account whose « add an expense » form is unfolded. Once an account has
  // lines, the form folds behind one button, so the lines are what is in sight.
  spendFormOpen: null,
  newSpendPeople: ['', ''],
  // Which half of an account's page is showing — reset when a different
  // account is opened, kept when this one just redraws (adding a line, say).
  spendTabId: null,
  spendTab: 'expenses',
  // And the new-poll form's.
  newEventName: '',
  newEventDay: '',
  // The day the agenda's calendar looks at, and the day touched in its month.
  agendaDay: null,
  agendaPick: null,
  newEventHour: '',
  newEventUntil: '',
  newEventCategory: null,
  newEventPeople: ['', ''],
  // The day not known yet: a few slots for the group to vote on instead.
  newEventVote: false,
  newEventSlots: [{ day: '', at: '' }, { day: '', at: '' }],
  // The group whose whole list was ticked on the new event form (view-spends.js).
  newEventRosterFor: null,
  newPollQuestion: '',
  newPollChoices: '',
  // Days picked on the calendar, as YYYY-MM-DD, shown apart from the typed choices.
  newPollDays: [],
  // One hour for all the picked days, when the evening has one.
  newPollAt: '',
  newPollOnDay: '',
  newPollPeople: ['', ''],
  // Names typed so far, so switching preset does not wipe them.
  newGameNames: ['', '', ''],
  // Whether anyone has touched the entrant fields since the form was emptied.
  //
  // My own first name is offered as the first *player*, never as a team, and the
  // preset is only known once the form is drawn — so the offer is made at draw
  // time. Which means it must be made once: put back after someone deleted it, it
  // would put them in a game they had just taken themselves out of.
  newGameTouched: false,
  // Where a thing about to be created will land — decided on the form, before it
  // exists, rather than left for a later that never came.
  //
  // A dialog would do the job and was tried; it puts a modal in front of every
  // single creation, which is a heavy price for a question whose answer is
  // almost always the obvious one. Chips answer it in advance, in the open, and
  // cost a tap only when the answer is wrong.
  //
  // `chosen` is null until someone touches a chip, and only then does it beat
  // the default — so opening the form after changing the pastille follows the
  // pastille rather than a stale choice.
  newGroupChoice: { touched: false, id: null },
  // The event a new thing is made for, if any: the id of its poll. Picked on
  // the form, or already set when « Ajouter » was pressed on the event.
  newEventLink: null,
  // The deal being entered on the Tarot screen.
  deal: null,
};

export function flash(message, kind = 'info') {
  state.flash = { message, kind, shownAt: null };
}

/**
 * Arrived from the old address: say that everything came along, and how to
 * keep the new address at hand. A hand-over that did not come from the old
 * address is asked about first, and taken in only on a yes (src/move.js).
 */
async function welcomeMove(arrival) {
  if (arrival?.status === 'moved') {
    const dialog = makeDialog();
    dialog.innerHTML = `
      <div class="stack" id="move-welcome">
        <h2>${escapeHtml(t('move.title'))}</h2>
        <p>${escapeHtml(t('move.done', { groups: arrival.groups, documents: arrival.documents }))}</p>
        <p class="muted small">${escapeHtml(t('move.homeScreen'))}</p>
        <div class="row"><button type="button" class="button button--primary" data-move-ok>${escapeHtml(t('action.close'))}</button></div>
      </div>`;
    dialog.querySelector('[data-move-ok]').addEventListener('click', () => dialog.close());
    dialog.showModal();
    return;
  }
  if (arrival?.status === 'failed') {
    flash(t('move.failed'), 'error');
    render();
    return;
  }
  if (arrival?.status !== 'asking') return;
  let came = null;
  try {
    came = JSON.parse(sessionStorage.getItem('marque-points:arriving'));
    sessionStorage.removeItem('marque-points:arriving');
  } catch {
    came = null;
  }
  if (!came) return;
  const taken = await ask(t('move.ask', { groups: arrival.groups, documents: arrival.documents }), { confirmLabel: t('move.take') });
  if (!taken) return;
  try {
    moveInto(localStorage, came);
  } catch {
    flash(t('move.failed'), 'error');
    render();
    return;
  }
  location.reload();
}

function homeView() {
  const query = (state.search || '').trim().toLowerCase();
  const matches = (game) => {
    if (!query) return true;
    const preset = getPreset(game.presetId);
    const haystack = [gameTitle(game), preset ? presetLabel(preset) : '', ...game.players.map((p) => p.name)]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  };

  const mine = shownDocs(state.games);
  const sorted = [...mine].sort((a, b) => b.updatedAt - a.updatedAt).filter(matches);
  const live = sorted.filter(isLive);
  const ongoing = live.filter((game) => !gameStatus(game).finished);
  const finished = live.filter((game) => gameStatus(game).finished);

  return `
    ${flashHtml()}
    ${kindsHtml('games')}
    ${newButtonHtml('#/new', t('action.newGame'), mine.some(isLive))}
    ${groupChipsHtml()}
    ${arcadeHtml()}
    ${
      mine.length
        ? `<div class="row">
             <button type="button" class="button button--small button--ghost" data-goto="#/stats">${escapeHtml(t('action.stats'))}</button>
           </div>`
        : ''
    }

    ${
      mine.length > 4
        ? `<label class="visually-hidden" for="search">${escapeHtml(t('home.search'))}</label>
           <input type="text" id="search" placeholder="${escapeHtml(t('home.search'))}" value="${escapeHtml(state.search || '')}" />`
        : ''
    }

    <section class="section">
      <div class="section__head"><h2>${escapeHtml(t('kinds.ongoing'))}</h2></div>
      ${
        ongoing.length
          ? `<div class="game-list">${ongoing.map(swipeable(gameCardHtml)).join('')}</div>`
          : hintHtml('games', t('home.empty'))
      }
      ${hiddenByGroupHtml(state.games)}
    </section>
    ${ongoing.length && live.length <= 2 ? hintHtml('games', t('hint.games')) : ''}

    ${
      finished.length
        ? `<section class="section">
             <div class="section__head"><h2>${escapeHtml(t('home.finished'))}</h2></div>
             <div class="game-list">${finished.map(swipeable(gameCardHtml)).join('')}</div>
           </section>`
        : ''
    }

    ${archivedHtml(sorted, swipeable(gameCardHtml))}`;
}

/* ---------------------------------------------------------------- chrome --- */

function applyStaticText() {
  document.documentElement.lang = getLanguage();
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    node.textContent = t(node.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((node) => {
    const label = t(node.dataset.i18nTitle);
    node.title = label;
    node.setAttribute('aria-label', label);
  });
}

function bindChrome() {
  // The address after "#" is the app's route: the link to skip the bars puts
  // the reader on the page's heading instead of following it.
  document.querySelector('.skip-link')?.addEventListener('click', (event) => {
    event.preventDefault();
    const heading = view.querySelector('h1');
    const target = heading || view;
    target.tabIndex = -1;
    target.focus();
  });
  document.getElementById('create')?.addEventListener('click', openCreateMenu);
  document.getElementById('search-open')?.addEventListener('click', () => navigate('#/search'));
  document.getElementById('profile-open')?.addEventListener('click', () => navigate('#/settings/profile'));

  // "Bring me what the others have done", on every screen: pulling the page
  // down presses this hidden button (swipe.js), which says when it is done.
  document.getElementById('sync').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    let taken = 0;
    let failed = false;
    try {
      taken = await catchUpAll();
      if (showsGate()) await refreshGate();
    } catch {
      failed = true;
    }
    button.disabled = false;
    button.dispatchEvent(new Event('synced'));
    flash(failed ? t('sync.failed') : taken ? t('sync.done', { count: taken }) : t('sync.nothing'),
      failed ? 'error' : 'info');
    render();
  });
}

/** Speak `lang` from now on, on this device: chosen in Réglages (view-look.js). */
export async function switchLanguage(lang) {
  try {
    await loadLanguage(lang);
  } catch {
    flash(t('lang.unreachable'), 'error');
    render();
    return;
  }
  setLanguage(lang);
  state.prefs = { ...state.prefs, lang: getLanguage() };
  savePrefs(state.prefs);
  applyStaticText();
  render();
}

/* ----------------------------------------------------------------- render --- */

/**
 * Where each marked box was scrolled to, taken just before a redraw.
 *
 * A redraw replaces the whole view, and a box that scrolls sideways — the poll
 * grid with a dozen people across it — comes back at its left edge. Tapping
 * Léa's cell at the far right then threw the grid back to Gui's, every single
 * time. Boxes that should hold their place carry data-keep-scroll, keyed by
 * what they show; a redraw of the same thing puts them back where they were.
 */
function keptScrolls() {
  const kept = new Map();
  view.querySelectorAll('[data-keep-scroll]').forEach((box) => {
    kept.set(box.dataset.keepScroll, { left: box.scrollLeft, top: box.scrollTop });
  });
  return kept;
}

function restoreScrolls(kept) {
  view.querySelectorAll('[data-keep-scroll]').forEach((box) => {
    const was = kept.get(box.dataset.keepScroll);
    if (!was) return;
    box.scrollLeft = was.left;
    box.scrollTop = was.top;
  });
}

/**
 * The page reduced to one poll, for whoever opened a shared link.
 *
 * Someone who got the link in a Messenger chat came to tick their evenings,
 * not to find an app: the tabs, the overview, the button that makes a new list
 * were all doors into rooms that are none of theirs — empty rooms, since their
 * device holds nothing else, but doors all the same. Here there are none. The
 * tabs go, the name at the top stops being a link, and the poll page keeps
 * only what a guest does with it.
 *
 * It is a way of showing, not a lock: the data was already walled off by the
 * database, which lists nothing of a group without its key. Someone who edits
 * the address by hand reaches the app — their own, empty one.
 */
/** A game played here takes the whole screen: no tabs under the fingers. */
function setPlaying(on) {
  document.body.classList.toggle('playing', on);
  const tabs = document.getElementById('tabs');
  if (tabs && on) tabs.hidden = true;
}

function setSolo(on) {
  document.body.classList.toggle('solo', on);
  // Hidden outright, not only by the stylesheet: out of reach of a tap, of the
  // keyboard and of a screen reader alike, whatever the styles do.
  const tabs = document.getElementById('tabs');
  if (tabs) tabs.hidden = on;
  const search = document.getElementById('search-open');
  if (search) search.hidden = on;
  const skip = document.querySelector('.skip-link');
  if (skip) skip.hidden = on;
  const brand = document.querySelector('.app-bar__brand');
  if (!brand) return;
  if (on) {
    brand.removeAttribute('href');
    brand.setAttribute('aria-disabled', 'true');
  } else {
    brand.setAttribute('href', '#/');
    brand.removeAttribute('aria-disabled');
  }
}

/**
 * A poll that is not there: back to the list — or, for a guest, a sentence and
 * nothing else. Out of reach is not gone: the guest is asked to try again.
 */
function leavePoll(current, { unreachable = false } = {}) {
  if (!current.solo) {
    if (unreachable) flash(t('polls.unreachable'), 'error');
    navigate('#/polls');
    return;
  }
  if (!unreachable) {
    view.innerHTML = `<p class="lead">${escapeHtml(t('polls.soloGone'))}</p>`;
    return;
  }
  view.innerHTML = `
    <p class="lead">${escapeHtml(t('polls.unreachable'))}</p>
    <button type="button" class="button" id="poll-retry">${escapeHtml(t('polls.retry'))}</button>`;
  view.querySelector('#poll-retry').addEventListener('click', () => render());
}

/**
 * Put what a form's address fills in into that form's draft, once: the address
 * then loses it, so going back or reloading keeps what the person changed.
 */
function takePrefill(current) {
  const fill = prefillOf(location.hash);
  if (!fill) return;
  history.replaceState(null, '', `${location.pathname}${location.search}${withoutPrefill(location.hash)}`);
  const people = fill.people ? [...fill.people, ...(fill.people.length < 2 ? [''] : [])] : null;
  const lines = (list) => (list || []).join('\n');
  if (current.name === 'new-list') {
    if (fill.title) state.newListName = fill.title;
    if (fill.lines) state.newListLines = lines(fill.lines);
    if (people) state.newListPeople = people;
  } else if (current.name === 'new-poll') {
    if (fill.question || fill.title) state.newPollQuestion = fill.question || fill.title;
    if (fill.choices) state.newPollChoices = lines(fill.choices);
    if (people) state.newPollPeople = people;
  } else if (current.name === 'new-spend') {
    if (fill.title) state.newSpendName = fill.title;
    if (CURRENCIES.includes(fill.currency)) state.newSpendCurrency = fill.currency;
    if (people) state.newSpendPeople = people;
  } else if (current.name === 'new-event') {
    if (fill.title) state.newEventName = fill.title;
    if (fill.day) {
      state.newEventDay = fill.day;
      state.newEventVote = false;
    }
    if (fill.hour) state.newEventHour = fill.hour;
    if (fill.until) state.newEventUntil = fill.until;
    if (people) state.newEventPeople = people;
  }
}

export function render() {
  draw();
  // A group joined or left: raclette night comes or goes with it.
  applyRaclette();
  namePage();
  paintProfile();
}

/**
 * The profile at the top right: this device's initial on its colour, or a
 * silhouette until a first name is given. One place says who I am — the
 * first name, who I am in each group, the account — and this opens it.
 */
function paintProfile() {
  const button = document.getElementById('profile-open');
  if (!button) return;
  const name = myName();
  const face = button.querySelector('.profile-button__face');
  if (face) {
    face.dataset.initial = name ? Array.from(name)[0].toUpperCase() : '';
    face.style.setProperty('--face', name ? `var(--night-${faceColour(name)})` : 'var(--surface-alt)');
  }
  const here = route().part === 'profile';
  if (here) button.setAttribute('aria-current', 'page');
  else button.removeAttribute('aria-current');
}

/**
 * What a reader of the screen is told the page is: one heading at the top of
 * each screen — a tab has none on show, it gets a hidden one with the name of
 * where it is — and the window's title after it.
 */
function namePage() {
  if (!view.querySelector('h1')) {
    const kind = view.querySelector('.segmented--kinds [aria-current="true"]');
    const tab = document.querySelector('#tabs [aria-current="page"]');
    const name = kind && kind.dataset.goto !== '#/' ? kind.textContent.trim() : (tab?.textContent || '').trim();
    if (name) view.insertAdjacentHTML('afterbegin', `<h1 class="visually-hidden">${escapeHtml(name)}</h1>`);
  }
  const heading = (view.querySelector('h1')?.textContent || '').trim().replace(/\s+/g, ' ');
  const app = t('app.title');
  document.title = heading && heading !== app ? `${heading} · ${app}` : app;
}

/**
 * A new screen: a screen reader starts reading it at its heading, as it
 * would a new page, unless the screen already put the cursor in a field.
 */
function focusPage() {
  const active = document.activeElement;
  if (active && active !== document.body && view.contains(active)) return;
  if (document.querySelector('dialog[open]')) return;
  const heading = view.querySelector('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/**
 * A screen kept in a part of its own (later.js: the arcade's games, the score
 * sheets), fetched the first time it is opened: its module once here. Until
 * then null, with the page's shape drawn meanwhile, and the screen drawn again
 * once it comes — if it is still the one asked for; `fallback` is opened if it
 * cannot come (offline on a first visit).
 */
function partHere(current, name, load, fallback) {
  const part = laterPart(name, load);
  if (part.module) return part.module;
  view.innerHTML = `<div class="spread page-head">${backButtonHtml(fallback)}</div>${loadingHtml(t('later.loading'))}`;
  const stillAsked = () => route().name === current.name && route().id === current.id;
  part.coming.then(
    () => {
      if (stillAsked()) render();
    },
    () => {
      if (!stillAsked()) return;
      flash(t('later.failed'), 'error');
      navigate(fallback);
    },
  );
  return null;
}

/** A document asked for that this device does not hold: say so, then show its kind. */
function missing(tab) {
  flash(t('doc.missing'));
  navigate(tab);
}

function draw() {
  const current = route();
  takePrefill(current);
  markTab(current);
  setSolo(Boolean(current.solo));
  setPlaying(current.name === 'arcade');
  listenLive(current);
  const kept = keptScrolls();
  // Nothing to fetch without a database, or before this device is in a group.
  const sync = document.getElementById('sync');
  sync?.toggleAttribute('data-ready', Boolean(state.remote && groups().length));
  if (current.name === 'lists') {
    stopWatching();
    view.innerHTML = listsView();
    bindDocSwipes();
  } else if (current.name === 'new-list') {
    stopWatching();
    view.innerHTML = newListView();
    bindNewList();
  } else if (current.name === 'list') {
    const list = getList(current.id);
    if (!list) {
      stopWatching();
      // Perhaps a list someone shared: ask the database before giving up.
      if (state.remote) {
        view.innerHTML = loadingHtml(t('lists.loading'));
        // A redraw while it is on its way must not ask for it twice.
        if (state.openingList !== current.id) {
          const asked = current.id;
          state.openingList = asked;
          pullList(asked).then((found) => {
            if (state.openingList !== asked) return;
            state.openingList = null;
            if (found) render();
            else if (route().id === asked) missing('#/lists');
          });
        }
        return;
      }
      missing('#/lists');
      return;
    }
    watchList(list.id);
    view.innerHTML = listView(list);
    bindList(list);
  } else if (current.name === 'agenda') {
    stopWatching();
    view.innerHTML = agendaView();
    bindDocSwipes();
    bindAgenda();
  } else if (current.name === 'new-event') {
    stopWatching();
    view.innerHTML = newEventView();
    bindNewEvent();
  } else if (current.name === 'new-spend') {
    stopWatching();
    view.innerHTML = newSpendView();
    bindNewSpend();
  } else if (current.name === 'spend') {
    const spend = getSpend(current.id);
    if (!spend) {
      stopWatching();
      // Peut-être un compte que quelqu'un partage : demander avant d'abandonner.
      if (state.remote) {
        view.innerHTML = loadingHtml(t('spends.loading'));
        if (state.openingSpend !== current.id) {
          const asked = current.id;
          state.openingSpend = asked;
          pullSpend(asked).then((found) => {
            if (state.openingSpend !== asked) return;
            state.openingSpend = null;
            if (found) render();
            else if (route().id === asked) missing('#/spends');
          });
        }
        return;
      }
      missing('#/spends');
      return;
    }
    watchSpend(spend.id);
    view.innerHTML = spendView(spend);
    bindSpend(spend);
  } else if (current.name === 'ideas') {
    stopWatching();
    view.innerHTML = ideasView();
    bindDocSwipes();
  } else if (current.name === 'new-board') {
    stopWatching();
    view.innerHTML = newBoardView();
    bindNewBoard();
  } else if (current.name === 'board') {
    const board = getBoard(current.id);
    if (!board) {
      stopWatching();
      // Perhaps a board someone shares: ask before giving up.
      if (state.remote) {
        view.innerHTML = loadingHtml(t('ideas.loading'));
        if (state.openingBoard !== current.id) {
          const asked = current.id;
          state.openingBoard = asked;
          pullBoard(asked).then((found) => {
            if (state.openingBoard !== asked) return;
            state.openingBoard = null;
            if (found) render();
            else if (route().id === asked) missing('#/ideas');
          });
        }
        return;
      }
      missing('#/ideas');
      return;
    }
    watchBoard(board.id);
    view.innerHTML = boardView(board);
    bindBoard(board);
  } else if (current.name === 'polls') {
    stopWatching();
    view.innerHTML = pollsView();
    bindDocSwipes();
  } else if (current.name === 'new-poll') {
    stopWatching();
    view.innerHTML = newPollView();
    bindNewPoll();
  } else if (current.name === 'poll') {
    const poll = getPoll(current.id);
    if (!poll) {
      stopWatching();
      if (state.remote) {
        view.innerHTML = loadingHtml(t('polls.loading'));
        if (state.openingPoll !== current.id) {
          const asked = current.id;
          state.openingPoll = asked;
          pullPoll(asked).then((found) => {
            if (state.openingPoll !== asked) return;
            state.openingPoll = null;
            if (found) render();
            else if (route().id === asked) leavePoll(current, { unreachable: found === null });
          });
        }
        return;
      }
      leavePoll(current);
      return;
    }
    watchPoll(poll.id);
    view.innerHTML = pollView(poll, { solo: current.solo });
    bindPoll(poll);
  } else if (current.name === 'stats') {
    stopWatching();
    view.innerHTML = statsView();
  } else if (current.name === 'new') {
    stopWatching();
    const games = partHere(current, 'games', () => import('./view-games.js'), '#/games');
    if (games) {
      view.innerHTML = games.newGameView();
      games.bindNewGame();
    }
  } else if (current.name === 'set') {
    stopWatching();
    view.innerHTML = loadingHtml(t('shareSet.loading'));
    // A redraw while the games are on their way must not fetch them twice.
    if (state.openingSet !== current.id) {
      const asked = current.id;
      state.openingSet = asked;
      openSet(asked).then(() => {
        // Another lot may have been asked for meanwhile: that one is now the
        // one in flight, and neither its guard nor its view is ours to clear.
        if (state.openingSet !== asked) return;
        state.openingSet = null;
        // Somewhere else by now: leave them there, the games are in the list.
        if (route().name === 'set') navigate('#/');
      });
    }
    return;
  } else if (current.name === 'game') {
    const game = getGame(current.id);
    if (!game) {
      // Perhaps it is a game someone shared: ask the database before giving up.
      if (state.remote) {
        view.innerHTML = loadingHtml(t('share.loading'));
        pullGame(current.id).then((found) => {
          if (found) render();
          else if (route().id === current.id) missing('#/games');
        });
        return;
      }
      missing('#/games');
      return;
    }
    watchGame(game.id);
    if (state.editingRoundId && !game.rounds.some((round) => round.id === state.editingRoundId)) {
      state.editingRoundId = null;
    }
    const games = partHere(current, 'games', () => import('./view-games.js'), '#/games');
    if (games) {
      view.innerHTML = games.gameView(game);
      games.bindGame(game);
    }
  } else if (current.name === 'arcade') {
    stopWatching();
    const arcade = partHere(current, 'arcade', () => import('./view-arcade-play.js'), '#/games');
    if (arcade) {
      const page = arcade.arcadeView(current.id);
      if (!page) {
        navigate('#/games');
        return;
      }
      view.innerHTML = page;
      arcade.bindArcade(current.id);
    }
  } else if (current.name === 'person') {
    stopWatching();
    view.innerHTML = personView(current.who);
  } else if (current.name === 'group') {
    stopWatching();
    const group = groups().find((held) => held.id === current.id);
    if (!group) {
      flash(t('group.missing'));
      navigate('#/groups');
      return;
    }
    // Looking at a group sets nothing for the rest of the app: it used to set
    // the filter, which then quietly sent everything the "+" made afterwards,
    // from anywhere, into this group. The "+" opened here proposes it instead.
    view.innerHTML = groupView(group);
    bindGroup(group);
  } else if (current.name === 'back') {
    stopWatching();
    view.innerHTML = backView(current.token);
    bindBack(current.token);
  } else if (current.name === 'join') {
    view.innerHTML = joinView(current);
    bindJoin();
    bindInstall();
    if (pendingFor(current.group)) watchPending();
    else stopWatching();
  } else if (current.name === 'home') {
    stopWatching();
    view.innerHTML = homeView();
    bindHome();
    bindDocSwipes();
    bindArcadeRanking();
  } else if (current.name === 'spends') {
    stopWatching();
    view.innerHTML = spendsView();
    bindDocSwipes();
  } else if (current.name === 'search') {
    stopWatching();
    view.innerHTML = searchView(current.words);
    bindSearch(current.words);
  } else if (current.name === 'privacy') {
    stopWatching();
    view.innerHTML = privacyView();
    bindOverview();
  } else if (current.name === 'settings') {
    stopWatching();
    view.innerHTML = settingsView(current.part);
    bindOverview();
    bindAccount();
    bindNotify();
    bindLook(view);
  } else if (current.name === 'groups') {
    view.innerHTML = groupsView();
    bindOverview();
    bindAccount();
    if (state.remote && groups().some((group) => group.admits !== false)) watchGate();
    else stopWatching();
  } else {
    view.innerHTML = overviewView();
    bindOverview();
    bindHoloPlace();
    if (state.remote && groups().some((group) => group.admits !== false)) watchGate();
    else stopWatching();
  }

  view.querySelectorAll('[data-goto]').forEach((node) => {
    node.addEventListener('click', () => navigate('back' in node.dataset ? backTarget(node.dataset.goto) : node.dataset.goto));
  });
  view.querySelectorAll('[data-create-menu]').forEach((node) => {
    node.addEventListener('click', openCreateMenu);
  });
  bindEventChips(view);
  bindFlows(view);
  bindInstall(view);
  view.querySelectorAll('[data-attach-doc]').forEach((node) => {
    node.addEventListener('click', () => {
      const document_ = everything().find((one) => one.id === node.dataset.attachDoc);
      if (document_) openAttachDialog(document_);
    });
  });
  view.querySelectorAll('[data-relate-doc]').forEach((node) => {
    node.addEventListener('click', () => {
      const document_ = everything().find((one) => one.id === node.dataset.relateDoc);
      if (document_) openRelateDialog(document_);
    });
  });
  view.querySelectorAll('[data-gather-doc]').forEach((node) => {
    node.addEventListener('click', () => {
      const document_ = everything().find((one) => one.id === node.dataset.gatherDoc);
      if (document_) openGatherDialog(document_);
    });
  });

  // The group pastilles, and the overview's numbers — which pick a group and
  // open its tab in one tap, so the filter is set before the page changes.
  view.querySelectorAll('[data-group-filter]').forEach((node) => {
    node.addEventListener('click', () => {
      setGroupFilter(node.dataset.groupFilter);
      render();
    });
  });
  view.querySelectorAll('[data-put-in-group]').forEach((node) => {
    node.addEventListener('click', () => {
      node.disabled = true;
      void putInGroup(node.dataset.putInGroup);
    });
  });

  view.querySelectorAll('[data-copy-to-group]').forEach((node) => {
    node.addEventListener('click', () => {
      node.disabled = true;
      void copyToGroup(node.dataset.copyToGroup);
    });
  });

  view.querySelectorAll('[data-group-tile]').forEach((node) => {
    node.addEventListener('click', () => {
      setGroupFilter(node.dataset.groupTile);
      navigate(node.dataset.tileGoto);
    });
  });

  // Offered from the statistics, where two spellings show as two lines, and
  // from a person's own page, which is the other place a name is looked at.
  view.querySelectorAll('[data-rename-everywhere]').forEach((button) => {
    button.addEventListener('click', () => renameEverywhere(button.dataset.renameEverywhere));
  });

  restoreScrolls(kept);
  showFreshError();
  fadeKinds();
  showTouched();
  arrive();
}

/**
 * A mistake said at the head of a long form — two players with one name, a
 * code refused — while the thumb is on the button at its foot: brought into
 * sight, or the button seems to do nothing.
 */
function showFreshError() {
  if (!state.flashFresh) return;
  state.flashFresh = false;
  const banner = view.querySelector('.banner--warn');
  const bar = document.querySelector('.app-bar')?.getBoundingClientRect().bottom || 0;
  if (banner && banner.getBoundingClientRect().top < bar) banner.scrollIntoView({ block: 'center' });
}

/**
 * The kinds on Home fit a phone's width; with a larger text they may not, and
 * the row scrolls. A fade on the side that hides more says there is more, and
 * the kind on show is brought into view rather than left behind the edge.
 */
function fadeKinds() {
  view.querySelectorAll('.segmented--kinds').forEach((row) => {
    const mark = () => {
      const more = row.scrollWidth - row.clientWidth;
      row.classList.toggle('fade-start', more > 1 && row.scrollLeft > 1);
      row.classList.toggle('fade-end', more > 1 && row.scrollLeft < more - 1);
    };
    const on = row.querySelector('[aria-current="true"]');
    if (on && row.scrollWidth > row.clientWidth) {
      const left = on.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
      row.scrollLeft = Math.max(0, left - (row.clientWidth - on.offsetWidth) / 2);
    }
    mark();
    row.addEventListener('scroll', mark, { passive: true });
  });
}

/**
 * « Jusqu'au » cannot come before the day: the calendar starts at the day,
 * and moving the day past it empties it — rather than an end kept silently
 * nowhere (setPollDate() drops an end before the start).
 */
export function keepUntilAfter(dayField, untilField) {
  if (!dayField || !untilField) return;
  const follow = () => {
    untilField.min = dayField.value || '';
    if (dayField.value && untilField.value && untilField.value <= dayField.value) untilField.value = '';
  };
  follow();
  dayField.addEventListener('input', follow);
  dayField.addEventListener('change', follow);
  untilField.addEventListener('change', follow);
}

/** The names already written in a form, to offer only the others. */
export function writtenNames(names) {
  return new Set((names || []).map((name) => String(name || '').trim().toLowerCase()).filter(Boolean));
}

/**
 * Name the control just touched — a box ticked, a vote cast — so that the
 * redraw this touch causes can show it answering: the tick pops in, the vote
 * pulses (styles.css, `.touched`). Only that one, and only once: every box
 * replaying its tick on each redraw would be noise.
 */
export function markTouched(selector) {
  state.touched = selector;
}

function showTouched() {
  if (!state.touched) return;
  view.querySelector(state.touched)?.classList.add('touched');
  state.touched = null;
}

/**
 * A new screen comes in gently, its parts one after the other (styles.css,
 * `.view--arrive`); a screen redrawn in place — a vote, a refresh from the
 * others — does not, or every change would make the page twitch. The style
 * says nothing moves when the phone asks for less movement.
 */
let shownHash = null;
function arrive() {
  const here = hereHash();
  view.classList.toggle('view--arrive', here !== shownHash);
  shownHash = here;
}

/**
 * Pull one game from the shared database and take it if it is newer than what
 * this browser holds — which is how a link to a game opens that game for
 * someone who has never seen it.
 */
export async function pullGame(id) {
  if (!state.remote) return false;
  let stored = null;
  try {
    stored = await state.remote.get(id);
  } catch {
    return false;
  }
  if (stored === null) return whenAbsent(id);
  return isValidGame(stored) ? adoptGame(stored) : false;
}

/**
 * Take in a game the database handed over. Merge rather than replace: two
 * people scoring the same evening on two phones would otherwise lose whichever
 * round was written second.
 */
export function adoptGame(stored) {
  const local = getGame(stored.id);
  const merged = local ? mergeGames(local, stored) : stored;
  if (local && merged === local) return false;

  const adopted = { ...merged, shared: true };
  state.games = local
    ? state.games.map((game) => (game.id === stored.id ? adopted : game))
    : [...state.games, adopted];
  saveGames(state.games);
  return true;
}

/** Which part of the app we are in, so the tab bar says so. */
function markTab(current) {
  const bar = document.getElementById('tabs');
  if (!bar) return;
  const tabOf = (at) => {
    if (['agenda', 'new-event'].includes(at.name)) return 'agenda';
    if (['groups', 'group', 'person', 'join', 'back'].includes(at.name)) return 'groups';
    if (at.name === 'settings') return 'settings';
    return 'home';
  };
  // A document's page stays under the tab it was opened from: a poll opened
  // from Home does not light up Agenda. Opened from a link, it goes where it
  // is listed.
  const document_ = ['list', 'poll', 'spend', 'board', 'game', 'person'].includes(current.name);
  const from = document_ ? backTarget(null) : null;
  const poll = current.name === 'poll' ? getPoll(current.id) : null;
  const here = from
    ? tabOf(routeOf(from))
    : poll && pollHome(poll) === '#/agenda'
      ? 'agenda'
      : tabOf(current);
  bar.querySelectorAll('[data-tab]').forEach((tab) => {
    if (tab.dataset.tab === here) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
}

/**
 * Fetch by identifier without being told what it is: a lot holds games and
 * lists side by side, and a link pasted in says even less.
 */
export async function pullAny(id) {
  if (!state.remote) return false;
  let stored = null;
  try {
    stored = await state.remote.get(id);
  } catch {
    return false;
  }
  // One request, then whichever kind it turns out to be — a lot of twenty
  // would otherwise cost forty.
  if (isValidGame(stored)) return adoptGame(stored);
  if (isValidList(stored)) return adoptList(stored);
  if (isValidPoll(stored)) return adoptPoll(stored);
  if (isValidSpend(stored)) return adoptSpend(stored);
  if (isValidBoard(stored)) return adoptBoard(stored);
  if (stored === null) return whenAbsent(id);
  return false;
}

/**
 * Ask the host for a document store. It answers late or not at all, so the
 * app is already running by the time this resolves.
 */
/**
 * Games created before sharing became deliberate were all being sent up, so
 * they are already in the database: keep them that way rather than silently
 * cutting them off.
 */
function adoptOlderGames() {
  if (!state.remote) return;
  const migrated = state.games.map((game) =>
    game.shared === undefined ? { ...game, shared: true } : game,
  );
  if (migrated.some((game, index) => game !== state.games[index])) {
    state.games = migrated;
    saveGames(state.games);
  }
}

function connectToStore() {
  connectStore({
    getLocalGames: () => state.games,
    onGames: (games) => {
      if (signature(games) === signature(state.games)) return;
      state.games = games;
      saveGames(games);
      // Redrawing under someone's fingers would throw away what they are
      // typing; the next render picks the change up anyway.
      if (!isBusy()) render();
    },
    onLost: () => {
      state.store = null;
      if (!isBusy()) render();
    },
  }).then((store) => {
    if (!store) return;
    state.store = store;
    if (!isBusy()) render();
  });
}

applyLook();

/** The screen's frame and its first drawing, once the words are here (start()). */
function startScreen() {
  applyStaticText();
  bindChrome();
  bindPullToRefresh();
  followTrail();
  window.addEventListener('hashchange', onHashChange);
}

function onHashChange() {
  followTrail();
  endNewsVisit(route());
  // An event chosen for a form holds for that form only.
  if (!/^new/.test(route().name)) state.newEventLink = null;
  state.editingRoundId = null;
  state.listFilter = null;
  // A message already read belongs to the screen it was read on. One that has
  // not been seen yet follows, so that nothing is lost on the way.
  if (state.flash?.shownAt) state.flash = null;
  commitPendingDelete();
  renderMoving();
}

/**
 * The screens a tab shows: going from one to a page under it slides forward,
 * coming back slides back, and moving between two of them crossfades.
 */
const TOP_SCREENS = ['home', 'overview', 'agenda', 'groups', 'settings', 'lists', 'polls', 'spends', 'ideas', 'search', 'stats'];
/** A screen's name for the slide: a page of Réglages sits under the list. */
const screenOf = (at) => (at.name === 'settings' && at.part ? 'settings-part' : at.name);
let shownScreen = screenOf(route());

/** Draw the new screen, sliding it in where the browser can and motion is welcome. */
function renderMoving() {
  const before = shownScreen;
  const after = screenOf(route());
  shownScreen = after;
  // A browser driven by a test acts within the slide, when the browser hands
  // taps to nothing: tests see the screens as they are (tests/navigateur/
  // transitions.mjs turns the slide back on to check it).
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.webdriver;
  if (!document.startViewTransition || still || before === after || isBusy()) {
    render();
    focusPage();
    return;
  }
  const depth = (name) => (TOP_SCREENS.includes(name) ? 0 : 1);
  const step = depth(after) - depth(before);
  document.documentElement.dataset.nav = step > 0 ? 'forward' : step < 0 ? 'back' : 'across';
  const moving = document.startViewTransition(() => {
    render();
    focusPage();
  });
  moving.finished.finally(() => {
    delete document.documentElement.dataset.nav;
    replaceTabs();
  });
}

/**
 * Safari on the iPhone can leave the fixed tab bar where it was while the
 * page under it changed height during the slide — from a long Home scrolled
 * down to a short Agenda —: the bar then floats halfway up the screen until
 * the app is reopened. Taking it out of the layout and back, in one go and so
 * without a frame drawn in between, makes Safari place it again.
 */
function replaceTabs() {
  const tabs = document.getElementById('tabs');
  if (!tabs || tabs.hidden) return;
  tabs.style.display = 'none';
  void tabs.offsetHeight;
  tabs.style.display = '';
}

// Coming back to the app, perhaps days later: the season and the moon move
// on, and Réglages, which names the season, says the new one.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && refreshSky() && route().name === 'settings') render();
});

/**
 * Another tab of the same app changed what is kept on this device. Take it in:
 * two tabs each holding their own idea of the keys, and the last one to write
 * anything would wipe the other's — a ticket that only exists on this device
 * included.
 */
window.addEventListener('storage', (event) => {
  if (event.key && !event.key.startsWith('marque-points:')) return;
  state.prefs = loadPrefs();
  // The look chosen over there, here too.
  applyLook();
  state.games = loadGames();
  state.lists = loadLists();
  state.polls = loadPolls();
  state.spends = loadSpends();
  state.boards = loadBoards();
  if (!isBusy()) render();
});
/**
 * Register the cache that makes the app open without a network. It is absent
 * from a file opened off the disk and from a page served without https, and
 * the app must not care either way.
 */
function registerOfflineCache() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  // The served app carries a manifest; the single-file build has it stripped,
  // and has no sw.js beside it to register either.
  if (!document.querySelector('link[rel="manifest"]')) return;

  window.addEventListener('load', () => {
    // `updateViaCache: 'none'` is what makes a published update arrive at all:
    // without it the browser may hand the *old* sw.js back from its own HTTP
    // cache, and an app added to the home screen then stays on that version for
    // as long as the cache holds it.
    navigator.serviceWorker
      .register('sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        state.worker = registration;
        // Coming back to the app is when to ask whether a new one was published
        // — an app on a home screen is opened far more often than it is
        // reloaded, and may never be reloaded at all.
        const look = () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => {});
        };
        document.addEventListener('visibilitychange', look);
        window.addEventListener('focus', look);
      })
      .catch(() => {
        // No offline cache, then: everything else still works.
      });

    // A new worker has taken over: the page is showing the old version's code,
    // so it is reloaded once — never twice, whatever happens next.
    //
    // Only when a worker was already in charge, though. On a page's very first
    // visit the brand-new worker claims it too, and reloading there would make
    // every first visit reload itself — under the fingers of someone who may
    // already be typing.
    let controlled = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!controlled) {
        // The first worker taking charge of a page that had none: nothing to
        // reload, and the page is now controlled — so the *next* hand-over is
        // a new version, and that one is worth a reload.
        controlled = true;
        return;
      }
      if (state.reloading) return;
      state.reloading = true;
      location.reload();
    });
  });
}

/**
 * Which copy of the app this is: the version, bumped by hand when something
 * worth announcing changes, and the build stamp, which moves on its own
 * whenever any source file does.
 */
export function appVersion() {
  const version = document.querySelector('meta[name="app-version"]')?.content || '';
  const build = document.querySelector('meta[name="app-build"]')?.content || '';
  return [version, build].filter(Boolean).join(' · ');
}

/**
 * Go and see whether a newer copy has been published, and say what came of it.
 *
 * The app is network-first, so a reload with a network is usually enough — but
 * "usually" is not something to leave someone guessing about, least of all on a
 * phone where the app is resumed rather than opened.
 */
export async function lookForUpdate() {
  if (!state.worker) return 'unsupported';
  try {
    await state.worker.update();
  } catch {
    return 'failed';
  }
  if (state.worker.installing || state.worker.waiting) return 'coming';
  return 'current';
}

/**
 * Everything that draws or talks, once the language in use is here: the
 * published app fetches its words beside it (i18n.js, loadLanguage), and a
 * screen drawn before would show keys instead of words. Served from src/, or
 * in the single-file build, they are already here.
 */
function start() {
  startScreen();
  adoptOlderGames();
  offerMeInForms();
  startInstall();
  render();
  void welcomeMove(arrival);
  startTalking();
  connectToStore();
}

// What happened while the app was closed, learnt on opening it rather than left
// waiting for someone to press a button: a knock answered, a key cut off.
function startTalking() {
  if (!state.remote) return;
  tellTheNotifier();
  startLive();
  (async () => {
    const answered = pendings().length ? await checkAllPendings() : false;
    const changed = await verifyGroups();
    if ((answered || changed) && !isBusy()) render();
    // Signed in: what the account holds that this device does not — a group
    // joined on the phone, a poll organised on the computer — and the other way.
    await syncAccount({ force: true });
    // And what the others pushed meanwhile, without being asked for it.
    await catchUpQuietly();
    // Notifications on: the database has this device's subscription for
    // every group it is now in.
    await syncPush();
  })();

  // Coming back to the app — from Safari, from another app, from a locked
  // screen — is exactly the moment to find out what happened elsewhere.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void catchUpQuietly();
  });
  window.addEventListener('focus', () => void catchUpQuietly());
  // The network is back: what waited for it goes up now.
  window.addEventListener('online', () => void resendUnsent({ now: true }));

  // And while it stays open in front of someone: the answers to a poll left
  // on the list, or on the overview, arrive without anyone having to leave
  // and come back. Nothing is asked of a hidden page, nor more often than the
  // catch-up allows itself: it is looked at every few seconds, and goes only
  // when its own twenty have passed. Ticking at exactly twenty would miss by
  // a hair every other time, and make it forty.
  setInterval(() => {
    if (document.visibilityState === 'visible') void catchUpQuietly();
  }, 5000);
}

const firstLanguage = state.prefs.lang || detectLanguage();
// Its words could not be fetched (offline on a first visit): French, the
// app's own, then whatever is here — a screen of keys beats a blank one.
loadLanguage(firstLanguage)
  .catch(() => loadLanguage('fr'))
  .catch(() => 'fr')
  .then((lang) => {
    setLanguage(lang);
    // Here at last: index.html stops waiting to say the app is slow to open.
    globalThis.TOGETHER_STARTED = true;
    try {
      start();
    } catch (error) {
      showBroken(error);
    }
  });

/**
 * The app could not draw its first screen: say so, with what went wrong and a
 * way out, rather than leave an empty page that tells nobody anything.
 */
function showBroken(error) {
  const view = document.getElementById('view');
  if (!view) return;
  const what = String(error?.stack || error?.message || error).slice(0, 600);
  view.innerHTML = `
    <section class="card">
      <h1>${escapeHtml(t('broken.title'))}</h1>
      <p>${escapeHtml(t('broken.hint'))}</p>
      <p><button type="button" class="button" id="broken-reload">${escapeHtml(t('broken.reload'))}</button></p>
      <pre class="small muted" style="white-space: pre-wrap">${escapeHtml(appVersion())}\n${escapeHtml(what)}</pre>
    </section>`;
  view.querySelector('#broken-reload')?.addEventListener('click', () => location.reload());
}
registerOfflineCache();
