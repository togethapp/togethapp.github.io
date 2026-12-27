/**
 * Polls: a question, the choices it offers, and who is up for what.
 *
 * The shape everyone actually needs is the "which evening suits you?" one, so
 * a vote is not a single pick but a value per person and per choice — yes,
 * maybe, no. Picking one option out of several is that same grid with a single
 * yes in it, so there is no second kind of poll to build, and no setting to
 * choose before asking the question.
 *
 * Like games and lists: pure, merged cell by cell, and it travels as one
 * document through the same database.
 */

import { uid } from './model.js';
import { later, touch, prune } from './stamp.js';
import { addPerson, renamePerson, removePerson, distinctNames, arePeople } from './people.js';
import { mergedTalk, sameTalk } from './reacts.js';

export const VALUES = ['yes', 'maybe', 'no'];

/** The key a single answer is stored under: one person, one choice. */
const answerKey = (personId, optionId) => `${personId}|${optionId}`;

export function createPoll({ question = '', names = [], shared = false, groupId = null } = {}) {
  const now = Date.now();
  return {
    id: uid('v'),
    kind: 'poll',
    question: String(question).trim(),
    createdAt: now,
    updatedAt: now,
    peopleAt: now,
    closedAt: null,
    archivedAt: null,
    // What the question settled on, once it has: a day, and an hour when one
    // was agreed. Kept on the poll rather than in a document of its own —
    // "quel soir ?" and "jeudi 20 h" are one thing, asked and answered.
    date: null,
    at: null,
    // What the event will be called in a calendar. Empty until someone writes
    // one: eventName() proposes one from the question until they do.
    title: null,
    shared: Boolean(shared),
    groupId: groupId || null,
    removed: {},
    people: distinctNames(names).map((name) => ({ id: uid('w'), name })),
    options: [],
    // { "personId|optionId": { v: 'yes' | 'maybe' | 'no', at } }
    votes: {},
  };
}

/**
 * Keep the day the question settled on — and the hour, when there is one,
 * and the last day, when it runs over several (a weekend, a holiday).
 *
 * A day alone, like a line's, needs no time zone; an hour is written as the
 * reader's own clock. Any of them can be dropped by passing nothing; a last
 * day that is not after the first means a single day.
 */
export function setPollDate(poll, date, at = null, until = null) {
  const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
  const day = isDay(date) ? String(date) : null;
  const hour = day && /^\d{2}:\d{2}$/.test(String(at || '')) ? String(at) : null;
  const last = day && isDay(until) && String(until) > day ? String(until) : null;
  if (day === (poll.date || null) && hour === (poll.at || null) && last === (poll.until || null)) return poll;
  return touch(poll, { date: day, at: hour, until: last });
}

/** The last day an event takes up: its own, or the one it runs until. */
export function lastDay(poll) {
  return poll?.until || poll?.date || null;
}

/**
 * An event whose day is already known: nothing to vote on, so it is made as a
 * poll that has already settled — its day kept, its answers closed, and no
 * choices. Everything a settled poll already does (the group, the link, the
 * group's calendar, the organiser) then works for it unchanged; `fixed` is
 * only there so the screens can leave out the voting.
 */
export function createEvent({ name = '', names = [], date = null, at = null, until = null, category = null } = {}) {
  const made = createPoll({ question: name, names });
  const dated = setPollDate(made, date, at, until);
  const kind = eventCategory({ category });
  return { ...dated, fixed: true, title: made.question || null, closedAt: dated.createdAt, ...(kind ? { category: kind } : {}) };
}

/**
 * What kind of outing an event is — its colour in the agenda. A few, fixed,
 * so that the colours mean the same for the whole group; none unless chosen.
 */
export const EVENT_CATEGORIES = ['sport', 'meal', 'trip', 'party', 'outing', 'school', 'health'];

/** An event's category, or null when it has none (or one this app does not know). */
export function eventCategory(poll) {
  return EVENT_CATEGORIES.includes(poll?.category) ? poll.category : null;
}

/** Give an event a category, or take it away with null. */
export function setEventCategory(poll, category) {
  const kind = eventCategory({ category });
  if (kind === eventCategory(poll)) return poll;
  return touch(poll, { category: kind });
}

/** The slots written, each once, in the order of the days. */
export function slotsToVote(slots) {
  const seen = new Set();
  return slots
    .filter((slot) => /^\d{4}-\d{2}-\d{2}$/.test(slot.day || ''))
    .map((slot) => ({ day: slot.day, at: /^\d{2}:\d{2}$/.test(slot.at || '') ? slot.at : null }))
    .filter((slot) => {
      const key = `${slot.day} ${slot.at || ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.day.localeCompare(b.day) || String(a.at || '').localeCompare(String(b.at || '')));
}

/**
 * An event whose day is not known yet: a poll named after it, offering the
 * slots to vote on — « samedi 9 janvier · 19:00 », « dimanche 10 » —, which
 * becomes the event once its organiser keeps one.
 */
export function createDatePoll({ name = '', names = [], slots = [] } = {}) {
  const made = createPoll({ question: name, names });
  const named = { ...made, title: made.question || null };
  return slotsToVote(slots).reduce((poll, slot) => addChoice(poll, slot), named);
}

/** A poll made as an event, with no vote to hold. */
export function isEvent(poll) {
  return Boolean(poll?.fixed);
}

/**
 * Whether a question is looking for a day — "which evening for the raclette?"
 * — rather than for anything else — "which present for Léa?". Such a poll
 * belongs in the agenda while it is being decided, next to the days already
 * settled: a question asking when, or choices that are days — picked on a
 * calendar, or, written before choices had days, read as days (a weekday, a
 * month, 12/10).
 */
const WHEN_ASKED = /\b(quand|quel(le)?s? (jour|soir|date|week-?end|midi|matin|après-midi|semaine)|when|which (day|evening|night|date|weekend)|what (day|date|evening))\b/i;
const READS_AS_DAY = new RegExp([
  '\\b(lun|mar|mer|jeu|ven|sam|dim)(\\.|di|redi|credi|udi|dredi|edi|anche)?\\b',
  '\\b(mon|tue|wed|thu|fri|sat|sun)(day|s|\\.)?\\b',
  '\\b(janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec|jan|feb|apr|jun|jul|aug|sep)[a-zéû]*\\b',
  '\\b\\d{1,2}[/.]\\d{1,2}\\b',
  '\\b\\d{4}-\\d{2}-\\d{2}\\b',
  '\\b(demain|ce soir|tomorrow|tonight|week-?end)\\b',
].join('|'), 'i');

export function seeksDay(poll) {
  if (!poll || isEvent(poll)) return false;
  if (WHEN_ASKED.test(poll.question || '')) return true;
  const options = poll.options || [];
  if (!options.length) return false;
  const days = options.filter((option) => (optionDay(option) ? isDayChoice(option) : READS_AS_DAY.test(option.text || '')));
  return days.length * 2 >= options.length;
}

/**
 * Name the event this poll became.
 *
 * Emptying the field does not leave a blank line in anyone's calendar: with no
 * name of its own the event falls back on the one eventName() proposes from
 * the question.
 */
export function setEventName(poll, name) {
  const kept = String(name || '').trim() || null;
  return kept === (poll.title || null) ? poll : touch(poll, { title: kept });
}

/**
 * Put a settled question away, or bring it back. Closing freezes the answers;
 * archiving only clears the tab — the two are not the same gesture, and a poll
 * can be closed for weeks before anyone wants it out of the way.
 */
export function archivePoll(poll, yes = true) {
  const at = yes ? Date.now() : null;
  return at === (poll.archivedAt || null) ? poll : touch(poll, { archivedAt: at });
}

/**
 * Add choices, one per line — a poll is usually pasted, not typed. `day`
 * pins them all to one day of the event the poll is part of: « Kayak » on the
 * Saturday, « Rando » on the Sunday — and `at`, to an hour of it.
 */
export function addOptions(poll, text, { day = null, at = null } = {}) {
  const now = Date.now();
  const pinned = pinOf(day, at);
  const fresh = String(text || '')
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•–—]+|\d+\s*[.)])\s+/, '').trim())
    .filter(Boolean)
    .map((line) => ({ id: uid('o'), text: line, ...pinned, createdAt: now, updatedAt: now }));
  return fresh.length ? touch(poll, { options: [...poll.options, ...fresh] }) : poll;
}

/**
 * Add one choice made of a day, an hour and a few words — each optional, but
 * not all three. A day with no words is a day to vote on, « Samedi 13 octobre
 * · 20:00 »; a day with words is something done that day, « Kayak ». A day
 * already offered on its own is not offered twice.
 */
export function addChoice(poll, { text = '', day = null, at = null } = {}) {
  const words = String(text || '').replace(/\s+/g, ' ').trim();
  const pinned = pinOf(day, at);
  if (!words && !pinned.day) return poll;
  if (!words && poll.options.some((option) => !option.text.trim() && option.day === pinned.day && (option.at || null) === (pinned.at || null))) {
    return poll;
  }
  const now = Date.now();
  return touch(poll, { options: [...poll.options, { id: uid('o'), text: words, ...pinned, createdAt: now, updatedAt: now }] });
}

/** Days to vote on, as choices of their own — at one hour, when given. */
export function addDays(poll, days, at = null) {
  return [...days].sort().reduce((current, day) => addChoice(current, { day, at }), poll);
}

const isDayText = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
const isHourText = (value) => /^\d{2}:\d{2}$/.test(String(value || ''));
/** The day and hour fields a choice carries: an hour only with a day. */
const pinOf = (day, at) => (isDayText(day) ? { day: String(day), ...(isHourText(at) ? { at: String(at) } : {}) } : {});

/** The day a choice is pinned to, or null: a choice open to any day. */
export function optionDay(option) {
  return isDayText(option?.day) ? option.day : null;
}

/**
 * The day and hour a choice stands for, or null: its own, or — for a choice
 * written before choices had days, « Vendredi 12 · 20h » — the one its words
 * name, read from the day it was written.
 */
export function choiceWhen(option, from = Date.now()) {
  const day = optionDay(option);
  if (day) return { date: day, at: isHourText(option.at) ? option.at : null };
  return dayOfChoice(option?.text, new Date(option?.createdAt || from));
}

/**
 * Whether a choice is a day to vote on — « Samedi 13 octobre », with no other
 * words, or words that only name that day — rather than something done on a
 * day: « Kayak », pinned to the Saturday.
 */
export function isDayChoice(option, from = Date.now()) {
  const when = choiceWhen(option, from);
  if (!when) return false;
  const words = String(option.text || '').trim();
  return !words || dayOfChoice(words, new Date(option.createdAt || from))?.date === when.date;
}

/** Something done on a given day: words, pinned to a day they do not name. */
const onItsDay = (option) => Boolean(optionDay(option)) && !isDayChoice(option);

/**
 * What a choice says, wherever it is read: its words, or its day — and hour —
 * when it is a day and nothing else.
 */
export function choiceText(option, language = 'fr') {
  const words = String(option?.text || '').trim();
  if (words) return words;
  const day = optionDay(option);
  if (!day) return '';
  return [choiceOfDay(day, language), isHourText(option.at) ? option.at : null].filter(Boolean).join(' · ');
}

/** Whether any choice of the poll is something done on a day. */
export function hasOptionDays(poll) {
  return (poll?.options || []).some(onItsDay);
}

/**
 * Pin a choice to a day — and an hour of it —, or unpin it with null. `at`
 * left out keeps the hour the choice had, as long as its day stays.
 */
export function setOptionDay(poll, optionId, day, at) {
  const kept = isDayText(day) ? String(day) : null;
  let changed = false;
  const options = poll.options.map((option) => {
    if (option.id !== optionId) return option;
    const hour = kept ? (at === undefined ? (kept === optionDay(option) ? option.at : null) : at) : null;
    const pinned = pinOf(kept, hour);
    if (optionDay(option) === (pinned.day || null) && (isHourText(option.at) ? option.at : null) === (pinned.at || null)) return option;
    changed = true;
    const { day: _day, at: _at, ...rest } = option;
    return { ...rest, ...pinned, updatedAt: later(option.updatedAt) };
  });
  return changed ? touch(poll, { options }) : poll;
}

/**
 * The day of its event a poll is about — « Raclette ou pizza ? » for the
 * Saturday —, or null: about the whole event. Its new choices take that day.
 */
export function pollDay(poll) {
  return isDayText(poll?.onDay) ? poll.onDay : null;
}

/**
 * Set the day a poll is about, or null for the whole event. The choices on the
 * day it was about move with it, without their hour once dayless; one pinned
 * to another day by hand stays there, and so does a day to vote on.
 */
export function setPollDay(poll, day) {
  const kept = isDayText(day) ? String(day) : null;
  const was = pollDay(poll);
  if (kept === was) return poll;
  const follows = (option) => Boolean(String(option.text || '').trim()) && !isDayChoice(option) && optionDay(option) === was;
  const options = poll.options.map((option) => {
    if (!follows(option)) return option;
    const { day: _day, at: _at, ...rest } = option;
    return { ...rest, ...pinOf(kept, option.at), updatedAt: later(option.updatedAt) };
  });
  return touch(poll, { onDay: kept, options });
}

/**
 * The choices grouped by the day they are done on, days in order and the rest
 * last — days to vote on among them: they are what that group decides. One
 * group of everything when no choice is done on a day.
 */
export function optionsByDay(poll) {
  const groups = new Map();
  for (const option of poll.options) {
    const day = onItsDay(option) ? optionDay(option) : '';
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(option);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === b ? 0 : !a ? 1 : !b ? -1 : a < b ? -1 : 1))
    .map(([day, options]) => ({ day: day || null, options }));
}

export function renameOption(poll, optionId, text) {
  const clean = String(text || '').trim();
  let changed = false;
  const options = poll.options.map((option) => {
    // A choice keeps words, or a day: never neither.
    if (option.id !== optionId || option.text === clean || (!clean && !optionDay(option))) return option;
    changed = true;
    return { ...option, text: clean, updatedAt: later(option.updatedAt) };
  });
  return changed ? touch(poll, { options }) : poll;
}

/** Drop a choice, and the answers that went with it. */
export function removeOption(poll, optionId) {
  const options = poll.options.filter((option) => option.id !== optionId);
  if (options.length === poll.options.length) return poll;

  const votes = {};
  for (const [key, vote] of Object.entries(poll.votes)) {
    if (!key.endsWith(`|${optionId}`)) votes[key] = vote;
  }
  return touch(poll, { options, votes, removed: { ...poll.removed, [optionId]: Date.now() } });
}

/**
 * Answer for someone, on one choice. `value` is one of yes / maybe / no, or
 * null to take the answer back — an answered "no" and no answer at all are
 * not the same thing to whoever reads the result.
 */
export function setVote(poll, personId, optionId, value) {
  if (poll.closedAt) return poll;
  if (!poll.people.some((person) => person.id === personId)) return poll;
  if (!poll.options.some((option) => option.id === optionId)) return poll;
  if (value !== null && !VALUES.includes(value)) return poll;

  const key = answerKey(personId, optionId);
  const held = poll.votes[key];
  if (!held && value === null) return poll;
  if (held?.v === value) return poll;

  const votes = { ...poll.votes };
  if (value === null) votes[key] = { v: null, at: later(held?.at) };
  else votes[key] = { v: value, at: later(held?.at) };
  return touch(poll, { votes });
}

/** What someone answered on one choice: 'yes' | 'maybe' | 'no' | null. */
export function voteOf(poll, personId, optionId) {
  return poll.votes[answerKey(personId, optionId)]?.v ?? null;
}

/** The next answer when the same cell is tapped again. */
export function nextValue(value) {
  // Available, or not said: a tap ticks, a second tap unticks. "Maybe" and
  // "no" asked people to grade their evenings when all anyone wanted to know
  // was which ones they can make. They are still read — polls answered before
  // keep their answers — but a tap on one of them simply makes it a yes.
  return value === 'yes' ? null : 'yes';
}

/** The people being asked — named for the poll, so no two modules clash. */
export const addPollPerson = addPerson;
export const renamePollPerson = renamePerson;

/** Remove someone, and everything they answered. */
export function removePollPerson(poll, personId) {
  return removePerson(poll, personId, (current) => {
    const votes = {};
    for (const [key, vote] of Object.entries(current.votes)) {
      if (!key.startsWith(`${personId}|`)) votes[key] = vote;
    }
    return { votes };
  });
}

export function setClosed(poll, closed) {
  const closedAt = closed ? Date.now() : null;
  return poll.closedAt === closedAt ? poll : touch(poll, { closedAt });
}

/**
 * The count, choice by choice.
 *
 * `rows` keeps the poll's own order — the order the choices were written in.
 * That matters more than it sounds: the grid is drawn from it, and a grid that
 * re-sorts itself as people vote moves the row out from under the finger that
 * just tapped it. Answering three questions in a row then means chasing them
 * around the screen.
 *
 * `ranked` is the same rows, best first, for whoever wants to know what is
 * winning — by how many people can make it, and nothing else. A "maybe" or a
 * "no" left over from before is not a yes, and is not counted as one: the
 * grid shows neither any more, and the count must never disagree with what
 * is on screen.
 */
export function tally(poll) {
  const rows = poll.options.map((option) => {
    const counts = { yes: 0, maybe: 0, no: 0, missing: 0 };
    for (const person of poll.people) {
      const value = voteOf(poll, person.id, option.id);
      if (value) counts[value] += 1;
      else counts.missing += 1;
    }
    return { option, ...counts, score: counts.yes };
  });

  // Level on the count, the order the choices were written in decides: a
  // stable sort keeps it, so the gauge does not shuffle equal evenings.
  const ranked = [...rows].sort((a, b) => b.yes - a.yes);
  // Nobody leads a poll nobody is available for. Choices pinned to days lead
  // day by day: the Saturday's kayak does not compete with the Sunday's hike.
  const leaders = [];
  for (const { options } of optionsByDay(poll)) {
    const ids = new Set(options.map((option) => option.id));
    const group = rows.filter((row) => ids.has(row.option.id));
    const best = Math.max(0, ...group.map((row) => row.yes));
    if (best > 0) leaders.push(...group.filter((row) => row.yes === best).map((row) => row.option.id));
  }
  return {
    rows,
    ranked,
    leaders,
    answered: poll.people.filter((person) =>
      poll.options.some((option) => voteOf(poll, person.id, option.id)),
    ).length,
  };
}

/**
 * Who is coming, once the question has settled: the people available on the
 * one choice that leads. With no clear winner — a tie, or nobody available —
 * the grid does not say who comes, so everyone the poll names does, and the
 * list of people stays one tap away from being trimmed.
 */
export function goers(poll) {
  const { leaders } = tally(poll);
  if (leaders.length !== 1) return poll.people.map((person) => person.name);
  return poll.people
    .filter((person) => voteOf(poll, person.id, leaders[0]) === 'yes')
    .map((person) => person.name);
}

/**
 * Merge two copies of the same poll: choices by id with their tombstones,
 * answers cell by cell keeping whichever was given last, and the people from
 * whichever copy touched them last.
 */
export function mergePolls(a, b) {
  if (!isValidPoll(a)) return b;
  if (!isValidPoll(b)) return a;
  if (a.id !== b.id) return a;

  const [newer, older] = (a.updatedAt || 0) >= (b.updatedAt || 0) ? [a, b] : [b, a];
  const removed = prune({ ...older.removed, ...newer.removed });

  const byId = new Map();
  for (const option of [...older.options, ...newer.options]) {
    if (removed[option.id]) continue;
    const held = byId.get(option.id);
    if (!held || (option.updatedAt || 0) >= (held.updatedAt || 0)) byId.set(option.id, option);
  }
  const options = [
    ...newer.options.filter((option) => byId.has(option.id)).map((option) => byId.get(option.id)),
    ...older.options.filter(
      (option) => byId.has(option.id) && !newer.options.some((other) => other.id === option.id),
    ),
  ];

  const votes = { ...older.votes };
  for (const [key, vote] of Object.entries(newer.votes)) {
    const held = votes[key];
    if (!held || (vote?.at || 0) >= (held.at || 0)) votes[key] = vote;
  }
  // An answer to a choice nobody offers any more is not an answer.
  const live = new Set(options.map((option) => option.id));
  for (const key of Object.keys(votes)) {
    if (!live.has(key.split('|')[1])) delete votes[key];
  }

  const people = (newer.peopleAt || 0) >= (older.peopleAt || 0) ? newer.people : older.people;

  // Nothing to learn: hand back the very same object, so a caller can tell an
  // answer arrived from a poll that simply came back unchanged — five seconds
  // at a time, all evening.
  const sameOptions =
    options.length === newer.options.length &&
    options.every((option, index) => option === newer.options[index]);
  const sameVotes =
    Object.keys(votes).length === Object.keys(newer.votes).length &&
    Object.entries(votes).every(([key, vote]) => newer.votes[key] === vote);
  const sameRemoved = Object.keys(removed).length === Object.keys(newer.removed || {}).length;
  // Reactions and words, cell by cell like the answers (reacts.js).
  const talk = mergedTalk(older, newer);
  if (sameOptions && sameVotes && sameRemoved && people === newer.people && sameTalk(newer, talk)) return newer;

  return {
    ...newer,
    people,
    peopleAt: Math.max(newer.peopleAt || 0, older.peopleAt || 0),
    closedAt: newer.closedAt,
    removed,
    options,
    votes,
    ...talk,
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
  };
}

export function isValidPoll(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      value.kind === 'poll' &&
      typeof value.id === 'string' &&
      arePeople(value.people) &&
      Array.isArray(value.options) &&
      value.options.every((option) => option && typeof option.id === 'string' && typeof option.text === 'string') &&
      value.votes &&
      typeof value.votes === 'object',
  );
}

/* ------------------------------------------------ the day a choice names --- */

const CHOICE_MONTHS = [
  ['janv', 'jan'], ['févr', 'fevr', 'fév', 'fev', 'feb'], ['mars', 'march'], ['avr', 'apr'], ['mai', 'may'],
  ['juin', 'june', 'jun'], ['juil', 'july', 'jul'], ['août', 'aout', 'aug'], ['sept', 'sep'], ['oct'], ['nov'], ['déc', 'dec'],
];
// Weekdays are whole words (« mar. », « mardi », "Tue"), so that « mars »
// stays a month.
const CHOICE_WEEKDAYS = [
  ['dim', 'dimanche', 'sun', 'sunday'], ['lun', 'lundi', 'mon', 'monday'], ['mar', 'mardi', 'tue', 'tues', 'tuesday'],
  ['mer', 'mercredi', 'wed', 'wednesday'], ['jeu', 'jeudi', 'thu', 'thur', 'thurs', 'thursday'],
  ['ven', 'vendredi', 'fri', 'friday'], ['sam', 'samedi', 'sat', 'saturday'],
];

const monthOfWord = (word) => CHOICE_MONTHS.findIndex((names) => names.some((name) => word.startsWith(name)));
const weekdayOfWord = (word) => CHOICE_WEEKDAYS.findIndex((names) => names.includes(word));
const isoDay = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const realDay = (year, month, day) => {
  const date = new Date(year, month, day);
  return date.getMonth() === month && date.getDate() === day ? date : null;
};

/**
 * The day a choice names, if it names one: « Vendredi 12 », « sam. 13 oct. »,
 * « 13/10 », « 2026-10-13 », "Saturday, October 13", with an hour when one is
 * written (« 20h », « 20:30 »). Returns { date, at } or null.
 *
 * The year is rarely written: the day is the first one that fits on or after
 * `from` — the day the poll was asked, not the day it is read, so a poll
 * settled a month later still means the evening everyone voted for. A weekday
 * with a number and no month (« Vendredi 12 ») is the next month in which the
 * 12th is a Friday, within three months — with `skipped`, the nearer 12th,
 * when that one is not a Friday. A bare number means nothing: « 2 pizzas » is not a day.
 */
export function dayOfChoice(text, from = new Date()) {
  const source = String(text || '').toLowerCase();
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const fits = (date) => date && date >= start;

  let at = null;
  const hour = source.match(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/);
  if (hour && Number(hour[1]) < 24 && Number(hour[2] || 0) < 60) {
    at = `${hour[1].padStart(2, '0')}:${hour[2] || '00'}`;
  }
  const rest = hour ? source.replace(hour[0], ' ') : source;

  const iso = rest.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const date = realDay(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return date ? { date: isoDay(date), at } : null;
  }

  // A year written in full is taken as it is; otherwise this year, or the next.
  const pick = (month, day, year) => {
    if (year) {
      const date = realDay(year, month, day);
      return date ? { date: isoDay(date), at } : null;
    }
    for (const candidate of [start.getFullYear(), start.getFullYear() + 1]) {
      const date = realDay(candidate, month, day);
      if (fits(date)) return { date: isoDay(date), at };
    }
    return null;
  };

  const slashed = rest.match(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?\b/);
  if (slashed) {
    let [day, month] = [Number(slashed[1]), Number(slashed[2])];
    if (month > 12 && day <= 12) [day, month] = [month, day];
    const year = slashed[3] ? Number(slashed[3].length === 2 ? `20${slashed[3]}` : slashed[3]) : null;
    return pick(month - 1, day, year);
  }

  const words = rest.split(/[^\p{L}\d]+/u).filter(Boolean);
  const year = Number(words.find((word) => /^\d{4}$/.test(word))) || null;
  const weekday = words.map(weekdayOfWord).find((index) => index >= 0) ?? -1;
  for (let i = 0; i < words.length; i += 1) {
    // « 1er novembre », "October 1st".
    const number = words[i].match(/^(\d{1,2})(?:er|st|nd|rd|th)?$/);
    if (!number) continue;
    const day = Number(number[1]);
    if (day < 1 || day > 31) continue;
    // « 13 octobre » in French, "October 13" in English. A word that is also
    // a weekday (« mar. 12 ») is a weekday, not March.
    const after = words[i + 1] ? monthOfWord(words[i + 1]) : -1;
    const beforeWord = words[i - 1] || '';
    const before = beforeWord && weekdayOfWord(beforeWord) < 0 ? monthOfWord(beforeWord) : -1;
    const month = after >= 0 ? after : before;
    if (month >= 0) return pick(month, day, year);
    if (weekday >= 0) {
      // Near enough to be meant: three months ahead at most. When the first
      // coming 12th is not a Friday, the day found lies months away — perhaps
      // not what was meant: `skipped` names that nearer 12th, so it can be said.
      let nearest = null;
      for (let ahead = 0; ahead < 4; ahead += 1) {
        const first = new Date(start.getFullYear(), start.getMonth() + ahead, 1);
        const date = realDay(first.getFullYear(), first.getMonth(), day);
        if (!fits(date)) continue;
        nearest ||= date;
        if (date.getDay() !== weekday) continue;
        return nearest === date ? { date: isoDay(date), at } : { date: isoDay(date), at, skipped: isoDay(nearest) };
      }
      return null;
    }
  }
  return null;
}

/**
 * The line a picked day becomes among the choices: « Samedi 13 octobre » —
 * with the year only when it is not this one — so that anyone reads it, and
 * dayOfChoice() reads it back.
 */
export function choiceOfDay(day, language = 'fr', now = new Date()) {
  const [year, month, date] = String(day || '').split('-').map(Number);
  if (!year || !month || !date) return '';
  const options = { weekday: 'long', day: 'numeric', month: 'long' };
  if (year !== now.getFullYear()) options.year = 'numeric';
  const text = new Date(year, month - 1, date).toLocaleDateString(language, options);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
