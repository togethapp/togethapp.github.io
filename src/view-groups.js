/**
 * Groups on screen: joining, inviting, who is who in each, what goes in which
 * group, the organiser's secrets, and the name of this device.
 *
 * Split out of app.js, which it calls back into: only from inside functions,
 * so the two may import each other.
 */

import { flash, lookForUpdate, render, state, view } from './app.js';
import { appLink, documentTitle, escapeHtml, formatDate, formatDay } from './format.js';
import { navigate } from './routes.js';
import { dropDeleted, getPoll, getSpend, persistPoll, persistSpend, replacePoll, replaceSpend } from './view-polls.js';
import { getGame, getList, persist, persistList, replaceGame, replaceList } from './view-lists.js';
import { getBoard, persistBoard, replaceBoard } from './view-ideas.js';
import {
  ask, exportGames, importGames, makeDialog, openLinkDialog, openPasteDialog, showCopyDialog,
} from './view-share.js';
import { uid } from './model.js';
import { inAppBrowser } from './helpers.js';
import { withMeFirst } from './people.js';
import { sameName } from './stats.js';
import { inGroup, upcomingEvents } from './dashboard.js';
import { eventName } from './ics.js';
import { saveGames, saveLists, savePolls, saveSpends, saveBoards, savePrefs } from './storage.js';
import { wasDeleted } from './remote.js';
import { bindSwipes } from './swipe.js';
import { t } from './i18n.js';
import { syncAccount } from './view-account.js';
import { syncPush } from './view-notify.js';
import { keepData } from './view-install.js';
import { liveChannel } from './view-knock.js';
import { remoteReason, openShareAppDialog, openMySharesDialog } from './view-lots.js';

/* ----------------------------------------------------------------- groups --- */

/**
 * A group is a circle of people and a key: the family, the Tuesday card
 * players. Holding its key is what lets this device start sharing, and what
 * shows it everything the group shares — games, lists and polls together.
 *
 * The keys live on this device and nowhere else: not in the repository, not in
 * the page, not in an export.
 */
export function groups() {
  const value = state.prefs.groups;
  return Array.isArray(value)
    ? value.filter((group) => group && typeof group.key === 'string' && group.key)
    : [];
}

export function rememberGroup(group) {
  const known = groups().some((held) => held.id === group.id && held.key === group.key);
  const others = groups().filter((held) => held.id !== group.id);
  state.prefs = { ...state.prefs, groups: [...others, group] };
  savePrefs(state.prefs);
  // A group joined here, while signed in: the account learns it at once. And
  // now there is something worth asking the browser to keep.
  if (!known) {
    void syncAccount({ restore: false, force: true });
    void keepData();
    void syncPush();
  }
}

export function forgetGroup(id) {
  state.prefs = { ...state.prefs, groups: groups().filter((group) => group.id !== id) };
  savePrefs(state.prefs);
}

/** The first names a group has fixed, as the database gave them — or none. */
export function fixedPeople(found) {
  return Array.isArray(found?.people)
    ? found.people.filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim().slice(0, 24))
    : [];
}

/** The first name this device's person entered the group under, as the database has it. */
export function knownAs(found) {
  return typeof found?.who === 'string' ? found.who.trim().slice(0, 24) : '';
}

/**
 * The first names a group has decided on, or [] when it fixes none.
 *
 * Decided in advance by whoever lets people in, on the group's page: then a
 * list, a poll or an account of the group takes its people from these names
 * and no others — « Gui » is not « Guillaume » in the next list.
 */
export function rosterOf(groupId) {
  const group = groupId ? groups().find((held) => held.id === groupId) : null;
  return Array.isArray(group?.people) ? group.people : [];
}

/** A name as the group's list writes it, or '' when it is not on it. */
export function rosterName(groupId, name) {
  const key = sameName(name);
  return (key && rosterOf(groupId).find((one) => sameName(one) === key)) || '';
}

/**
 * Who this device is in a group. Where the group fixes its names: the one
 * chosen there, or the device's own name when the list has it — and nobody
 * until one is chosen. Elsewhere, the device's name.
 */
export function myNameIn(groupId) {
  if (!rosterOf(groupId).length) return myName();
  const group = groups().find((held) => held.id === groupId);
  return rosterName(groupId, group?.me) || rosterName(groupId, myName());
}

/**
 * The names a document takes its people from: its group's, when the group
 * fixes them. A link-only document is in no group's tabs, and takes any.
 */
export function rosterFor(document_) {
  return document_?.groupId && !document_.linkOnly ? rosterOf(document_.groupId) : [];
}

/** Who this device is for a document: in its group, or by its own name. */
export function myNameFor(document_) {
  return rosterFor(document_).length ? myNameIn(document_.groupId) : myName();
}

/** Say who this device is in a group that fixes its names. */
export function setMyNameIn(groupId, name) {
  const group = groups().find((held) => held.id === groupId);
  const listed = rosterName(groupId, name);
  if (!group || !listed || group.me === listed) return;
  rememberGroup({ ...group, me: listed });
}

/**
 * A window of names, to touch one. Answers it, or '' when the window is left.
 * With `fresh` (a first name, maybe empty), whoever is not in the list can
 * write theirs instead: the answer is then { name, fresh: true }.
 */
function chooseName(names, title, hint, fresh) {
  return new Promise((resolve) => {
    const dialog = makeDialog();
    let chosen = '';
    const asking = typeof fresh === 'string';
    dialog.innerHTML = `
      <div class="stack">
        <h2>${escapeHtml(title)}</h2>
        <p class="muted small">${escapeHtml(hint)}</p>
        <div class="row row--chips">
          ${names.map((name) => `<button type="button" class="chip" data-who="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('')}
        </div>
        ${asking ? `
          <form class="stack stack--tight" data-who-new>
            <label class="small" for="who-new">${escapeHtml(t('roster.notInList'))}</label>
            <div class="row">
              <input id="who-new" type="text" maxlength="24" autocomplete="given-name" value="${escapeHtml(fresh)}"
                     placeholder="${escapeHtml(t('roster.myName'))}">
              <button type="submit" class="button">${escapeHtml(t('roster.askAs'))}</button>
            </div>
            <p class="muted small">${escapeHtml(t('roster.newHint'))}</p>
          </form>` : ''}
        <div class="row">
          <button type="button" class="button button--ghost" data-who-cancel>${escapeHtml(t('action.cancel'))}</button>
        </div>
      </div>`;
    dialog.querySelectorAll('[data-who]').forEach((chip) => {
      chip.addEventListener('click', () => {
        chosen = chip.dataset.who;
        dialog.close();
      });
    });
    dialog.querySelector('[data-who-new]')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = dialog.querySelector('#who-new');
      const name = input.value.trim();
      if (!name) return input.focus();
      // Written as the list writes it: that name, not a new one.
      const listed = names.find((one) => one.toLowerCase() === name.toLowerCase());
      chosen = listed || { name, fresh: true };
      dialog.close();
    });
    dialog.querySelector('[data-who-cancel]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => resolve(chosen));
    dialog.showModal();
  });
}

/**
 * « Qui êtes-vous dans ce groupe ? » — the group's names, to touch one. Kept
 * for the group; answers the name, or '' when the window is left.
 */
export async function askWhoIn(groupId) {
  const group = groups().find((held) => held.id === groupId);
  const roster = rosterOf(groupId);
  if (!group || !roster.length) return '';
  const chosen = await chooseName(roster, t('roster.whoTitle', { name: group.name }), t('roster.whoHint'));
  if (chosen) setMyNameIn(groupId, chosen);
  return chosen;
}

/**
 * Knock at a group's door as `me`. Where the group fixes its first names and
 * `me` is none of them, they are shown, to touch one, and the knock is made
 * again as that one. Answers as remote.ask() does, with `me`: who knocked —
 * and { status: 'who' } when no name was chosen. Throws when out of reach.
 */
export async function knockAs(name, code, me) {
  const answer = await state.remote.ask(name, code, me, deviceLabel());
  if (answer.status !== 'who') return { ...answer, me };
  const chosen = await chooseName(answer.people, t('roster.whoTitle', { name }), t('roster.whoHint'), me || '');
  if (!chosen) return { status: 'who', me };
  if (typeof chosen === 'object') {
    return { ...(await state.remote.ask(name, code, chosen.name, deviceLabel(), true)), me: chosen.name };
  }
  return { ...(await state.remote.ask(name, code, chosen, deviceLabel())), me: chosen };
}

/**
 * The names written in a group's documents that its list does not have:
 * each is to be merged into a name of the list, or added to it.
 */
export function offRoster(groupId, names) {
  if (!rosterOf(groupId).length) return [];
  const seen = new Set();
  const out = [];
  for (const name of names) {
    const key = sameName(name);
    if (!key || seen.has(key) || rosterName(groupId, name)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** The groups by name, so the pastilles keep their order from render to render. */
export function groupsByName() {
  return [...groups()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/**
 * Which group the three tabs are showing, '' for all of them.
 *
 * Kept in the preferences rather than in memory: looking at one group means
 * looking at its lists *and* its polls *and* its games, so the choice has to
 * survive a tab change and a reload. A filter left on a group this device has
 * since left means nothing any more, and falls back to all of them.
 */
/**
 * The pastille for what is in none of this device's groups: kept to oneself,
 * sent by link only, or from a group this device is not in. Under "Tous" it
 * is mixed in with everything else; here it is on its own, said as such.
 */
export const OUTSIDE_GROUPS = 'outside';

export function outsideGroups(document_) {
  return !groups().some((group) => inGroup(document_, group.id));
}

export function groupFilter() {
  const wanted = state.prefs.groupFilter || '';
  if (wanted === OUTSIDE_GROUPS) return groups().length ? wanted : '';
  return groups().some((group) => group.id === wanted) ? wanted : '';
}

export function setGroupFilter(id) {
  state.prefs = { ...state.prefs, groupFilter: id || '' };
  savePrefs(state.prefs);
}

/** The documents a tab shows, once the chosen group has had its say. */
export function shownDocs(documents) {
  const wanted = groupFilter();
  if (wanted === OUTSIDE_GROUPS) return documents.filter(outsideGroups);
  return wanted ? documents.filter((document_) => inGroup(document_, wanted)) : documents;
}

/**
 * What the chosen group is keeping out of sight, when it is keeping anything.
 *
 * A filter that empties a tab tells the same story as having nothing: the page
 * reads "no polls yet" while the polls are right there, one chip away. Worse
 * for what was never shared — it belongs to no group, so *every* group hides
 * it. So wherever the filter can empty a screen, it says how much it is
 * holding back, and offers to stop.
 */
export function hiddenByGroupHtml(all) {
  const wanted = groupFilter();
  if (!wanted) return '';
  const hidden = all.length - shownDocs(all).length;
  if (hidden <= 0) return '';
  return `
    <p class="muted small">
      ${escapeHtml(t('filter.hidden', { count: hidden }))}
      <button type="button" class="button button--small button--ghost" data-group-filter="">
        ${escapeHtml(t('filter.all'))}
      </button>
    </p>`;
}

/**
 * The group a device sends its new things to on its own, when it was asked to.
 * Only when there is exactly one: with several, the app asks each time rather
 * than choosing for you.
 */
function autoGroup() {
  if (!state.prefs.autoShare || !state.remote) return null;
  const held = groups();
  return held.length === 1 ? held[0] : null;
}

/**
 * The group a new thing goes into: the one being looked at, or the only one
 * this device sends to on its own.
 *
 * Looking at Mifa and writing a list means writing a list for Mifa. Choosing
 * the group again, in a dialog, for something that was made inside that very
 * filter, is a question whose answer is already on the screen — and one that,
 * unasked, left the list in no group at all.
 */
function groupForNew() {
  const chosen = groupFilter();
  if (chosen) return groups().find((group) => group.id === chosen) || null;
  return autoGroup();
}

export function resetGroupChoice() {
  state.newGroupChoice = { touched: false, id: null };
  state.newEventLink = null;
}

/** The group chip that says where an event's documents belong. */
function chipOfEvent(poll) {
  return poll.linkOnly ? LINK_ONLY : poll.groupId || '';
}

/**
 * The event a new thing will be made for — dropped when the group chosen since
 * is not the event's: what is made for an event lives where the event does.
 */
export function linkedEvent() {
  const poll = state.newEventLink ? state.polls.find((one) => one.id === state.newEventLink) : null;
  if (!poll) return null;
  if (state.remote && groups().length && state.newGroupChoice.touched && state.newGroupChoice.id !== chipOfEvent(poll)) {
    state.newEventLink = null;
    return null;
  }
  return poll;
}

/**
 * Make the next new thing part of an event: its group chosen to match. From
 * the event's own page, and from the event chips of a form.
 */
export function chooseEvent(poll) {
  state.newEventLink = poll?.id || null;
  if (poll && state.remote && groups().length) state.newGroupChoice = { touched: true, id: chipOfEvent(poll) };
}

/** The group a new thing goes into, chip or no chip. */
/** The chip that means "only those who get the link". */
export const LINK_ONLY = '@lien';

/**
 * Where a new thing lands: a group, nowhere, or "link only".
 *
 * Link only still needs a group behind it. Creating anything in the database
 * takes a group's key — that is what keeps strangers from filling it — and the
 * key that created a thing is the one that may delete it. So a link-only thing
 * is written with a key of this device's, and the database is told the group
 * must not list it: not in its tabs, not in its calendar. Which group lends
 * the key matters to nobody but the one deleting, so it is the one being
 * looked at, or the first by name.
 */
export function destinationForNew() {
  const held = groups();
  if (!state.remote || !held.length) return { group: null, linkOnly: false };
  if (state.newGroupChoice.touched) {
    if (state.newGroupChoice.id === LINK_ONLY) {
      return { group: groupForNew() || groupsByName()[0], linkOnly: true };
    }
    const group = state.newGroupChoice.id ? held.find((item) => item.id === state.newGroupChoice.id) || null : null;
    return { group, linkOnly: false };
  }
  // Nobody has touched anything: the group being looked at, the only one there
  // is, or — with several and none chosen — none, said plainly on the form.
  return { group: groupForNew() || (held.length === 1 ? held[0] : null), linkOnly: false };
}

/** What a new document carries about where it went, and which event it is for. */
export function landing(document_, { forEvent = true } = {}) {
  const { group, linkOnly } = destinationForNew();
  const event = forEvent ? linkedEvent() : null;
  return {
    ...document_,
    shared: Boolean(group),
    groupId: group?.id || null,
    ...(linkOnly ? { linkOnly: true } : {}),
    ...(event ? { parent: event.id } : {}),
  };
}

/**
 * The chips that say where it will land, and change it — the group, then the
 * event it is for, when there are events coming. Picking an event picks its
 * group too.
 */
export function willBeInHtml({ events = true } = {}) {
  return `${groupChoiceHtml()}${events ? eventChoiceHtml() : ''}`;
}

/**
 * The names a new document may take its people from — those of the group it
 * is about to land in, when that group fixes them — or [] for any name.
 */
export function rosterForNew() {
  const { group, linkOnly } = destinationForNew();
  return group && !linkOnly ? rosterOf(group.id) : [];
}

/**
 * The people of a new document: those written, or — where the group fixes its
 * names — those of them the list has, as it writes them and in its order. The
 * device's own name stands for whoever it is in that group.
 */
export function peopleForNew(names) {
  const roster = rosterForNew();
  if (!roster.length) return names;
  const { group } = destinationForNew();
  const me = sameName(myName());
  const mine = sameName(myNameIn(group.id));
  const keys = new Set(names.map(sameName).filter(Boolean).map((key) => (key === me && mine ? mine : key)));
  return roster.filter((name) => keys.has(sameName(name)));
}

/**
 * The people of a new document, where its group fixes its first names: the
 * list, to tick — nothing to type, so nothing to mistype. '' elsewhere: the
 * form keeps its fields.
 */
export function rosterPickHtml(names, hint) {
  const roster = rosterForNew();
  if (!roster.length) return '';
  const { group } = destinationForNew();
  const on = new Set(peopleForNew(names).map(sameName));
  return `
    <div class="stack stack--tight" data-roster-pick>
      <span class="field-label">${escapeHtml(hint)}</span>
      <div class="row row--chips" role="group" aria-label="${escapeHtml(t('roster.title'))}">
        ${roster
          .map((name) => `
            <button type="button" class="chip ${on.has(sameName(name)) ? 'chip--on' : ''}"
                    data-roster-name="${escapeHtml(name)}" aria-pressed="${on.has(sameName(name)) ? 'true' : 'false'}">
              ${escapeHtml(name)}
            </button>`)
          .join('')}
      </div>
      <div class="row">
        <button type="button" class="button button--small button--ghost" data-roster-all>${escapeHtml(t('roster.everyone'))}</button>
      </div>
      <p class="muted small">${escapeHtml(t('roster.formHint', { name: group.name }))}</p>
    </div>`;
}

/**
 * Who a new document is between: the group's list to tick where it fixes its
 * first names, else fields to fill in, with names already met as chips.
 */
export function peopleFieldsHtml(names, hint, suggestions) {
  return rosterPickHtml(names, hint) || `
    <div class="stack stack--tight">
      <span class="field-label">${escapeHtml(hint)}</span>
      ${names
        .map(
          (name, index) => `
            <input type="text" data-person-index="${index}" value="${escapeHtml(name)}"
                   placeholder="${escapeHtml(t('lists.person', { n: index + 1 }))}"
                   aria-label="${escapeHtml(t('lists.person', { n: index + 1 }))}" />`,
        )
        .join('')}
      <div class="row">
        <button type="button" class="button button--small" id="add-person">+ ${escapeHtml(t('lists.addPerson'))}</button>
        ${
          names.length > 1
            ? `<button type="button" class="button button--small button--ghost" id="drop-person">− ${escapeHtml(t('lists.dropPerson'))}</button>`
            : ''
        }
      </div>
      ${
        suggestions.length
          ? `<div class="row">${suggestions
              .map((name) => `<button type="button" class="chip" data-suggest="${escapeHtml(name)}">${escapeHtml(name)}</button>`)
              .join('')}</div>`
          : ''
      }
    </div>`;
}

/**
 * Make the ticked list work: `read()` gives the form's names, `write(names)`
 * keeps them. A group or an event chosen above in the form may change
 * whose list this is: the form is then told (« rosterchange ») and redraws.
 */
export function bindRosterPick(root, read, write) {
  const mark = () => {
    const on = new Set(peopleForNew(read()).map(sameName));
    root.querySelectorAll('[data-roster-name]').forEach((chip) => {
      const lit = on.has(sameName(chip.dataset.rosterName));
      chip.classList.toggle('chip--on', lit);
      chip.setAttribute('aria-pressed', lit ? 'true' : 'false');
    });
  };
  root.querySelectorAll('[data-roster-name]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = sameName(chip.dataset.rosterName);
      const held = peopleForNew(read());
      write(held.some((name) => sameName(name) === key)
        ? held.filter((name) => sameName(name) !== key)
        : [...held, chip.dataset.rosterName]);
      mark();
    });
  });
  root.querySelector('[data-roster-all]')?.addEventListener('click', () => {
    const all = rosterForNew();
    write(peopleForNew(read()).length === all.length ? [] : [...all]);
    mark();
  });
}

function groupChoiceHtml() {
  const held = groups();
  if (!state.remote || !held.length) return '';
  const { group, linkOnly } = destinationForNew();
  const on = linkOnly ? LINK_ONLY : group?.id || '';
  const chip = (id, label) => `
    <button type="button" class="chip ${on === id ? 'chip--on' : ''}"
            data-new-group="${escapeHtml(id)}" aria-pressed="${on === id ? 'true' : 'false'}">
      ${escapeHtml(label)}
    </button>`;
  const note = linkOnly ? t('groups.linkOnlyHint') : group ? '' : t('groups.willBeInNone');
  return `
    <div class="stack stack--tight">
      <span class="field-label">${escapeHtml(t('groups.willGoIn'))}</span>
      <div class="row row--chips" role="group" aria-label="${escapeHtml(t('groups.willGoIn'))}">
        ${groupsByName().map((item) => chip(item.id, item.name)).join('')}
        ${chip(LINK_ONLY, t('groups.linkOnly'))}
        ${chip('', t('groups.keepToMyself'))}
      </div>
      ${note ? `<p class="muted small">${escapeHtml(note)}</p>` : ''}
    </div>`;
}

function eventChoiceHtml() {
  const linked = linkedEvent();
  const coming = upcomingEvents(state.polls).slice(0, 6);
  if (linked && !coming.includes(linked)) coming.unshift(linked);
  if (!coming.length) return '';
  const on = linked?.id || '';
  const chip = (id, label) => `
    <button type="button" class="chip ${on === id ? 'chip--on' : ''}"
            data-new-event="${escapeHtml(id)}" aria-pressed="${on === id ? 'true' : 'false'}">
      ${escapeHtml(label)}
    </button>`;
  return `
    <div class="stack stack--tight">
      <span class="field-label">${escapeHtml(t('event.forWhich'))}</span>
      <div class="row row--chips" role="group" aria-label="${escapeHtml(t('event.forWhich'))}">
        ${chip('', t('event.none'))}
        ${coming.map((poll) => chip(poll.id, `${eventName(poll) || poll.question} · ${formatDay(poll.date)}`)).join('')}
      </div>
    </div>`;
}

/**
 * The event chips, on whichever form shows them. They change nothing typed,
 * so they redraw nothing: the chips — the event's, and the group's it brings
 * along — are updated where they are.
 */
export function bindEventChips(root) {
  root.querySelectorAll('[data-new-event]').forEach((node) => {
    node.addEventListener('click', () => {
      const poll = state.polls.find((one) => one.id === node.dataset.newEvent) || null;
      const before = rosterForNew().join('\n');
      chooseEvent(poll);
      const form = node.closest('form') || root;
      // The event brought its group along, and that group's first names: the
      // form redraws its people (it keeps what was typed first).
      if (rosterForNew().join('\n') !== before) {
        form.dispatchEvent(new CustomEvent('rosterchange'));
        return;
      }
      const mark = (selector, value) => form.querySelectorAll(selector).forEach((other) => {
        const on = other.dataset[selector === '[data-new-event]' ? 'newEvent' : 'newGroup'] === value;
        other.classList.toggle('chip--on', on);
        other.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      mark('[data-new-event]', poll?.id || '');
      if (poll && state.newGroupChoice.touched) mark('[data-new-group]', state.newGroupChoice.id || '');
    });
  });
}

/** The group a document belongs to, when it belongs to one this device knows. */
function groupOf(document_) {
  return document_?.groupId ? groups().find((group) => group.id === document_.groupId) || null : null;
}

/**
 * Which group a thing is in, said on the thing itself — and the way to put it
 * in one.
 *
 * Until now the only way to attach a list or a poll to a group was the Share
 * button, which reads as "give me a link", not as "put this in Mifa". With a
 * single group the app did it silently and nobody had to know; with two, it
 * stopped doing it and still nobody was told. So a document sat in no group,
 * invisible to everyone else and hidden by every filter, with nothing on the
 * page to say so or to fix it.
 */
export function inGroupHtml(document_) {
  if (!state.remote || !groups().length) return '';
  if (document_.linkOnly) {
    // No group to name, and none to put it in: the database fixed that at
    // its first write. What it is, and how it travels, is all there is to say.
    return `
      <div class="row row--tight">
        <span class="muted small">${escapeHtml(t('groups.inLinkOnly'))}</span>
      </div>`;
  }
  const group = groupOf(document_);
  return `
    <div class="row row--tight">
      <span class="muted small">
        ${escapeHtml(group ? t('groups.inGroup', { name: group.name }) : t('groups.inNone'))}
      </span>
      ${
        group
          ? groups().length > 1
            ? `<button type="button" class="button button--small button--ghost" data-copy-to-group="${escapeHtml(document_.id)}">
                 ${escapeHtml(t('groups.copyTo'))}
               </button>`
            : ''
          : `<button type="button" class="button button--small" data-put-in-group="${escapeHtml(document_.id)}">
               ${escapeHtml(t('groups.putIn'))}
             </button>`
      }
    </div>`;
}

/**
 * Put a document in a group, whichever kind it is. The document travels from
 * here on, and stops being hidden by the group pastilles.
 */
export async function putInGroup(id) {
  const poll = getPoll(id);
  const list = getList(id);
  const game = getGame(id);
  const spend = getSpend(id);
  const board = getBoard(id);
  const document_ = poll || list || game || spend || board;
  if (!document_ || !state.remote) return;

  const group = await askGroup();
  if (!group) {
    render();
    return;
  }

  const next = { ...document_, shared: true, groupId: group.id, updatedAt: Date.now() };
  try {
    await state.remote.put(next, group.key, organiserSecret(next.id));
  } catch (error) {
    // Not in the group: nothing here changed, and nothing waits to go up.
    if (wasDeleted(error)) dropDeleted(next.id);
    else flash(t('share.notSent'), 'error');
    render();
    return;
  }

  flash(t('groups.putInDone', { name: group.name }));
  if (poll) replacePoll(next);
  else if (list) replaceList(next);
  else if (spend) replaceSpend(next);
  else if (board) replaceBoard(next);
  else replaceGame(next);
}

/**
 * Delete a whole document from its tab, whichever kind it is — what sliding
 * its card left leads to. Asked first, as on its own page: a list or an
 * account is usually everyone's, and deleting it deletes it for them too.
 */
/**
 * Delete a document from the database before this device lets go of it. The
 * database may refuse — a poll someone else organises, a group whose key this
 * device does not hold, no connection —, and a copy dropped here while the
 * database keeps it would still open from its link. So: refused, nothing is
 * dropped, and the reason is said. True when it is gone (or never was there).
 */
export async function removeEverywhere(document_) {
  // Never shared, never in the database: nothing to ask it.
  if (!state.remote || !document_.shared) return true;
  try {
    await state.remote.remove(document_.id, keyFor(document_), organiserSecret(document_.id));
    return true;
  } catch (error) {
    const said = String(error?.detail || error?.message || '');
    flash(t(/organisateur/.test(said) ? 'delete.notOrganiser' : /cle de groupe/.test(said) ? 'delete.noKey' : 'delete.offline'), 'error');
    render();
    return false;
  }
}

export async function deleteDocument(id) {
  const poll = getPoll(id);
  const list = getList(id);
  const spend = getSpend(id);
  const board = getBoard(id);
  const game = getGame(id);
  const document_ = poll || list || spend || board || game;
  if (!document_) return;
  const question = poll
    ? 'polls.confirmDelete'
    : list
      ? 'lists.confirmDelete'
      : spend
        ? 'spends.confirmDelete'
        : board
          ? 'ideas.confirmDelete'
          : 'game.confirmDeleteGame';
  if (!(await ask(t(question), { confirmLabel: t('action.delete'), danger: true }))) {
    render();
    return;
  }
  if (!(await removeEverywhere(document_))) return;

  if (poll) {
    state.polls = state.polls.filter((item) => item.id !== id);
    savePolls(state.polls);
  } else if (list) {
    state.lists = state.lists.filter((item) => item.id !== id);
    saveLists(state.lists);
  } else if (spend) {
    state.spends = state.spends.filter((item) => item.id !== id);
    saveSpends(state.spends);
  } else if (board) {
    state.boards = state.boards.filter((item) => item.id !== id);
    saveBoards(state.boards);
  } else {
    state.games = state.games.filter((item) => item.id !== id);
    saveGames(state.games);
  }
  if (state.store) void state.store.remove(id);
  flash(t('swipe.deleted', { name: documentTitle(document_) }));
  // On the page of what was just deleted, there is nothing left to show.
  if (location.hash.endsWith(`/${id}`)) navigate('#/');
  else render();
}

/** The cards of a tab slide left to be deleted. */
export function bindDocSwipes() {
  bindSwipes('doc', (id) => void deleteDocument(id));
}

/**
 * Copy a thing into another group.
 *
 * A copy and not a move, and deliberately so: what is shared travels by its
 * own identifier, and the database fixes a document's group when it is first
 * written — a later write never moves it. Worse, a move that only happened
 * here would be undone by anyone else's device, which still holds the thing
 * under the old group and would write it back there at their next change. A
 * copy owes nothing to the old group: a new identifier, a new row, and the
 * original left exactly where it was.
 */
export async function copyToGroup(id) {
  const poll = getPoll(id);
  const list = getList(id);
  const game = getGame(id);
  const spend = getSpend(id);
  const board = getBoard(id);
  const document_ = poll || list || game || spend || board;
  if (!document_ || !state.remote) return;

  const group = await askGroup({ title: t('groups.copyWhere'), except: document_.groupId, always: true });
  if (!group) {
    render();
    return;
  }

  const now = Date.now();
  const fresh = {
    ...document_,
    id: uid(document_.id.split('_')[0] || 'id'),
    shared: true,
    groupId: group.id,
    // Copied into a group, it is the group's: a link-only original makes a
    // copy the group can see, which is the point of copying it there.
    linkOnly: false,
    // What it hung from stays in the other group, with the original.
    event: null,
    parent: null,
    // Nor what it was linked to: all of that stays with the original.
    links: [],
    // A copy is its own thing from here on: it is new to the group receiving
    // it, whatever age the original had reached.
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
  };
  // A copied poll is a new poll, and whoever copies it organises it.
  const copy = poll ? organise(fresh) : fresh;

  try {
    await state.remote.put(copy, group.key, organiserSecret(copy.id));
  } catch {
    flash(t('share.notSent'), 'error');
    render();
    return;
  }

  flash(t('groups.copiedTo', { name: group.name }));
  if (poll) {
    state.polls = [...state.polls, copy];
    persistPoll(copy);
    navigate(`#/poll/${copy.id}`);
  } else if (list) {
    state.lists = [...state.lists, copy];
    persistList(copy);
    navigate(`#/list/${copy.id}`);
  } else if (spend) {
    state.spends = [...state.spends, copy];
    persistSpend(copy);
    navigate(`#/spend/${copy.id}`);
  } else if (board) {
    state.boards = [...state.boards, copy];
    persistBoard(copy);
    navigate(`#/idea/${copy.id}`);
  } else {
    state.games = [...state.games, copy];
    persist(copy);
    navigate(`#/game/${copy.id}`);
  }
}

/**
 * The organiser of a poll: the device that created it, holding a secret the
 * database knows only by its fingerprint.
 *
 * Everyone else — the other members of the group as much as a visitor from a
 * link — ticks their evenings and adds their own name, and that is all: the
 * day, the closing, the question, the choices, the list of people and the
 * poll itself are the organiser's. The screen hides what is not theirs, and
 * the database, told nothing it can check, keeps what the organiser set.
 *
 * The secret lives on this device only. A poll made before the organiser
 * existed has none, and stays open to all, as it always was.
 */
export function organiserSecret(id) {
  return state.prefs.organiser?.[id] || null;
}

/** The organiser's secrets for the polls this device still holds. */
export function heldOrganiserSecrets() {
  const held = state.prefs.organiser || {};
  return Object.fromEntries(state.polls.filter((poll) => held[poll.id]).map((poll) => [poll.id, held[poll.id]]));
}

/**
 * Take back the organiser's secrets from an export. Only well-formed ones, and
 * never over a secret already here: the one this device holds is the one the
 * database knows. Returns how many polls this device organises again.
 */
export function restoreOrganiserSecrets(found) {
  if (!found || typeof found !== 'object' || Array.isArray(found)) return 0;
  const held = { ...state.prefs.organiser };
  let restored = 0;
  for (const [id, secret] of Object.entries(found)) {
    if (typeof secret !== 'string' || !/^[0-9a-f]{16,128}$/.test(secret) || held[id]) continue;
    held[id] = secret;
    restored += 1;
  }
  if (restored) {
    state.prefs = { ...state.prefs, organiser: held };
    savePrefs(state.prefs);
  }
  return restored;
}

/**
 * A choice a guest adds stays theirs to take back — a slip of the thumb, an
 * idea dropped — and only theirs. Each one gets a secret of its own, kept on
 * this device; the choice carries only its fingerprint (`by`), which the
 * database checks the secret against before letting it go.
 */
export async function claimChoices(before, after) {
  const known = new Set(before.options.map((option) => option.id));
  const fresh = after.options.filter((option) => !known.has(option.id));
  if (!fresh.length || !globalThis.crypto?.subtle) return after;
  const secrets = { ...state.prefs.chooser };
  const marks = {};
  for (const option of fresh) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const secret = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
    secrets[option.id] = secret;
    marks[option.id] = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  state.prefs = { ...state.prefs, chooser: secrets };
  savePrefs(state.prefs);
  return { ...after, options: after.options.map((option) => (marks[option.id] ? { ...option, by: marks[option.id] } : option)) };
}

/** Whether this device added that choice, and may take it back. */
export function ownsChoice(option) {
  return Boolean(option?.by && state.prefs.chooser?.[option.id]);
}

/** The secrets proving the choices this poll dropped were this device's own. */
export function choiceUnlocks(poll) {
  const held = state.prefs.chooser || {};
  return Object.fromEntries(Object.keys(poll.removed || {}).filter((id) => held[id]).map((id) => [id, held[id]]));
}

export function isOrganiser(poll) {
  return !poll?.owned || Boolean(organiserSecret(poll.id));
}

/** Make this device the organiser of a new poll: a secret, kept here. */
export function organise(poll) {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const secret = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  state.prefs = { ...state.prefs, organiser: { ...state.prefs.organiser, [poll.id]: secret } };
  savePrefs(state.prefs);
  return { ...poll, owned: true };
}

/** The key a document was shared with, or the only group's, or none. */
export function keyFor(document_) {
  const held = groups();
  if (document_?.groupId) {
    const group = held.find((item) => item.id === document_.groupId);
    if (group) return group.key;
  }
  return held.length === 1 ? held[0].key : null;
}

/**
 * Which group to share this in. Answers straight away when there is only one
 * — the usual case — and asks when there are several.
 */
export async function askGroup({ title = null, except = null, keepToMyself = false, always = false } = {}) {
  const held = groups().filter((group) => group.id !== except);
  if (!held.length) return null;
  // One group and nothing to weigh it against: asking would be a question with
  // a single answer. With "keep it to myself" on the table there are two — and
  // an action worth a second look asks whatever the count.
  if (held.length === 1 && !keepToMyself && !always) return held[0];

  return new Promise((resolve) => {
    const dialog = makeDialog('dialog dialog--ask');
    dialog.innerHTML = `
      <div class="stack">
        <h2>${escapeHtml(title || t('groups.which'))}</h2>
        <div class="stack stack--tight">
          ${held
            .map(
              (group) => `<button type="button" class="button button--block" data-group="${escapeHtml(group.id)}">${escapeHtml(group.name)}</button>`,
            )
            .join('')}
        </div>
        ${
          keepToMyself
            ? `<button type="button" class="button button--block button--ghost" id="group-none">
                 ${escapeHtml(t('groups.keepToMyself'))}
               </button>
               <p class="muted small">${escapeHtml(t('groups.keepToMyselfHint'))}</p>`
            : ''
        }
        <div class="row">
          <button type="button" class="button" id="group-cancel">${escapeHtml(t('action.cancel'))}</button>
        </div>
      </div>`;

    let answered = false;
    const done = (group) => {
      if (answered) return;
      answered = true;
      resolve(group);
      dialog.close();
    };
    dialog.addEventListener('close', () => done(null));
    dialog.querySelector('#group-cancel').addEventListener('click', () => done(null));
    dialog.querySelector('#group-none')?.addEventListener('click', () => done(null));
    dialog.querySelectorAll('[data-group]').forEach((button) => {
      button.addEventListener('click', () => done(held.find((group) => group.id === button.dataset.group)));
    });
    dialog.showModal();
  });
}

/**
 * Share a document for the first time: pick the group, send it, and remember
 * which group it went to. Returns the shared document, or null when there was
 * no group to share it in or the database refused.
 */
export async function startSharing(document_) {
  if (document_.shared) return document_;
  const group = await askGroup();
  if (!group) {
    flash(t('groups.needOne'), 'error');
    render();
    return null;
  }

  const shared = { ...document_, shared: true, groupId: group.id, updatedAt: Date.now() };
  try {
    await state.remote.put(shared, group.key, organiserSecret(shared.id));
  } catch (error) {
    flash(remoteReason(error), 'error');
    render();
    return null;
  }
  return shared;
}

/** Long enough for any first name, short enough to leave room on a key's label. */
export const NAME_KEPT = 24;

/**
 * Who is holding this device — a first name, nothing more.
 *
 * It is asked once, when joining a group, because that is the moment it is
 * actually wanted: the group needs to know who has just come in, and the
 * person is going to type their name into the first list anyway.
 *
 * Where it goes: the label on this device's key, so the group can tell whose
 * device is whose — and, like any name typed into a list, into that list,
 * which travels to the group when the list is shared. Nowhere else.
 */
/**
 * What to tell Claude so it answers « une liste pour la raclette » with a link
 * that opens this app's form already filled in (see prefill.js): the forms'
 * addresses, on this very copy of the app, and who « moi » is.
 */
function openClaudeGuide() {
  const me = myName();
  showCopyDialog({
    title: t('claude.title'),
    hint: t('claude.hint'),
    text: t('claude.guide', { link: appLink(), me: me || t('claude.noName') }),
  });
}

export function myName() {
  const value = state.prefs.me;
  return typeof value === 'string' ? value.trim().slice(0, NAME_KEPT) : '';
}

export function setMyName(name) {
  const clean = String(name || '').trim().slice(0, NAME_KEPT);
  if (clean === myName()) return clean;
  state.prefs = { ...state.prefs, me: clean };
  savePrefs(state.prefs);
  // A name given just now — on joining a group, most of the time — belongs in
  // the forms that are still empty, without waiting for the app to be reopened.
  offerMeInForms();
  return clean;
}

/**
 * Offer me as the first person of each form that is currently empty. Called
 * when the app starts and each time a form is emptied after creating
 * something — never on a redraw, so a name deleted by hand stays deleted.
 */
export function offerMeInForms() {
  state.newListPeople = withMeFirst(state.newListPeople, myName());
  state.newPollPeople = withMeFirst(state.newPollPeople, myName());
  state.newEventPeople = withMeFirst(state.newEventPeople, myName());
  state.newSpendPeople = withMeFirst(state.newSpendPeople, myName());
  // Games are left to newGameView: only there is it known whether this preset
  // is played by people or by teams.
  state.newGameTouched = false;
}

/**
 * Where this device is, and when it knocked — enough to tell one line from
 * another in the group's list of devices. The first name is *not* in here: it
 * travels beside it, and the database puts the two together, so a line reads
 * "Alice · écran d'accueil · 20 sept. 2026" and never "Alice · Alice · …".
 */
/**
 * The warning to show someone reading this inside Messenger, Instagram or the
 * like: what they do here stays here. It is the most likely way to arrive, since
 * the invitation travels by message — and the least durable place to land.
 */
export function inAppWarningHtml() {
  const app = inAppBrowser(navigator.userAgent);
  if (!app) return '';
  return `
    <p class="banner banner--warn">
      ${escapeHtml(t('browser.inApp', { app }))}
      <button type="button" class="button button--small" id="copy-here">
        ${escapeHtml(t('browser.copyLink'))}
      </button>
    </p>`;
}

export function bindInAppWarning() {
  view.querySelector('#copy-here')?.addEventListener('click', () => {
    showCopyDialog({
      title: t('browser.copyTitle'),
      hint: t('browser.copyHint'),
      text: location.href,
    });
  });
}

/** Whether this is the app added to a home screen rather than a browser tab. */
export function onHomeScreen() {
  return Boolean(matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone);
}

export function deviceLabel() {
  const standalone = onHomeScreen();
  const where = standalone ? t('groups.onHomeScreen') : t('groups.inBrowser');
  return `${where} · ${formatDate(Date.now())}`;
}

/**
 * Take in a key: the database says which group it opens, or refuses it. This is
 * the very first device of a group — the one nobody can invite, which starts
 * from the key the SQL editor printed.
 */
export async function joinGroup(key) {
  const clean = String(key || '').trim();
  if (!clean || !state.remote) return null;
  const group = await state.remote.groupOf(clean);
  if (!group) return null;
  rememberGroup({
    id: group.id, name: group.name, key: clean, admits: Boolean(group.admits),
    accounts: Boolean(group.accounts), linked: Boolean(group.linked), channel: liveChannel(group),
    people: fixedPeople(group),
  });
  return group;
}

/**
 * Check every group this device believes it is in.
 *
 * A key can be cut off from the other side — a phone lost, someone who left.
 * Without this the group would sit in the list for ever, refusing everything
 * with no explanation. Asked once, on opening the app.
 */
export async function verifyGroups() {
  if (!state.remote) return false;
  let learnt = false;
  for (const group of groups()) {
    let found = null;
    try {
      found = await state.remote.groupOf(group.key);
    } catch {
      continue; // No answer is not an answer: the group stays.
    }
    if (!found) {
      forgetGroup(group.id);
      flash(t('gate.cutMe', { name: group.name }), 'error');
      learnt = true;
      continue;
    }
    if (found.name !== group.name || Boolean(found.admits) !== group.admits
        || Boolean(found.accounts) !== Boolean(group.accounts) || Boolean(found.linked) !== Boolean(group.linked)
        || liveChannel(found) !== (group.channel || '')
        || fixedPeople(found).join('\n') !== rosterOf(group.id).join('\n')
        || (!group.me && found.who)) {
      rememberGroup({
        ...group, name: found.name || group.name, admits: Boolean(found.admits),
        accounts: Boolean(found.accounts), linked: Boolean(found.linked), channel: liveChannel(found),
        people: fixedPeople(found), me: group.me || knownAs(found),
      });
      learnt = true;
    }
  }
  return learnt;
}

export function bindHome() {
  const search = view.querySelector('#search');
  search?.addEventListener('input', (event) => {
    state.search = event.target.value;
    const at = event.target.selectionStart;
    render();
    const again = view.querySelector('#search');
    if (again) {
      again.focus();
      try { again.setSelectionRange(at, at); } catch { /* not a text field */ }
    }
  });
}

/**
 * The data section, which belongs to the app rather than to any one tab: the
 * app's own link, what leaves the device and what comes back.
 */
export function bindData() {
  view.querySelector('#look-update')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const answer = await lookForUpdate();
    button.disabled = false;
    if (answer === 'coming') flash(t('data.updateComing'));
    else if (answer === 'current') flash(t('data.updateNone'));
    else flash(t('data.updateUnknown'), 'error');
    render();
  });

  view.querySelector('#share-app')?.addEventListener('click', openShareAppDialog);
  view.querySelector('#my-shares')?.addEventListener('click', openMySharesDialog);

  view.querySelector('#auto-share')?.addEventListener('change', (event) => {
    state.prefs = { ...state.prefs, autoShare: event.target.checked };
    savePrefs(state.prefs);
  });

  view.querySelector('#export')?.addEventListener('click', exportGames);
  view.querySelector('#import-paste')?.addEventListener('click', openPasteDialog);
  view.querySelector('#open-link')?.addEventListener('click', openLinkDialog);
  view.querySelector('#claude-guide')?.addEventListener('click', openClaudeGuide);

  const fileInput = view.querySelector('#import-file');
  view.querySelector('#import')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      importGames(await file.text());
    } catch {
      flash(t('home.importFailed'), 'error');
    }
    render();
  });
}
