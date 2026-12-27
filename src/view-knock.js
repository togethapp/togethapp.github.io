/**
 * Knocking at a group and keeping up with it: the requests waiting on this
 * device, the door of a group (who knocks, who is let in), and the regular
 * catching up with what the groups hold.
 *
 * Split out of view-groups.js. Calls back into app.js only from inside
 * functions, so the two may import each other.
 */

import { flash, pullAny, render, state } from './app.js';
import { isBusy, liveCoversGroups } from './watch.js';
import { showsGate } from './view-join.js';
import { getPoll, getSpend, pullPoll } from './view-polls.js';
import { getBoard } from './view-ideas.js';
import { resendUnsent } from './send.js';
import { getGame, getList } from './view-lists.js';
import { savePrefs } from './storage.js';
import { t } from './i18n.js';
import { account, offerAccount } from './view-account.js';
import { groups, rememberGroup, fixedPeople, knownAs } from './view-groups.js';

/* ------------------------------------------------- knocking, and admitting --- */

/**
 * A device does not let itself into a group: it knocks, and waits.
 *
 * What it keeps while it waits is a ticket — a secret the database handed it
 * once. Accepted, that very ticket becomes its key; refused, it never opened
 * anything. So the wait costs nothing and shows nothing, and an invitation that
 * goes astray is a knock at the door rather than a stranger in the house.
 */
export function pendings() {
  const value = state.prefs.pendings;
  return Array.isArray(value)
    ? value.filter((knock) => knock && typeof knock.ticket === 'string' && knock.ticket)
    : [];
}

/**
 * Knocks are kept generously — a ticket is handed over once and stored nowhere
 * else — but not without end: a device that knocks at door after door without
 * ever being let in would grow a list nobody reads, and claim every one of them
 * at each start.
 */
const KNOCKS_KEPT = 20;

export function rememberPending(knock) {
  const others = pendings().filter((held) => held.ticket !== knock.ticket);
  state.prefs = { ...state.prefs, pendings: [...others, knock].slice(-KNOCKS_KEPT) };
  savePrefs(state.prefs);
}

export function forgetPending(ticket) {
  state.prefs = { ...state.prefs, pendings: pendings().filter((knock) => knock.ticket !== ticket) };
  savePrefs(state.prefs);
}

/** The knock this device is still waiting on for that group, if any. */
export function pendingFor(name) {
  const wanted = String(name || '').trim().toLowerCase();
  if (!wanted) return null;
  return pendings().find((knock) => String(knock.groupName || '').trim().toLowerCase() === wanted) || null;
}

/**
 * Ask the database where a knock stands. Accepted, the group is remembered with
 * the ticket as its key and everything it shares comes in; refused, the knock
 * is forgotten. Returns the answer's status, or null when nothing was learnt.
 */
export async function checkPending(knock) {
  if (!state.remote) return null;
  let answer = null;
  try {
    answer = await state.remote.claim(knock.ticket);
  } catch {
    return null;
  }

  if (answer.status === 'ok') {
    // A device that is somehow already in this group keeps the key it has: the
    // ticket it was just handed is an ordinary key, and the one it holds may be
    // the only one in the group that lets anyone in.
    const alreadyIn = groups().find((item) => item.id === answer.id);
    const group = alreadyIn || { id: answer.id, name: answer.name || knock.groupName, key: knock.ticket, admits: false, me: knock.me || '' };
    rememberGroup(group);
    forgetPending(knock.ticket);
    // The names the group fixes, among which this device has just said who it is.
    await refreshGroup(group);
    let taken = 0;
    try {
      taken = await catchUpWith(group);
    } catch {
      // In the group either way; what it shares can be fetched later.
    }
    // Just let in: the one moment they will listen to "keep this group". An
    // account is offered on the groups tab, where they land, the return link
    // beside it; signed in already, the account keeps it. Said on the page
    // rather than in a dialog — a question that blocks the screen on the way
    // in is a question in the wrong place.
    const offered = !alreadyIn && offerAccount(group);
    flash(offered || account()
      ? t(taken ? 'groups.joinedWith' : 'groups.joined', { name: group.name, count: taken })
      : t(taken ? 'groups.joinedWithKeepLink' : 'groups.joinedKeepLink', { name: group.name, count: taken }));
    return 'ok';
  }

  if (answer.status === 'refused') {
    forgetPending(knock.ticket);
    flash(t('gate.refusedMe', { name: knock.groupName }), 'error');
    return 'refused';
  }

  // 'unknown' means the knock is gone — expired, or the group was deleted.
  if (answer.status === 'unknown') {
    forgetPending(knock.ticket);
    flash(t('gate.lostMe', { name: knock.groupName }), 'error');
    return 'unknown';
  }

  return 'waiting';
}

/** Look in on every knock at once — on opening the app, or on demand. */
export async function checkAllPendings() {
  let learnt = false;
  for (const knock of pendings()) {
    const status = await checkPending(knock);
    if (status && status !== 'waiting') learnt = true;
  }
  return learnt;
}

/**
 * What the group's gatekeeper sees: who is knocking, and which devices are in.
 * Both are asked of the database and kept until something changes them, so a
 * redraw does not knock again.
 */
export function gate() {
  if (!state.gate) state.gate = { requests: {}, devices: {}, asked: {}, at: {} };
  return state.gate;
}

export function forgetGate(groupId) {
  const held = gate();
  delete held.requests[groupId];
  delete held.devices[groupId];
  delete held.asked[groupId];
  delete held.at[groupId];
}

/**
 * Ask again for what the gatekeeper is looking at, quietly, while the overview
 * is open — someone knocking on the other side of the room must not stay
 * invisible until the app is closed and opened again.
 */
export async function refreshGate() {
  let changed = false;
  for (const group of groups()) {
    if (group.admits === false) continue;
    const before = JSON.stringify(gate().requests[group.id] ?? null)
      + JSON.stringify(gate().devices[group.id] ?? null);
    gate().asked[group.id] = false;
    await loadGate(group);
    const after = JSON.stringify(gate().requests[group.id] ?? null)
      + JSON.stringify(gate().devices[group.id] ?? null);
    if (before !== after) changed = true;
  }
  return changed;
}

/**
 * Load a group's knocks and devices, once — and never draw over a message
 * nobody has read yet: a redraw consumes it, and a second one would wipe it.
 */
export async function loadGate(group) {
  const held = gate();
  if (held.asked[group.id]) return false;
  held.asked[group.id] = true;
  if (!state.remote) return false;

  try {
    const [requests, devices] = await Promise.all([
      state.remote.requests(group.key),
      state.remote.groupKeys(group.key),
    ]);
    held.requests[group.id] = requests;
    held.devices[group.id] = devices;
    held.at[group.id] = Date.now();
    return true;
  } catch (error) {
    // Two very different refusals, and taking one for the other used to cost
    // the gatekeeper their own door: the database saying "this key does not let
    // people in" is settled, while a network that failed says nothing at all.
    if (/ne fait pas entrer/i.test(String(error?.message || ''))) {
      rememberGroup({ ...group, admits: false });
      return true;
    }
    held.asked[group.id] = false;
    return false;
  }
}

/**
 * The secret name of the group's channel on Realtime (see live.js), or '' from
 * a database that does not announce its changes yet.
 */
export function liveChannel(found) {
  return typeof found?.channel === 'string' && /^[a-z0-9]{8,64}$/.test(found.channel) ? found.channel : '';
}

/**
 * Whether this device's key lets people in. Groups remembered before the
 * question existed do not say, so the database is asked once.
 */
export async function refreshGroup(group) {
  if (!state.remote) return false;
  let found = null;
  try {
    found = await state.remote.groupOf(group.key);
  } catch {
    return false;
  }
  if (!found) return false;
  // Read again: the group may have been remembered anew while the answer came.
  const held = groups().find((one) => one.id === group.id) || group;
  rememberGroup({
    ...held, name: found.name || held.name, admits: Boolean(found.admits),
    accounts: Boolean(found.accounts), linked: Boolean(found.linked), channel: liveChannel(found),
    people: fixedPeople(found), me: held.me || knownAs(found),
  });
  return true;
}

/**
 * Fetch what every group shares, for all of them at once.
 *
 * This is what "the other phone pushed something" needs: a game played in
 * Safari and a list ticked off in the app on the home screen are two devices as
 * far as the database is concerned, and nothing but this brings one's work to
 * the other when neither has the document open.
 */
export async function catchUpAll() {
  await resendUnsent();
  let taken = 0;
  for (const group of groups()) {
    try {
      taken += await catchUpWith(group);
    } catch {
      // One group out of reach is not a reason to skip the others.
    }
  }
  // A link-only poll is listed for no group, on purpose — so no group's
  // catch-up brings its answers. The devices that hold one ask for it by
  // name instead: few of them, and the only way anyone would hear back.
  for (const poll of state.polls.filter((held) => held.shared && held.linkOnly && !held.archivedAt)) {
    try {
      if (await pullPoll(poll.id)) taken += 1;
    } catch {
      // Out of reach now; the next catch-up asks again.
    }
  }
  state.syncedAt = Date.now();
  return taken;
}

/** Not more often than this, when it happens on its own. */
const SYNC_EVERY = 20000;

/** And while the database announces every change (live.js). */
const SYNC_HEARD = 120000;

/**
 * Catch up by itself: when the app opens, and each time it comes back to the
 * front — which on a phone is what "I switched from Safari to the app" means.
 */
export async function catchUpQuietly() {
  if (!state.remote) return;
  // What this device could not send goes first — a visitor's vote included.
  await resendUnsent();
  if (!groups().length) return;
  // Every group heard as it changes: asking is only a net, in case an
  // announcement was lost.
  const every = liveCoversGroups() ? SYNC_HEARD : SYNC_EVERY;
  if (state.syncedAt && Date.now() - state.syncedAt < every) return;
  const taken = await catchUpAll();
  const changed = showsGate() ? await refreshGate() : false;
  if ((taken || changed) && !isBusy()) render();
}

/**
 * Fetch everything the group shares that this device is missing or behind on.
 * The database hands over ids and their dates, so a device that is up to date
 * asks for nothing more.
 */
export async function catchUpWith(group) {
  if (!state.remote) return 0;
  const rows = await state.remote.groupDocs(group.key);
  let taken = 0;
  for (const row of rows) {
    const held = getGame(row.id) || getList(row.id) || getPoll(row.id) || getSpend(row.id) || getBoard(row.id);
    if (held && (row.updatedAt || 0) <= (held.updatedAt || 0)) continue;
    if (await pullAny(row.id)) taken += 1;
  }
  return taken;
}
