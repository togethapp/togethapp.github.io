/**
 * A group on one page: its thread through time, and three numbers on top.
 *
 * The tabs sort by kind; the 3D shows everything at once; the chain shows one
 * thing and what hangs from it. What was missing is one group seen whole:
 * its events in order, past and coming, today marked between them, and under
 * each what is made for it — the poll, the list, the account — each saying in
 * a word where it stands. What has no day yet comes last.
 *
 * Above, three numbers: what is left to decide (open polls), to prepare
 * (lists with lines left) and to settle (accounts not squared). Touching one
 * keeps in the thread only what it counts.
 *
 * Nothing new is stored: all of it is read from the documents, the chain and
 * the links. Pure, like the models: documents in, rows out.
 */

import {
  allDocuments, inGroup, isLive, isEventDoc, isActivity, topEventOf, descendantsOf, programmeOf,
  waitingOn, isDone, isOver, kindOf, dayNow, personFile,
} from './dashboard.js';
import { progress } from './lists.js';
import { balances } from './spends.js';
import { gameStatus } from './scoring.js';
import { lastDay } from './polls.js';
import { timelineRows } from './timeline.js';

/** The three things a group may have left to do, in the order they come. */
export const FIL_STAGES = ['decide', 'prepare', 'settle'];

/** How long a past event stays on the thread: a month, then it makes room. */
export const FIL_PAST_DAYS = 30;

/**
 * What is left to do with a document, if anything: `decide` for an open poll,
 * `prepare` for a list with lines left, `settle` for an account someone still
 * owes in. Null otherwise — and for anything of an event that is over: a
 * line left unticked after the raclette is not something to prepare.
 */
export function filStage(document_, all, today = dayNow()) {
  if (!isLive(document_) || isOver(document_, all, today)) return null;
  const kind = kindOf(document_);
  if (kind === 'poll') return !isEventDoc(document_) && !document_.closedAt ? 'decide' : null;
  if (kind === 'list') return progress(document_).left > 0 ? 'prepare' : null;
  if (kind === 'spend') return balances(document_).some((row) => row.balance !== 0) ? 'settle' : null;
  return null;
}

/** The day `days` before `day`, both written `AAAA-MM-JJ`. */
function filDaysBefore(day, days) {
  const [year, month, date] = day.split('-').map(Number);
  return dayNow(new Date(year, month - 1, date - days).getTime());
}

/**
 * What waits on `me` in these documents, by id: a poll they have not
 * answered, lines they were given and have not ticked, money they owe — the
 * amount, in cents, for an account; 0 for the rest.
 */
function filMine(documents, me, today) {
  const ids = new Map();
  if (!String(me || '').trim()) return ids;
  const of = (kind) => documents.filter((one) => kindOf(one) === kind);
  const file = personFile({ lists: of('list'), polls: of('poll'), spends: of('spend') }, me, today);
  for (const row of file.votes) if (!row.closed && !row.answered) ids.set(row.poll.id, 0);
  for (const row of file.lines) if (row.left > 0) ids.set(row.list.id, 0);
  for (const row of file.accounts || []) if (row.balance < 0) ids.set(row.spend.id, -row.balance);
  return ids;
}

/**
 * A group's thread. `me` is the first name this device goes by in the group,
 * for what waits on it.
 *
 * - `counts`: `{ decide, prepare, settle }`, over everything live in the group;
 * - `rows`: the timeline's rows (timeline.js) — month, today, event — the
 *   events dated and not over for more than a month, each with its `items`
 *   and the number of its `activities`;
 * - `undated`: what belongs to no event and is still going on.
 *
 * An item is `{ document, stage, mine, owes, waits, done }` — `owes` what
 * `me` owes in an account, in cents — `waits` the things it
 * comes after and that are not done yet, `done` as isDone says (null for a
 * board, which has nothing to finish). In an event, what is left to do comes
 * first, in the order of the stages, and what is done last.
 */
export function groupFil(state, groupId, { me = '', today = dayNow(), pastDays = FIL_PAST_DAYS } = {}) {
  const all = allDocuments(state);
  const ours = all.filter((one) => isLive(one) && inGroup(one, groupId));
  const mine = filMine(ours, me, today);
  const item = (document_) => ({
    document: document_,
    stage: filStage(document_, all, today),
    mine: mine.has(document_.id),
    owes: mine.get(document_.id) || 0,
    waits: waitingOn(document_, all, today),
    done: isDone(document_, today),
  });
  const rank = (one) => (one.stage ? FIL_STAGES.indexOf(one.stage) : one.done ? 4 : 3);
  const byRank = (a, b) => rank(a) - rank(b) || (b.document.updatedAt || 0) - (a.document.updatedAt || 0);

  const items = ours.filter((one) => !isEventDoc(one)).map(item);
  const counts = Object.fromEntries(FIL_STAGES.map((stage) => [stage, items.filter((one) => one.stage === stage).length]));

  const since = filDaysBefore(today, pastDays);
  const events = ours.filter((one) => isEventDoc(one) && one.date && !isActivity(one, all) && lastDay(one) >= since);
  const byId = new Map(items.map((one) => [one.document.id, one]));
  const rows = timelineRows(events, today).map((row) => {
    if (row.type !== 'event') return row;
    const below = descendantsOf(row.poll, all).filter((one) => byId.has(one.id)).map((one) => byId.get(one.id));
    return { ...row, items: below.sort(byRank), activities: programmeOf(row.poll, all).length };
  });

  // What hangs from no event, or from one with no day yet — the ideas for
  // later, the poll still looking for its day — while it is going on.
  const going = (one) => one.stage || kindOf(one.document) === 'board'
    || (kindOf(one.document) === 'game' && !gameStatus(one.document).finished);
  const undated = items
    .filter((one) => !topEventOf(one.document, all)?.date && going(one))
    .sort(byRank);

  return { counts, rows, undated };
}

/**
 * The thread kept to one stage: only the items at that stage, only the events
 * that have one, today still marked. No stage, the thread as it is.
 */
export function filOnly(fil, stage) {
  if (!FIL_STAGES.includes(stage)) return fil;
  const keep = (list) => list.filter((one) => one.stage === stage);
  const rows = fil.rows
    .map((row) => (row.type === 'event' ? { ...row, items: keep(row.items) } : row))
    .filter((row) => row.type !== 'event' || row.items.length);
  // A month or a year left with nothing under it says nothing: dropped.
  const shown = rows.filter((row, index) => {
    if (row.type !== 'month' && row.type !== 'year') return true;
    for (const next of rows.slice(index + 1)) {
      if (next.type === 'year' || (row.type === 'month' && next.type === 'month')) return false;
      if (next.type === 'event' || next.type === 'today') return true;
    }
    return false;
  });
  return { ...fil, rows: shown, undated: keep(fil.undated) };
}
