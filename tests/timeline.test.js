import test from 'node:test';
import assert from 'node:assert/strict';
import { timelineRows, yearBreaks } from '../src/timeline.js';

const shape = (rows) => rows.map((row) => (row.type === 'event' ? `${row.poll.id}:${row.when}` : row.type === 'year' ? row.year : row.type === 'month' ? `m${row.month}` : 'today'));

test('the timeline marks each year and month once, and today where it falls', () => {
  const polls = [
    { id: 'jan', date: '2027-01-08' },
    { id: 'old', date: '2025-06-01' },
    { id: 'dec', date: '2026-12-20' },
    { id: 'now', date: '2026-12-10', until: '2026-12-15' },
    { id: 'none' },
  ];
  assert.deepEqual(shape(timelineRows(polls, '2026-12-13')), [
    2025, 'm6', 'old:past',
    2026, 'm12', 'now:now', 'today', 'dec:coming',
    2027, 'm1', 'jan:coming',
  ]);
});

test('today has its own year and month even when nothing happens then', () => {
  assert.deepEqual(shape(timelineRows([{ id: 'a', date: '2028-03-01' }], '2026-12-13')), [2026, 'm12', 'today', 2028, 'm3', 'a:coming']);
  assert.deepEqual(shape(timelineRows([{ id: 'a', date: '2026-12-13' }], '2026-12-13')), [2026, 'm12', 'today', 'a:now']);
  assert.deepEqual(shape(timelineRows([], '2026-12-13')), [2026, 'm12', 'today']);
});

test('a year is announced where it changes, and not for this one at the start', () => {
  assert.deepEqual(yearBreaks(['2026-12-20', '2026-12-31', '2027-01-02', '2027-05-01', '2028-01-01'], 2026), ['', '', '2027', '', '2028']);
  assert.deepEqual(yearBreaks(['2026-03-01', '2025-11-01', '2025-01-01'], 2026), ['', '2025', '']);
  assert.deepEqual(yearBreaks(['2027-02-01'], 2026), ['2027']);
});
