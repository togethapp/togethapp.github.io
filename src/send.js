/**
 * Sending what changed here to the shared database, and not letting go of it
 * until it has arrived.
 *
 * A line ticked in a shop without network used to stay on this phone until
 * the same list was changed again: the write failed, and nothing tried it a
 * second time. What is waiting to go up is now noted on the device — ids
 * only, the documents are already kept —, and tried again when the network
 * comes back, when the app does, and with each catching up.
 *
 * One write at a time for each document, too: two ticks in a row were two
 * requests racing each other, and the first one arriving last put the list
 * back as it was before the second.
 *
 * Calls back into the views only from inside functions.
 */

import { isBusy } from './watch.js';
import { flash, render, state, adoptGame } from './app.js';
import { everything } from './format.js';
import { kindOf } from './dashboard.js';
import { isValidGame } from './model.js';
import { isValidList } from './lists.js';
import { isValidSpend } from './spends.js';
import { wasDeleted } from './remote.js';
import { loadUnsent, saveUnsent } from './storage.js';
import { adoptSpend, dropDeleted, getSpend, pushPoll } from './view-polls.js';
import { adoptList, getGame, getList } from './view-lists.js';
import { pushBoard } from './view-ideas.js';
import { keyFor, organiserSecret } from './view-groups.js';
import { t } from './i18n.js';

/** Documents being sent now: id → whether they changed again meanwhile. */
const sending = new Map();

function noteUnsent(id, waiting) {
  const held = loadUnsent();
  if (held.includes(id) === waiting) return;
  saveUnsent(waiting ? [...held, id] : held.filter((one) => one !== id));
}

/**
 * Whether trying again later may work: no answer at all, a server in trouble,
 * or too many requests. A refusal — a key cut off, a document deleted — would
 * be refused again.
 */
export function worthRetrying(error) {
  const status = error?.status;
  return !status || status >= 500 || status === 408 || status === 429;
}

/**
 * Send a list, an account of spends or a game — after taking in what the
 * database already has. It keeps whatever it is sent, so a copy written
 * straight away would erase the lines someone else added since this device
 * last looked. `adopt` merges a stored copy in and says whether it brought
 * anything; `find` hands back the merged one.
 */
async function pushMerged(changed, { valid, adopt, find }) {
  let outgoing = changed;
  try {
    const stored = await state.remote.get(changed.id);
    if (valid(stored) && adopt(stored)) {
      outgoing = find(changed.id) || changed;
      if (!isBusy()) render();
    }
  } catch {
    // Unreadable just now: this copy goes up, and the next look merges.
  }
  await state.remote.put(outgoing, keyFor(outgoing), organiserSecret(outgoing.id));
}

function pushDocument(document_) {
  const kind = kindOf(document_);
  if (kind === 'poll') return pushPoll(document_);
  if (kind === 'board') return pushBoard(document_);
  if (kind === 'list') return pushMerged(document_, { valid: isValidList, adopt: adoptList, find: getList });
  if (kind === 'spend') return pushMerged(document_, { valid: isValidSpend, adopt: adoptSpend, find: getSpend });
  return pushMerged(document_, { valid: isValidGame, adopt: adoptGame, find: getGame });
}

/**
 * Send a document that has just changed. Changed again while it is on its
 * way, it goes up once more afterwards, as it then is. `quiet`: a new try of
 * something already said not to have gone.
 */
export async function send(changed, { quiet = false } = {}) {
  const { id } = changed;
  noteUnsent(id, true);
  if (sending.has(id)) {
    sending.set(id, true);
    return;
  }
  try {
    let next = changed;
    while (next) {
      sending.set(id, false);
      await pushDocument(next);
      next = sending.get(id) ? everything().find((one) => one.id === id) : null;
    }
    noteUnsent(id, false);
  } catch (error) {
    if (!worthRetrying(error)) noteUnsent(id, false);
    if (!quiet || wasDeleted(error)) pushFailed(changed)(error);
  } finally {
    sending.delete(id);
  }
}

/**
 * What to do when a write does not go through. Most often it is the network:
 * the copy here stays, and goes up later. But when the database answers that
 * the thing was deleted, keeping it would only fail again at every change —
 * so it leaves this device too, and the page says why.
 */
function pushFailed(changed) {
  return (error) => {
    if (wasDeleted(error)) dropDeleted(changed.id);
    else flash(t(worthRetrying(error) ? 'share.pushFailed' : 'share.pushRefused'), 'error');
  };
}

/** Not more often than this: with no answer, each try waits for its own end. */
const RESEND_EVERY = 20000;
let resentAt = 0;

/** Try again whatever has not gone up yet. `now`: the network has just come back. */
export async function resendUnsent({ now = false } = {}) {
  if (!state.remote || navigator.onLine === false) return;
  const waiting = loadUnsent();
  if (!waiting.length || (!now && Date.now() - resentAt < RESEND_EVERY)) return;
  resentAt = Date.now();
  for (const id of waiting) {
    // Being sent already: that try says how it went.
    if (sending.has(id)) continue;
    const held = everything().find((one) => one.id === id);
    if (held?.shared) await send(held, { quiet: true });
    else noteUnsent(id, false);
  }
}
