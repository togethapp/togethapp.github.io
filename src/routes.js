/**
 * The addresses of the app: what each `#/…` opens (route), going there
 * (navigate), and the trail of screens behind « Retour ».
 *
 * Split out of app.js, which it calls back into: only from inside functions,
 * so the two may import each other.
 */

import { isEvent, seeksDay } from './polls.js';
import { backTokenFrom, joinFrom } from './remote.js';
import { readCode } from './lock.js';
import { withoutPrefill } from './prefill.js';
import { state, render } from './app.js';

/* ----------------------------------------------------------------- router --- */

/** The pages of Réglages, in the order its list shows them: #/settings/<part>. */
export const SETTINGS_PARTS = ['profile', 'account', 'look', 'notify', 'lang', 'data'];

export function route() {
  return routeOf(location.hash);
}

/** What an address opens, without going there. */
export function routeOf(address) {
  // A form may come filled in: `#/lists/new?titre=…`. See prefill.js.
  const hash = withoutPrefill(address).replace(/^#\/?/, '');
  const [name, param] = hash.split('/');
  if (name === 'games') return { name: 'home' };
  // An invitation link carries both the six digits and the group's name, so
  // the person who receives it has nothing to read out and nothing to type.
  // A return link: a person's own token, which hands this browser a key.
  if (name === 'back' && param) return { name: 'back', token: backTokenFrom(address) };
  if (name === 'join' && param) {
    const invitation = joinFrom(address);
    if (invitation) return { name: 'join', code: invitation.code, group: invitation.name };
    // Half a link is still half a link: whichever of the two survived is kept,
    // and the page asks for the other rather than for both.
    return { name: 'join', code: readCode(param), group: groupSegment(hash) };
  }
  // Someone's own page, reached from the overview. Both spellings open it: the
  // app speaks two languages, and a link once sent is a link for ever.
  if ((name === 'person' || name === 'personne') && param) {
    return { name: 'person', who: personFrom(param) };
  }
  // One group, everything in it: #/group/<id>, from the overview.
  if (name === 'group' && param) return { name: 'group', id: decodeSegment(param) };
  if (name === 'groups') return { name: 'groups' };
  // Réglages is a short list; each line opens its own page: #/settings/look.
  if (name === 'settings' || name === 'reglages') {
    return SETTINGS_PARTS.includes(param) ? { name: 'settings', part: param } : { name: 'settings' };
  }
  if (name === 'privacy' || name === 'confidentialite') return { name: 'privacy' };
  // What the words find, the words in the address: #/search/<words>.
  if (name === 'search' || name === 'recherche') return { name: 'search', words: param ? decodeSegment(param) : '' };
  if (name === 'new') return { name: 'new' };
  if (name === 'stats') return { name: 'stats' };
  if (name === 'game' && param) return { name: 'game', id: param };
  // A game played in the app itself: #/arcade/<id>. See view-arcade.js.
  if (name === 'arcade' && param) return { name: 'arcade', id: param };
  if (name === 'set' && param) return { name: 'set', id: param };
  if (name === 'lists' && param === 'new') return { name: 'new-list' };
  if (name === 'lists') return { name: 'lists' };
  if (name === 'list' && param) return { name: 'list', id: param };
  if (name === 'spends' && param === 'new') return { name: 'new-spend' };
  if (name === 'spends') return { name: 'spends' };
  if (name === 'agenda' && param === 'new') return { name: 'new-event' };
  if (name === 'agenda') return { name: 'agenda' };
  if (name === 'spend' && param) return { name: 'spend', id: param };
  if (name === 'ideas' && param === 'new') return { name: 'new-board' };
  if (name === 'ideas') return { name: 'ideas' };
  if (name === 'idea' && param) return { name: 'board', id: param };
  if (name === 'polls' && param === 'new') return { name: 'new-poll' };
  if (name === 'polls') return { name: 'polls' };
  // A shared link opens the poll alone: `#/poll/<id>/solo`. See pollView().
  if (name === 'poll' && param) return { name: 'poll', id: param, solo: hash.split('/')[2] === 'solo' };
  return { name: 'overview' };
}

/**
 * Where a poll is listed, so its page goes back there: the agenda for a day
 * that is settled or still being looked for, the home page's polls otherwise.
 */
export function pollHome(poll) {
  return isEvent(poll) || poll.date || (!poll.closedAt && seeksDay(poll)) ? '#/agenda' : '#/polls';
}

/** A segment of the address, decoded if it can be. */
function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The name written in `#/person/<name>`, decoded if it can be. */
function personFrom(segment) {
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return String(segment).trim();
  }
}

/** The group's name as written in `#/join/<code>/<name>`, decoded if it can be. */
function groupSegment(hash) {
  const segment = hash.split('/')[2] || '';
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return segment.trim();
  }
}

export function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

/**
 * Change the address of the screen on show without going anywhere — the
 * words being searched for —, so that coming back to it finds them.
 */
export function rewriteHere(hash) {
  const before = hereHash();
  history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
  state.trail = state.trail.map((one) => (one === before ? hash : one));
}

/** The address of the screen on show, spelled one way. */
export function hereHash() {
  return location.hash && location.hash !== '#' ? location.hash : '#/';
}

/**
 * Note the screen just reached. Reaching the one before is going back: it is
 * taken off, so "Back" never bounces between two screens. Any other screen goes
 * on top, and leaves the place it had lower down.
 */
export function followTrail() {
  const here = hereHash();
  const trail = state.trail;
  if (trail[trail.length - 1] === here) return;
  if (trail[trail.length - 2] === here) state.trail = trail.slice(0, -1);
  else state.trail = [...trail.filter((hash) => hash !== here), here].slice(-50);
}

/**
 * Where "Back" goes: the screen one came from — the group's page for a list
 * opened there, the person's for a poll opened from it — and the usual place
 * when there is none (a link just opened). A form already filled in is not
 * somewhere to go back to.
 */
export function backTarget(fallback) {
  const here = hereHash();
  for (let index = state.trail.length - 1; index >= 0; index -= 1) {
    const hash = state.trail[index];
    if (hash === here || /^#\/(lists|polls|spends|agenda|ideas)\/new$|^#\/new$/.test(hash)) continue;
    return hash;
  }
  return fallback;
}
