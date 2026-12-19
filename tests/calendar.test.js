import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calShift, calWeekStart, calMonthWeeks, calPeriod, calStep, calCovers, calOn, calHourOn, calHours, calProposed,
} from '../src/calendar.js';
import { createDatePoll, slotsToVote, seeksDay, isValidPoll, addChoice } from '../src/polls.js';

test('days move across months, years and changes of clocks', () => {
  assert.equal(calShift('2026-12-31', 1), '2027-01-01');
  assert.equal(calShift('2027-03-28', 1), '2027-03-29');
  assert.equal(calShift('2026-03-01', -1), '2026-02-28');
});

test('a week starts on Monday, or Sunday when asked', () => {
  assert.equal(calWeekStart('2026-12-19'), '2026-12-14');
  assert.equal(calWeekStart('2026-12-14'), '2026-12-14');
  assert.equal(calWeekStart('2026-12-19', 0), '2026-12-13');
  assert.equal(calWeekStart('2026-12-20', 1), '2026-12-14');
});

test('a month is whole weeks, the edges from the months around it', () => {
  const weeks = calMonthWeeks(2026, 12);
  assert.equal(weeks.length, 5);
  assert.deepEqual(weeks[0][0], { day: '2026-11-30', inMonth: false });
  assert.deepEqual(weeks[0][1], { day: '2026-12-01', inMonth: true });
  assert.equal(weeks[4][6].day, '2027-01-03');
  assert.ok(weeks.every((week) => week.length === 7));
  // February 2027 begins on a Monday and fits four weeks exactly.
  assert.equal(calMonthWeeks(2027, 2).length, 4);
  assert.equal(calMonthWeeks(2026, 12, 0)[0][0].day, '2026-11-29');
});

test('each view shows its own days and steps by its own length', () => {
  assert.deepEqual(calPeriod('day', '2026-12-19'), ['2026-12-19']);
  assert.deepEqual(calPeriod('three', '2026-12-31'), ['2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(calPeriod('week', '2026-12-19')[0], '2026-12-14');
  assert.equal(calPeriod('month', '2026-12-19').length, 35);
  assert.deepEqual(calPeriod('list', '2026-12-19'), []);
  assert.equal(calStep('day', '2026-12-19', -1), '2026-12-18');
  assert.equal(calStep('three', '2026-12-19', 1), '2026-12-22');
  assert.equal(calStep('week', '2026-12-14', 1), '2026-12-21');
  assert.equal(calStep('month', '2026-12-19', 1), '2027-01-01');
  assert.equal(calStep('month', '2027-01-01', -1), '2026-12-01');
});

test('an event covers its days, those of a range included, in the order of a day', () => {
  const weekend = { id: 'w', date: '2026-12-19', until: '2026-12-21' };
  const dinner = { id: 'd', date: '2026-12-20', at: '20:00' };
  const lunch = { id: 'l', date: '2026-12-20', at: '12:30' };
  assert.ok(calCovers(weekend, '2026-12-20'));
  assert.ok(!calCovers(weekend, '2026-12-22'));
  assert.ok(!calCovers({ date: null }, '2026-12-20'));
  assert.deepEqual(calOn([dinner, lunch, weekend], '2026-12-20').map((poll) => poll.id), ['w', 'l', 'd']);
  assert.equal(calHourOn(lunch, '2026-12-20'), 12.5);
  assert.equal(calHourOn(weekend, '2026-12-20'), null);
  // A range's hour is that of its first day only.
  assert.equal(calHourOn({ date: '2026-12-19', until: '2026-12-20', at: '10:00' }, '2026-12-20'), null);
});

test('the hours of a grid widen to take in what is shown', () => {
  const days = ['2026-12-20'];
  assert.deepEqual(calHours([], days), [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
  const hours = calHours([{ date: '2026-12-20', at: '06:30' }, { date: '2026-12-20', at: '23:15' }], days);
  assert.equal(hours[0], 6);
  assert.equal(hours[hours.length - 1], 23);
});

test('a dragged event: a day moves every day it takes up, the hour to the quarter', async () => {
  const { calMoved, calClock, calDaysBetween } = await import('../src/calendar.js');
  assert.equal(calDaysBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(calDaysBetween('2026-12-20', '2026-12-19'), -1);
  assert.equal(calClock(14.1), '14:00');
  assert.equal(calClock(14.2), '14:15');
  assert.equal(calClock(-1), '00:00');
  assert.equal(calClock(25), '23:45');
  const ski = { date: '2026-12-26', at: null, until: '2026-12-28' };
  assert.deepEqual(calMoved(ski, '2026-12-27', '2027-01-01', null), { date: '2026-12-31', at: null, until: '2027-01-02' });
  const brunch = { date: '2026-12-20', at: '11:00', until: null };
  assert.deepEqual(calMoved(brunch, '2026-12-20', '2026-12-21', '12:30'), { date: '2026-12-21', at: '12:30', until: null });
  assert.deepEqual(calMoved(brunch, '2026-12-20', '2026-12-22'), { date: '2026-12-22', at: '11:00', until: null });
});

test('an event whose day is to be voted on offers each slot once, in order', () => {
  assert.deepEqual(slotsToVote([
    { day: '2027-01-10', at: '' },
    { day: '2027-01-09', at: '19:00' },
    { day: '', at: '20:00' },
    { day: '2027-01-09', at: '19:00' },
    { day: '2027-01-09', at: '12:00' },
  ]), [
    { day: '2027-01-09', at: '12:00' },
    { day: '2027-01-09', at: '19:00' },
    { day: '2027-01-10', at: null },
  ]);
  const poll = createDatePoll({ name: 'Raclette', names: ['Léa'], slots: [{ day: '2027-01-09', at: '19:00' }, { day: '2027-01-10', at: '' }] });
  assert.ok(isValidPoll(poll));
  assert.equal(poll.title, 'Raclette');
  assert.equal(poll.date, null);
  assert.equal(poll.options.length, 2);
  assert.ok(seeksDay(poll), 'it waits in the agenda, under « À décider »');
});

test('the slots still to vote on show on their days, pointing at their poll', () => {
  let poll = createDatePoll({ name: 'Raclette', slots: [{ day: '2027-01-09', at: '19:00' }, { day: '2027-01-10' }] });
  poll = addChoice(poll, { text: 'Kayak', day: '2027-01-11' });
  const shown = calProposed([poll]);
  assert.deepEqual(shown.map(({ date, at, id, proposed }) => ({ date, at, id, proposed })), [
    { date: '2027-01-09', at: '19:00', id: poll.id, proposed: true },
    { date: '2027-01-10', at: null, id: poll.id, proposed: true },
  ]);
  assert.equal(calHourOn(shown[0], '2027-01-09'), 19);
  assert.deepEqual(calOn(shown, '2027-01-10').map((entry) => entry.optionId), [poll.options[1].id]);
});
