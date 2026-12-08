/**
 * The pieces of markup every screen is built from: the message at the top,
 * the buttons « + Nouveau » and « Retour », faces, hints, cards, the group
 * chips, and the dialog asking for a line of text.
 *
 * Split out of app.js, which it calls back into: only from inside functions,
 * so the two may import each other.
 */

import { gameStatus } from './scoring.js';
import { eventName } from './ics.js';
import { attachTargets, childrenOf, groupCounts, isEventDoc, isLive, kindOf, parentId } from './dashboard.js';
import { t } from './i18n.js';
import { eventTagHtml, pollCardHtml, pollTitle } from './view-polls.js';
import { listCardHtml } from './view-lists.js';
import { eventCardHtml, spendCardHtml } from './view-spends.js';
import { boardCardHtml } from './view-ideas.js';
import { makeDialog } from './view-share.js';
import { groupFilter, groupsByName, OUTSIDE_GROUPS, outsideGroups, shownDocs } from './view-groups.js';
import { escapeHtml, gameTitle, documentTitle, everything, chainOf, formatDate } from './format.js';
import { state } from './app.js';

/**
 * How long a message stays on screen once it has been read.
 *
 * Long enough to survive what follows it: something is answered, the app asks
 * the database what the answer changed, and redraws when it knows. A message
 * consumed by the first of those two redraws would flash and vanish. Going
 * somewhere else, on the other hand, ends it — a line about a group accepted is
 * nothing to a screen of games.
 */
const FLASH_KEPT = 4000;

/* ------------------------------------------------------------------ views --- */

/**
 * Say something to a screen reader without moving it: the page itself is not
 * read out at each redraw (others' changes arrive every few seconds), so a
 * message goes through this one place, which stays on the page.
 */
export function announce(message) {
  const out = document.getElementById('announce');
  if (!out) return;
  out.textContent = '';
  // Emptied, then filled a beat later: the same message twice is read twice.
  setTimeout(() => { out.textContent = message; }, 60);
}

export function flashHtml() {
  if (!state.flash) return '';
  const { message, kind, shownAt } = state.flash;
  // Shown for the first time: the clock starts here rather than when the message
  // was raised, so one that had to wait — for a screen where someone was typing,
  // say — is still read rather than silently dropped.
  if (!shownAt) {
    state.flash = { ...state.flash, shownAt: Date.now() };
    state.flashFresh = kind === 'error';
    announce(message);
  } else if (Date.now() - shownAt > FLASH_KEPT) {
    state.flash = null;
    return '';
  }
  return `<p class="banner ${kind === 'error' ? 'banner--warn' : ''}">${escapeHtml(message)}</p>`;
}

/**
 * « + New … » at the head of a tab. The "+" in the bar below makes anything
 * from anywhere, so on a tab that already holds something this one steps
 * back — small and soft — and it is lit, full width, only on an empty tab,
 * where it is the one thing to do.
 */
export function newButtonHtml(target, label, quiet) {
  return `<button type="button" class="button ${quiet ? 'button--small button--new' : 'button--primary button--block'}" data-goto="${escapeHtml(target)}">
      + ${escapeHtml(label)}
    </button>`;
}

/** The colours a person's initial may take: the eight one may choose, in their night shades. */
const FACE_COLOURS = ['red', 'orange', 'amber', 'green', 'cyan', 'blue', 'violet', 'pink'];

/**
 * A person's colour, from their name: Alice is the same colour on every card
 * and every device, without anything to store or to agree on.
 */
export function faceColour(name) {
  let hash = 0;
  for (const char of name.trim().toLowerCase()) hash = (hash * 31 + char.codePointAt(0)) % 1000003;
  return FACE_COLOURS[hash % FACE_COLOURS.length];
}

/**
 * The people on a card: their initials in colour, a few overlapping, then
 * their names — a card reads as who it is with before it is read at all.
 * The initials are drawn by the style (data-initial), so the card's words
 * stay the names and nothing else.
 */
export function peopleHtml(names) {
  const named = names.map((name) => String(name || '').trim()).filter(Boolean);
  if (!named.length) return '';
  const shown = named.slice(0, 4);
  const faces = shown
    .map((name) => `<i class="face" style="--face: var(--night-${faceColour(name)})" data-initial="${escapeHtml(Array.from(name)[0].toUpperCase())}"></i>`)
    .join('');
  const more = named.length > shown.length ? `<i class="face face--more" data-initial="+${named.length - shown.length}"></i>` : '';
  return `
    <span class="game-card__meta people">
      <span class="faces" aria-hidden="true">${faces}${more}</span>
      <span>${escapeHtml(named.join(' · '))}</span>
    </span>`;
}

/**
 * Light drawings for the words of help, one per kind of thing, in the same
 * hand as the tab bar's icons: lines of the colour, nothing filled but the
 * pips of a die.
 */
const HINT_ART = {
  lists: '<rect x="14" y="10" width="36" height="46" rx="6"/><path d="M21 23l3 3 6-6M21 35l3 3 6-6M34 24h9M34 36h9M21 47h22"/>',
  polls: '<rect x="10" y="14" width="44" height="40" rx="6"/><path d="M10 25h44M22 9v9M42 9v9M24 39l6 6 11-12"/>',
  games: '<g transform="rotate(-8 32 32)"><rect x="14" y="14" width="36" height="36" rx="8"/>'
    + '<g class="hint__fill"><circle cx="24" cy="24" r="2.6"/><circle cx="40" cy="24" r="2.6"/><circle cx="32" cy="32" r="2.6"/>'
    + '<circle cx="24" cy="40" r="2.6"/><circle cx="40" cy="40" r="2.6"/></g></g>',
  spends: '<path d="M18 8h28v48l-4.7-3.5-4.6 3.5-4.7-3.5-4.7 3.5-4.6-3.5L18 56z"/><path d="M25 20h14M25 29h14M25 38h8"/>',
  ideas: '<path d="M24 40c-4-3.2-7-7.6-7-13a15 15 0 0 1 30 0c0 5.4-3 9.8-7 13v5H24z"/>'
    + '<path d="M25 51h14M28 56h8M32 4v3M9 27H6M58 27h-3M15 11l2 2M49 11l-2 2"/>',
  agenda: '<rect x="10" y="14" width="44" height="40" rx="6"/><path d="M10 25h44M22 9v9M42 9v9"/>'
    + '<path d="M32 31l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
  // An activity: a target, what the day aims at.
  activity: '<circle cx="32" cy="32" r="22"/><circle cx="32" cy="32" r="12"/><circle cx="32" cy="32" r="3" class="hint__fill"/>',
};

/**
 * The kind of a thing at a glance, before its name on a Home card: the help's
 * drawing, small, in a colour of its own per kind (styles.css, `.kind-mark`),
 * so that a list, a poll, an account and a game no longer look alike. The kind
 * is read from where the card goes; anything else gets no mark.
 */
const KIND_OF_ROUTE = { list: 'lists', poll: 'polls', spend: 'spends', game: 'games', board: 'ideas', idea: 'ideas' };

export function kindMarkHtml(goto) {
  const kind = KIND_OF_ROUTE[(/^#\/([a-z]+)\//.exec(goto || '') || [])[1]];
  return kind ? kindIconHtml(kind) : '';
}

/** The mark of a kind named outright: `lists`, `polls`, `agenda`, `activity`… */
export function kindIconHtml(kind) {
  return `<svg class="kind-mark kind-mark--${kind}" viewBox="0 0 64 64" aria-hidden="true">${HINT_ART[kind]}</svg>`;
}

/**
 * A word of help where a page would otherwise be a dark field: an empty tab,
 * a tab with only one or two things on it, an account with a first expense.
 * What the page is for, or what to do next, beside a light drawing; the call
 * sites drop it once the page has enough on it to say so by itself.
 */
export function hintHtml(art, text) {
  return `
    <div class="hint">
      <svg class="hint__art" viewBox="0 0 64 64" aria-hidden="true">${HINT_ART[art] || HINT_ART.lists}</svg>
      <p class="hint__text">${escapeHtml(text)}</p>
    </div>`;
}

/**
 * The way back, before a page's title: an arrow where phones put it, as big
 * as a finger, named « Retour » for whoever cannot see it. It goes back to the
 * screen one came from (data-back, see backTarget()), or to `target` when
 * there is none — a link just opened.
 */
export function backButtonHtml(target) {
  const label = escapeHtml(t('action.back'));
  return `<button type="button" class="back-button" data-goto="${escapeHtml(target)}" data-back aria-label="${label}" title="${label}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg>
  </button>`;
}

/**
 * The group pastilles, shown above the lists, the polls and the games.
 *
 * From two groups on: with one, there is nothing to choose between, and a row
 * of buttons that can only say "everything" is noise. The line under them is
 * the same count the overview shows, for whatever is on screen.
 */
export function groupChipsHtml() {
  const held = groupsByName();
  const everything = [...state.lists, ...state.polls, ...state.games, ...state.spends, ...state.boards];
  const outside = everything.some(outsideGroups);
  // With one group and nothing outside it, there is nothing to choose between.
  if (!held.length || (held.length < 2 && !outside)) return '';
  const active = groupFilter();
  const counted = active === OUTSIDE_GROUPS
    ? groupCounts({
        lists: shownDocs(state.lists), polls: shownDocs(state.polls),
        games: shownDocs(state.games), spends: shownDocs(state.spends), boards: shownDocs(state.boards),
      })
    : groupCounts(state, active);
  const chip = (id, label) => `
    <button type="button" class="chip ${active === id ? 'chip--on' : ''}"
            data-group-filter="${escapeHtml(id)}" aria-pressed="${active === id ? 'true' : 'false'}">
      ${escapeHtml(label)}
    </button>`;
  return `
    <div class="row" role="group" aria-label="${escapeHtml(t('filter.by'))}">
      ${chip('', t('filter.all'))}
      ${held.map((group) => chip(group.id, group.name)).join('')}
      ${outside || active === OUTSIDE_GROUPS ? chip(OUTSIDE_GROUPS, t('filter.others')) : ''}
    </div>
    <p class="muted small">${escapeHtml(countsText(counted))}</p>`;
}

/**
 * What is going on, kind by kind, in the order of the tabs — leaving out the
 * kinds with nothing: « 1 liste · 2 parties », not five numbers, three of
 * them nought.
 */
export function countsText(counts) {
  const said = ['lists', 'polls', 'games', 'spends', 'boards']
    .filter((kind) => counts[kind])
    .map((kind) => t(`count.${kind}`, { count: counts[kind] }));
  return said.length ? said.join(' · ') : t('count.none');
}

export function gameCardHtml(game) {
  const status = gameStatus(game);
  const names = status.finished
    ? status.winners.map((row) => row.name)
    : status.leaders.map((row) => row.name);
  let line = '';
  if (game.rounds.length && names.length) {
    const key = status.finished
      ? names.length > 1 ? 'home.winners' : 'home.winner'
      : 'home.leader';
    line = t(key, { name: names.join(', ') });
  }
  return `
    <button type="button" class="game-card" data-goto="#/game/${escapeHtml(game.id)}">
      <span class="game-card__title">
        ${escapeHtml(gameTitle(game))}
        <span class="pill ${status.finished ? 'pill--done' : ''}">
          ${status.finished ? escapeHtml(t('game.finished')) : escapeHtml(t('home.rounds', { count: game.rounds.length }))}
        </span>
      </span>
      ${peopleHtml(game.players.map((p) => p.name))}
      <span class="game-card__meta">${escapeHtml(formatDate(game.updatedAt))}${line ? ` — ${escapeHtml(line)}` : ''}</span>
      ${eventTagHtml(game)}
    </button>`;
}

/** « · Pour Raclette › Courses » after a line about something attached. */
export function forEventText(document_) {
  const chain = document_ ? chainOf(document_) : [];
  return chain.length ? ` · ${t('event.tagUndated', { name: chain.map(chainLabelShort).join(' › ') })}` : '';
}

/** A document's card, whatever its kind. */
export function documentCardHtml(document_) {
  const kind = kindOf(document_);
  if (kind === 'list') return listCardHtml(document_);
  if (kind === 'poll') return isEventDoc(document_) ? eventCardHtml(document_) : pollCardHtml(document_);
  if (kind === 'spend') return spendCardHtml(document_);
  if (kind === 'board') return boardCardHtml(document_);
  return gameCardHtml(document_);
}

/**
 * On a document's page, what is attached to it — a poll under a list, a board
 * under that poll — and the way to bring more. An event has its own section,
 * which holds its whole chain.
 */
export function attachedHtml(document_) {
  const children = childrenOf(document_, everything()).filter(isLive);
  if (!children.length) return '';
  return `
    <section class="section">
      <div class="section__head"><h2>${escapeHtml(t('chain.here'))}</h2></div>
      <div class="game-list">${children.map(documentCardHtml).join('')}</div>
    </section>`;
}

/** The buttons of « Plus d'actions » for the chain and the links: attach, detach, link. */
export function chainButtonsHtml(document_) {
  // An event goes under another event only, as one of its activities; one
  // with activities of its own stays on top.
  const all = everything();
  const attach = isEventDoc(document_) && !attachTargets(document_, all).length && !parentId(document_)
    ? ''
    : `<button type="button" class="button button--small button--ghost" data-attach-doc="${escapeHtml(document_.id)}">${escapeHtml(t(isEventDoc(document_) ? 'activity.attach' : 'chain.attach'))}</button>`;
  return `${attach}<button type="button" class="button button--small button--ghost" data-relate-doc="${escapeHtml(document_.id)}">${escapeHtml(t('relate.button'))}</button>`;
}

/** A link in the chain, in a line of text: its title alone. */
export function chainLabelShort(document_) {
  return isEventDoc(document_) ? eventName(document_) || pollTitle(document_) : documentTitle(document_);
}

/**
 * Which kind of thing Home shows: everything at once, or one kind in full.
 *
 * The kinds used to be tabs of their own; they are one row of the home page
 * now, so the tab bar can answer other questions — when, with whom — and each
 * kind keeps its own address, so a link once sent still opens it.
 */
export function kindsHtml(active) {
  const kind = (id, goto, label) => `
    <button type="button" class="segmented__option" data-goto="${goto}"
            aria-current="${active === id ? 'true' : 'false'}">${escapeHtml(label)}</button>`;
  return `
    <nav class="segmented segmented--kinds" aria-label="${escapeHtml(t('home.kinds'))}">
      ${kind('overview', '#/', t('tab.all'))}
      ${kind('lists', '#/lists', t('tab.lists'))}
      ${kind('polls', '#/polls', t('tab.polls'))}
      ${kind('games', '#/games', t('tab.games'))}
      ${kind('spends', '#/spends', t('tab.spends'))}
      ${kind('ideas', '#/ideas', t('tab.ideas'))}
    </nav>`;
}

/**
 * Ask for one line of text, the same way the app asks anything else: a dialog
 * that removes itself, Escape answering null.
 */
export function askForText({ title, hint, value = '', confirmLabel, maxLength = 40 }) {
  return new Promise((resolve) => {
    const dialog = makeDialog('dialog dialog--ask');
    dialog.innerHTML = `
      <div class="stack">
        <h2>${escapeHtml(title)}</h2>
        <p class="muted small">${escapeHtml(hint)}</p>
        <input type="text" id="asked-text" value="${escapeHtml(value)}" maxlength="${Number(maxLength) || 40}" />
        <div class="row">
          <button type="button" class="button button--primary" id="asked-ok">${escapeHtml(confirmLabel)}</button>
          <button type="button" class="button" id="asked-cancel">${escapeHtml(t('action.cancel'))}</button>
        </div>
      </div>`;

    let answered = false;
    const done = (answer) => {
      if (answered) return;
      answered = true;
      resolve(answer);
      dialog.close();
    };
    dialog.addEventListener('close', () => done(null));
    dialog.querySelector('#asked-cancel').addEventListener('click', () => done(null));
    dialog.querySelector('#asked-ok').addEventListener('click', () => done(dialog.querySelector('#asked-text').value));
    dialog.querySelector('#asked-text').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') done(dialog.querySelector('#asked-text').value);
    });
    dialog.showModal();
    dialog.querySelector('#asked-text').select();
  });
}

/** A disc with a person's initial, on their colour (styles.css, .face). */
export function faceHtml(name, extra = '') {
  const clean = String(name || '').trim();
  if (!clean) return '';
  return `<i class="face ${extra}" style="--face: var(--night-${faceColour(clean)})" data-initial="${escapeHtml(Array.from(clean)[0].toUpperCase())}" aria-hidden="true"></i>`;
}

/**
 * While something is fetched from the database: the shape of a page to come,
 * and a sentence that says what is coming — read out by a screen reader.
 */
export function loadingHtml(text) {
  return `
    <div class="loading" role="status">
      <span class="loading__bar loading__bar--title" aria-hidden="true"></span>
      <span class="loading__bar" aria-hidden="true"></span>
      <span class="loading__bar loading__bar--short" aria-hidden="true"></span>
      <p class="muted small">${escapeHtml(text)}</p>
    </div>`;
}
