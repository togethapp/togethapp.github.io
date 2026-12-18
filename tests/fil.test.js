import test from 'node:test';
import assert from 'node:assert/strict';

import { filStage, groupFil, filOnly, FIL_PAST_DAYS } from '../src/fil.js';
import { attach, linkTo } from '../src/dashboard.js';
import { createList, addItems, assignItem, toggleItem } from '../src/lists.js';
import { createPoll, createEvent, addOptions, setVote, setClosed } from '../src/polls.js';
import { createSpend, addSpend } from '../src/spends.js';
import { createBoard } from '../src/ideas.js';

const TODAY = '2026-12-18';
const G = 'g1';

/** A group's things: a raclette gone, a réveillon to come, a poll with no day. */
function copains() {
  const raclette = { ...createEvent({ name: 'Raclette', names: ['Gui', 'Léa'], date: '2026-12-12' }), groupId: G };
  const longAgo = { ...createEvent({ name: 'Été', names: ['Gui'], date: '2026-07-01' }), groupId: G };
  const reveillon = { ...createEvent({ name: 'Réveillon', names: ['Gui', 'Léa'], date: '2026-12-31' }), groupId: G };

  let quiVient = addOptions(createPoll({ question: 'Qui vient ?', names: ['Gui', 'Léa'], groupId: G }), 'oui');
  const lea = quiVient.people.find((one) => one.name === 'Léa');
  quiVient = attach(setVote(quiVient, lea.id, quiVient.options[0].id, 'yes'), reveillon.id);

  let courses = addItems(createList({ name: 'Courses', names: ['Gui', 'Léa'], groupId: G }), 'Pain\nFromage');
  const gui = courses.people.find((one) => one.name === 'Gui');
  courses = attach(assignItem(courses, courses.items[0].id, gui.id), reveillon.id);

  let compte = createSpend({ name: 'Réveillon', names: ['Gui', 'Léa'], groupId: G });
  const [g, l] = compte.people;
  compte = addSpend(compte, { text: 'Vin', amount: 2000, by: l.id, forWhom: [g.id, l.id] });
  compte = linkTo(attach(compte, reveillon.id), courses.id, 'after');

  // Over: its list left unticked is nothing to prepare any more.
  const restes = attach(addItems(createList({ name: 'Restes', names: ['Gui'], groupId: G }), 'Pain'), raclette.id);

  const resto = addOptions(createPoll({ question: 'Resto ?', names: ['Gui'], groupId: G }), 'Lundi');
  const finie = { ...setClosed(addOptions(createPoll({ question: 'Fini', names: ['Gui'], groupId: G }), 'a'), true) };
  const idees = { ...createBoard({ name: 'Sorties' }), groupId: G };
  const ailleurs = addItems(createList({ name: 'Ailleurs', names: ['Gui'], groupId: 'g2' }), 'x');

  return {
    state: {
      polls: [raclette, longAgo, reveillon, quiVient, resto, finie],
      lists: [courses, restes, ailleurs],
      spends: [compte],
      boards: [idees],
      games: [],
    },
    ids: { raclette, longAgo, reveillon, quiVient, courses, compte, restes, resto, finie, idees },
  };
}

test('what is left to do with a document', () => {
  const { state, ids } = copains();
  const all = [...state.polls, ...state.lists, ...state.spends, ...state.boards];
  assert.equal(filStage(ids.quiVient, all, TODAY), 'decide');
  assert.equal(filStage(ids.finie, all, TODAY), null, 'a closed poll is decided');
  assert.equal(filStage(ids.reveillon, all, TODAY), null, 'an event is not a poll to answer');
  assert.equal(filStage(ids.courses, all, TODAY), 'prepare');
  assert.equal(filStage(toggleItem(toggleItem(ids.courses, ids.courses.items[0].id), ids.courses.items[1].id), all, TODAY), null);
  assert.equal(filStage(ids.compte, all, TODAY), 'settle');
  assert.equal(filStage(ids.restes, all, TODAY), null, 'what belongs to an event that is over is not to do');
  assert.equal(filStage(ids.idees, all, TODAY), null);
});

test('the thread: events in order, today between, what belongs to each under it', () => {
  const { state, ids } = copains();
  const fil = groupFil(state, G, { me: 'Gui', today: TODAY });

  assert.deepEqual(fil.counts, { decide: 2, prepare: 1, settle: 1 }, 'the other group is not counted');
  const kinds = fil.rows.map((row) => (row.type === 'event' ? row.poll.id : row.type));
  assert.deepEqual(kinds, ['year', 'month', ids.raclette.id, 'today', ids.reveillon.id]);
  assert.ok(!kinds.includes(ids.longAgo.id), `an event over for more than ${FIL_PAST_DAYS} days makes room`);

  const reveillon = fil.rows.find((row) => row.poll?.id === ids.reveillon.id);
  assert.equal(reveillon.when, 'coming');
  assert.deepEqual(reveillon.items.map((one) => one.document.id), [ids.quiVient.id, ids.courses.id, ids.compte.id],
    'decide, prepare, settle');
  const [vote, list, account] = reveillon.items;
  assert.equal(vote.mine, true, 'Gui has not answered');
  assert.equal(list.mine, true, 'a line is his');
  assert.equal(account.mine, true, 'he owes his half of the wine');
  assert.deepEqual(account.waits.map((one) => one.id), [ids.courses.id], 'the account waits for the list');

  const raclette = fil.rows.find((row) => row.poll?.id === ids.raclette.id);
  assert.equal(raclette.when, 'past');
  assert.deepEqual(raclette.items.map((one) => one.document.id), [ids.restes.id]);

  assert.deepEqual(fil.undated.map((one) => one.document.id).sort(), [ids.resto.id, ids.idees.id].sort(),
    'what has no day and is still going on; the closed poll is not');
});

test('nothing waits on a device with no name', () => {
  const { state } = copains();
  const fil = groupFil(state, G, { today: TODAY });
  const reveillon = fil.rows.find((row) => row.type === 'event' && row.items.length === 3);
  assert.ok(reveillon.items.every((one) => !one.mine));
});

test('kept to one stage, the thread drops what has none of it, and the months left empty', () => {
  const { state, ids } = copains();
  const fil = groupFil(state, G, { me: 'Gui', today: TODAY });

  const settle = filOnly(fil, 'settle');
  const events = settle.rows.filter((row) => row.type === 'event');
  assert.deepEqual(events.map((row) => row.poll.id), [ids.reveillon.id]);
  assert.deepEqual(events[0].items.map((one) => one.document.id), [ids.compte.id]);
  assert.deepEqual(settle.undated, []);
  assert.ok(settle.rows.some((row) => row.type === 'today'), 'today stays marked');

  const decide = filOnly(fil, 'decide');
  assert.deepEqual(decide.undated.map((one) => one.document.id), [ids.resto.id]);
  assert.equal(filOnly(fil, ''), fil, 'no stage: the thread as it is');
});

test('a month with nothing left under it goes', () => {
  const fil = {
    rows: [
      { type: 'year', year: 2026 },
      { type: 'month', year: 2026, month: 11 },
      { type: 'event', items: [{ stage: 'prepare' }] },
      { type: 'month', year: 2026, month: 12 },
      { type: 'today' },
      { type: 'year', year: 2027 },
      { type: 'month', year: 2027, month: 1 },
      { type: 'event', items: [{ stage: 'decide' }] },
    ],
    undated: [],
  };
  assert.deepEqual(filOnly(fil, 'decide').rows.map((row) => row.type + (row.month || '')),
    ['year', 'month12', 'today', 'year', 'month1', 'event']);
});
