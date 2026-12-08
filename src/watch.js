/**
 * Hearing the others: the live channel (live.js) and, where it is quiet, the
 * slower look every few seconds at the list or game on screen — never while
 * someone is typing.
 *
 * Split out of app.js, which it calls back into: only from inside functions,
 * so the two may import each other.
 */

import { remoteConfig } from './config.js';
import { pullList } from './view-lists.js';
import { ask } from './view-share.js';
import { groups } from './view-groups.js';
import { catchUpWith, refreshGate, refreshGroup } from './view-knock.js';
import { createLive, docTopic, groupTopic, liveUrl } from './live.js';
import { tell, tellKnock } from './view-notify.js';
import { showsGate } from './view-join.js';
import { route } from './routes.js';
import { state, render, pullGame, pullAny } from './app.js';

/* ------------------------------------------------------------------- live --- */

/**
 * The channels worth hearing now: every group this device is in, and the
 * document on screen — a visitor's poll included, which belongs to no group of
 * theirs.
 */
function liveTopics(current) {
  const topics = [...groups().filter((group) => group.channel).map((group) => groupTopic(group.channel)),
    ...linkOnlyPolls().map((poll) => docTopic(poll.id))];
  if (['game', 'list', 'spend', 'board', 'poll'].includes(current.name) && current.id) topics.push(docTopic(current.id));
  return [...new Set(topics)];
}

/**
 * The link-only polls held here: listed for no group, so no group's channel
 * speaks of them — each is heard on its own, as the catch-up asks for each.
 */
function linkOnlyPolls() {
  return state.polls.filter((poll) => poll.shared && poll.linkOnly && !poll.archivedAt);
}

/** Groups asked for their channel this session, so a database without one is asked once. */
const askedChannel = new Set();

export function listenLive(current) {
  if (!state.live) return;
  state.live.watch(liveTopics(current));
  for (const group of groups().filter((held) => !held.channel && !askedChannel.has(held.id))) {
    askedChannel.add(group.id);
    void refreshGroup(group).then((learnt) => learnt && state.live.watch(liveTopics(route())));
  }
}

/**
 * True when the app need not ask the database itself this time: the channel is
 * heard, and was asked less than a minute ago. The watchers keep their clock;
 * they only skip their turn.
 */
export function liveQuiet(topic) {
  return Boolean(state.live?.quiet(topic));
}

/** Whether everything the catch-up asks for would be heard as it happens. */
export function liveCoversGroups() {
  return Boolean(state.live)
    && groups().every((group) => group.channel && state.live.covers(groupTopic(group.channel)))
    && linkOnlyPolls().every((poll) => state.live.covers(docTopic(poll.id)));
}

/** Announcements arriving in a burst — a list ticked line after line — cost one fetch at a time. */
const hearing = new Map();

async function heard(topic) {
  if (hearing.has(topic)) {
    hearing.set(topic, true);
    return;
  }
  hearing.set(topic, false);
  try {
    let changed = false;
    const group = groups().find((held) => held.channel && groupTopic(held.channel) === topic);
    if (group) {
      changed = (await catchUpWith(group)) > 0;
      if (showsGate()) changed = (await refreshGate()) || changed;
    } else if (topic.startsWith('doc-')) {
      changed = await pullAny(topic.slice('doc-'.length));
    }
    if (changed && !isBusy()) render();
  } catch {
    // Out of reach for now: the watchers ask again on their own.
  } finally {
    const again = hearing.get(topic);
    hearing.delete(topic);
    if (again) void heard(topic);
  }
}

/**
 * Every write with a group key may be news for the group, and every knock is
 * news for its door-keepers: the notifier is told after the database has
 * taken it (view-notify.js). Wrapped here once, rather than at each of the
 * many places that write.
 */
export function tellTheNotifier() {
  const { put, ask } = state.remote;
  state.remote.put = async (document_, key = null, owner = null) => {
    const answer = await put(document_, key, owner);
    if (key) void tell(document_, key);
    return answer;
  };
  state.remote.ask = async (...args) => {
    const answer = await ask(...args);
    if (answer?.status === 'waiting') tellKnock(answer.ticket);
    return answer;
  };
}

export function startLive() {
  state.live = createLive({ url: liveUrl(remoteConfig()), key: remoteConfig()?.key, onChange: (topic) => void heard(topic) });
  if (!state.live) return;
  // A phone closes the socket of an app left in the background: open it again
  // on coming back, rather than after the next wait.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') state.live.wake();
  });
}

/** While a shared list is on screen, watch for what the others are ticking. */
export function watchList(id) {
  stopWatching();
  if (!state.remote) return;
  state.poll = setInterval(async () => {
    if (isBusy() || isHidden() || liveQuiet(docTopic(id))) return;
    if (await pullList(id)) render();
  }, 5000);
}

/** While a game is on screen, watch for rounds someone else has entered. */
export function watchGame(id) {
  stopWatching();
  if (!state.remote) return;
  state.poll = setInterval(async () => {
    if (isBusy() || isHidden()) return; // never redraw under someone's fingers
    if (liveQuiet(docTopic(id))) return;
    if (await pullGame(id)) render();
  }, 5000);
}

export function stopWatching() {
  if (state.poll) clearInterval(state.poll);
  state.poll = null;
  // The same timer serves lists and games: forget whose it was.
  state.pollWatched = null;
}

/** A list's identity for comparison: which games, and how recently each changed. */
export function signature(games) {
  return games
    .map((game) => `${game.id}:${game.updatedAt}`)
    .sort()
    .join('|');
}

/**
 * The app is in the background: nobody is looking, so the watchers ask the
 * base nothing until it comes back (a document is caught up at once then).
 */
export function isHidden() {
  return document.visibilityState === 'hidden';
}

/** Someone is typing, or a dialog is open: a bad moment to redraw the view. */
export function isBusy() {
  if (document.querySelector('dialog[open]')) return true;
  const active = document.activeElement;
  return Boolean(
    active && active.closest?.('#view') && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName),
  );
}
