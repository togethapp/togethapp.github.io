/**
 * Home, the groups tab and the settings: what is coming, what waits on me, the
 * groups this device is in and who knocks at them, and the app's own settings.
 *
 * Calls back into app.js and the other views only from inside functions.
 */

import { appVersion, flash, render, state, view } from './app.js';
import { isBusy } from './watch.js';
import {
  countsText, flashHtml, forEventText, gameCardHtml, groupChipsHtml, kindsHtml, backButtonHtml, faceHtml, kindMarkHtml, kindIconHtml,
} from './view-bits.js';
import { escapeHtml, everything, formatDate, gameTitle, whenText } from './format.js';
import { navigate, route } from './routes.js';
import { dayNow, groupCounts, inGroup, isActivity, isLive, isOver, peopleIn, personFile, topEventOf, upcomingEvents } from './dashboard.js';
import { getLanguage, t } from './i18n.js';
import { agendaFor, eventName } from './ics.js';
import { progress } from './lists.js';
import { readCode, readInvite } from './lock.js';
import { goers, isEvent, lastDay, seeksDay, tally } from './polls.js';
import { backTokenFrom, joinLink } from './remote.js';
import { gameStatus } from './scoring.js';
import { balances, showAmount, spendCurrency, spendTotal } from './spends.js';
import { sameName } from './stats.js';
import {
  account, accountHtml, accountNeededHtml, accountOfferHtml, accountToken, leaveWithAccount, syncAccount,
} from './view-account.js';
import { openActivityDialog, openActivityPicker, unblockedHtml } from './view-flows.js';
import { groupNewsCount, groupNewsHtml } from './view-news.js';
import { purchasesToWrite } from './flows.js';
import { distinctNames } from './people.js';
import { renameAcross } from './view-people.js';
import { ask, makeDialog, shareMessage, showCopyDialog } from './view-share.js';
import {
  bindData, bindInAppWarning, chooseEvent, destinationForNew, forgetGroup, groups, groupsByName, heldOrganiserSecrets, hiddenByGroupHtml, inAppWarningHtml, isOrganiser, joinGroup, knockAs, myNameFor, myNameIn, rosterOf, offRoster, setMyNameIn, askWhoIn, LINK_ONLY, myName, NAME_KEPT, onHomeScreen, rememberGroup, resetGroupChoice, setMyName, shownDocs,
} from './view-groups.js';
import { lots, remoteReason } from './view-lots.js';
import {
  catchUpWith, checkPending, forgetGate, forgetPending, gate, loadGate, pendings, refreshGroup, rememberPending,
} from './view-knock.js';
import { laterPart } from './later.js';
import { boardCardHtml } from './view-ideas.js';
import { installReminderHtml, phoneToInstall } from './view-install.js';
import { askInvitationShape, groupNamed, showCalendar, showMyLink, showsGate } from './view-join.js';
import { notifyHtml, notifySummary } from './view-notify.js';
import { listCardHtml, listTitle } from './view-lists.js';
import { languageHtml, languageSummary, lookHtml, lookSummary } from './view-look.js';
import { getPoll, heldCounts, pollCardHtml, pollTitle } from './view-polls.js';
import { eventCardHtml, money, myBalance, spendCardHtml, spendTitle } from './view-spends.js';

/* --------------------------------------------------------------- overview --- */

/**
 * The page the app opens on: what is going on, and what the app is made of.
 *
 * It holds what belongs to no one tab — the groups this device is in, the
 * data, the app's own link — and the few things actually in progress across
 * the three, so that opening the app answers "where were we" before it asks
 * anything.
 */
/**
 * What is coming: the days this group's polls settled on, and the lines that
 * are due on one, in the order they will happen.
 *
 * Built from the very same agendaFor() the .ics is built from, so what shows
 * here and what a subscribed calendar receives cannot drift apart. Overdue
 * lines come first: a day that has passed is the one thing worth looking at
 * before the ones that have not.
 */
function comingHtml() {
  const today = dayNow();
  // Events have their own section above; what is left is the lines given a day.
  const events = agendaFor({ lists: shownDocs(state.lists), polls: [] });
  // An event over several days is late only once its last day has gone.
  const ends = (event) => event.until || event.day;
  const late = events.filter((event) => ends(event) < today);
  const coming = events.filter((event) => ends(event) >= today);

  // Nothing dated on show: say so only when the group filter is what hides it.
  if (!events.length) return hiddenByGroupHtml(state.lists.filter((list) => isLive(list) && list.items.some((item) => item.due)));

  const shown = [...late.slice(-3), ...coming.slice(0, 8)];
  const hidden = events.length - shown.length;

  const row = (event) => {
    const overdue = ends(event) < today;
    const when = whenText({ date: event.day, until: event.until, at: event.at }, { long: true });
    return `
      <button type="button" class="game-card" data-goto="#/${event.kind === 'poll' ? 'poll' : 'list'}/${escapeHtml(event.docId)}">
        <span class="game-card__title">
          ${escapeHtml(event.summary)}
          ${overdue ? `<span class="pill pill--late">${escapeHtml(t('agenda.late'))}</span>` : ''}
        </span>
        <span class="game-card__meta">${escapeHtml(when)}${event.description ? ` · ${escapeHtml(event.description)}` : ''}</span>
      </button>`;
  };

  return `
    <div class="game-list">${shown.map(row).join('')}</div>
    ${hidden > 0 ? `<p class="muted small">${escapeHtml(t('agenda.more', { count: hidden }))}</p>` : ''}`;
}

/**
 * The events coming, on Home right under what waits for you: an event is what most of the rest is for —
 * the list of what to bring, the account, the polls, the ideas. Each card says
 * where those stand; the event's page holds them all. Polls still looking for
 * a day are counted, one tap from the agenda where they are decided.
 */
function eventsHtml() {
  const coming = upcomingEvents(shownDocs(state.polls));
  const deciding = shownDocs(state.polls).filter((poll) => isLive(poll) && !poll.date && !poll.closedAt && seeksDay(poll));
  const shown = coming.slice(0, 3);
  return `
    <section class="section">
      <div class="section__head">
        <h2>${escapeHtml(t('events.title'))}</h2>
        <button type="button" class="button button--small button--ghost" data-goto="#/agenda">${escapeHtml(t('events.seeAgenda'))}</button>
      </div>
      ${
        shown.length
          ? `<div class="game-list">${shown.map(eventCardHtml).join('')}</div>`
          : `<p class="muted small">${escapeHtml(t('events.noneHome'))}</p>`
      }
      ${coming.length > shown.length ? `<p class="muted small">${escapeHtml(t('events.more', { count: coming.length - shown.length }))}</p>` : ''}
      ${hiddenByGroupHtml(upcomingEvents(state.polls))}
      ${
        deciding.length
          ? `<button type="button" class="game-card" data-goto="#/agenda">
               <span class="game-card__title">${escapeHtml(t('polls.toDecide'))}</span>
               <span class="game-card__meta">${escapeHtml(t('events.deciding', { count: deciding.length }))}</span>
             </button>`
          : ''
      }
    </section>`;
}






/**
 * The rest of what is going on, a few of each kind — leaving out what "For
 * you" already shows, which is given as the addresses it opens.
 */
function pendingHtml(shown = new Set()) {
  const lines = [];
  const recent = (a, b) => b.updatedAt - a.updatedAt;
  const all = everything();
  const today = dayNow();
  // What is over is not going on any more, whatever was left undone in it.
  const notShown = (goto) => (document_) => !shown.has(`${goto}${document_.id}`) && !isOver(document_, all, today);

  const ongoing = shownDocs(state.games).filter((game) => isLive(game) && !gameStatus(game).finished)
    .filter(notShown('#/game/')).sort(recent);
  const open = shownDocs(state.lists).filter((list) => isLive(list) && progress(list).left > 0)
    .filter(notShown('#/list/')).sort(recent);
  const asked = shownDocs(state.polls).filter((poll) => isLive(poll) && !poll.closedAt)
    .filter(notShown('#/poll/')).sort(recent);
  const owing = shownDocs(state.spends).filter((spend) => isLive(spend) && balances(spend).some((row) => row.balance !== 0))
    .filter(notShown('#/spend/')).sort(recent);

  for (const list of open.slice(0, 3)) {
    const { left } = progress(list);
    lines.push({
      goto: `#/list/${list.id}`,
      title: listTitle(list),
      meta: t('lists.leftToDo', { count: left }) + forEventText(list),
    });
  }
  for (const poll of asked.slice(0, 3)) {
    const { answered } = tally(poll);
    lines.push({
      goto: `#/poll/${poll.id}`,
      title: pollTitle(poll),
      meta: t('polls.answered', { count: answered, total: poll.people.length }) + forEventText(poll),
    });
  }
  for (const spend of owing.slice(0, 3)) {
    const mine = myBalance(spend);
    lines.push({
      goto: `#/spend/${spend.id}`,
      title: spendTitle(spend),
      meta: (mine && mine.balance !== 0
        ? t(mine.balance > 0 ? 'spends.owedToMe' : 'spends.iOwe', { amount: money(Math.abs(mine.balance), spend) })
        : t('spends.total', { amount: money(spendTotal(spend), spend) })) + forEventText(spend),
    });
  }
  for (const game of ongoing.slice(0, 3)) {
    lines.push({
      goto: `#/game/${game.id}`,
      title: gameTitle(game),
      meta: t('home.rounds', { count: game.rounds.length }) + forEventText(game),
    });
  }

  if (!lines.length) {
    return shown.size ? '' : `<p class="muted small">${escapeHtml(t('overview.nothing'))}</p>`;
  }
  return `<div class="game-list">${lines
    .map(
      (line) => `
        <button type="button" class="game-card${kindMarkHtml(line.goto) ? ' game-card--marked' : ''}" data-goto="${escapeHtml(line.goto)}">
          ${kindMarkHtml(line.goto)}
          <span class="game-card__title">${escapeHtml(line.title)}</span>
          <span class="game-card__meta">${escapeHtml(line.meta)}</span>
        </button>`,
    )
    .join('')}</div>`;
}

/**
 * What the gatekeeper of a group sees: the people knocking, each with the first
 * name they gave, and one tap to let them in or turn them away.
 */
function requestsHtml(group) {
  const rows = gate().requests[group.id];
  if (!rows) return `<p class="muted small">${escapeHtml(t('gate.loading'))}</p>`;
  if (!rows.length) return `<p class="muted small">${escapeHtml(t('gate.nobody'))}</p>`;

  return `<div class="stack stack--tight">${rows
    .map(
      (row) => `
        <div class="knock">
          <div>
            <strong>${escapeHtml(row.name || t('gate.someone'))}</strong>
            <span class="muted small">${escapeHtml(row.label || '')}</span>
          </div>
          <div class="row row--tight">
            <button type="button" class="button button--small button--primary"
                    data-admit="${escapeHtml(group.id)}" data-request="${escapeHtml(row.id)}">
              ${escapeHtml(t('gate.admit'))}
            </button>
            <button type="button" class="button button--small button--ghost"
                    data-refuse="${escapeHtml(group.id)}" data-request="${escapeHtml(row.id)}">
              ${escapeHtml(t('gate.refuse'))}
            </button>
          </div>
        </div>`,
    )
    .join('')}</div>`;
}

/** Who is in the group, device by device, and the one tap that cuts one off. */
function devicesHtml(group) {
  const rows = gate().devices[group.id];
  if (!rows) return `<p class="muted small">${escapeHtml(t('gate.loading'))}</p>`;

  // How many devices have an account: what tells whether everyone has moved
  // over, before requiring one.
  const withAccount = rows.filter((row) => row.account).length;
  // Cutting a person's last device cuts their return link too (the database
  // does it), so the question asked first has to say so.
  const lastWithLink = (row) => row.link && row.person && rows.filter((other) => other.person === row.person).length === 1;
  const accounts = `
    <div class="card stack stack--tight accounts-switch">
      <p class="small">${escapeHtml(t('gate.accountsCount', { count: withAccount, total: rows.length }))}</p>
      <p class="muted small">${escapeHtml(t(group.accounts ? 'gate.accountsOnHint' : 'gate.accountsOffHint'))}</p>
      <div class="row">
        <button type="button" class="button button--small ${group.accounts ? 'button--ghost' : ''}"
                data-accounts="${escapeHtml(group.id)}" data-on="${group.accounts ? 'no' : 'yes'}">
          ${escapeHtml(t(group.accounts ? 'gate.accountsOff' : 'gate.accountsOn'))}
        </button>
      </div>
    </div>`;
  return `<div class="stack stack--tight">${accounts}${rows
    .map(
      (row) => `
        <div class="knock">
          <div>
            <strong>${escapeHtml(row.label || t('gate.unnamedDevice'))}</strong>
            <span class="muted small">${escapeHtml(
              [
                row.mine ? t('gate.thisDevice') : '',
                row.admits ? t('gate.admitsToo') : '',
                row.link ? t('back.hasLink') : '',
                row.account ? t('gate.hasAccount') : t('gate.noAccount'),
              ]
                .filter(Boolean)
                .join(' · '),
            )}</span>
          </div>
          <div class="row row--tight">
            ${
              row.link
                ? `<button type="button" class="button button--small button--ghost"
                           data-cut-link="${escapeHtml(group.id)}" data-person="${escapeHtml(row.person)}">
                     ${escapeHtml(t('back.cutLink'))}
                   </button>`
                : ''
            }
            <button type="button" class="button button--small button--ghost"
                    data-admits="${escapeHtml(group.id)}" data-key="${escapeHtml(row.id)}"
                    data-allow="${row.admits ? 'no' : 'yes'}">
              ${escapeHtml(t(row.admits ? 'gate.dropAdmits' : 'gate.giveAdmits'))}
            </button>
            ${
              row.mine
                ? ''
                : `<button type="button" class="button button--small button--ghost"
                           data-cut="${escapeHtml(group.id)}" data-key="${escapeHtml(row.id)}"
                           ${lastWithLink(row) ? 'data-with-link' : ''}>
                     ${escapeHtml(t('gate.cut'))}
                   </button>`
            }
          </div>
        </div>`,
    )
    .join('')}</div>`;
}

/** The knocks this device is waiting on, so a wait is never invisible. */
function myKnocksHtml() {
  const held = pendings();
  if (!held.length) return '';
  return `
    <div class="stack stack--tight">${held
      .map(
        // The ticket is this device's future key: it stays in storage, and the
        // buttons carry a place in the list instead.
        (knock, index) => `
          <div class="knock">
            <div>
              <strong>${escapeHtml(knock.groupName)}</strong>
              <span class="muted small">${escapeHtml(t('gate.askedAt', { date: formatDate(knock.at) }))}</span>
            </div>
            <div class="row row--tight">
              <button type="button" class="button button--small" data-check="${index}">
                ${escapeHtml(t('gate.check'))}
              </button>
              <button type="button" class="button button--small button--ghost" data-drop="${index}">
                ${escapeHtml(t('gate.dropMine'))}
              </button>
            </div>
          </div>`,
      )
      .join('')}</div>`;
}

/**
 * What to do with one group, under its board: invite, catch up, the backup
 * key, its calendar, leaving — and, for a key that lets people in, who is
 * knocking and who is in.
 */
function groupManageHtml(group) {
  return `
      <div class="row group-actions">
        <button type="button" class="button button--small" data-invite="${escapeHtml(group.id)}">
          ${escapeHtml(t('groups.invite'))}
        </button>
        <button type="button" class="button button--small" data-catch-up="${escapeHtml(group.id)}">
          ${escapeHtml(t('groups.catchUp'))}
        </button>
        <button type="button" class="button button--small" data-show-key="${escapeHtml(group.id)}">
          ${escapeHtml(t('groups.showKey'))}
        </button>
        ${
          // The founder's key belongs to no person, so it has no
          // return link — it is the one that gets pasted instead.
          group.admits
            ? ''
            : `<button type="button" class="button button--small" data-my-link="${escapeHtml(group.id)}">
                 ${escapeHtml(t('back.myLink'))}
               </button>`
        }
        <button type="button" class="button button--small" data-calendar="${escapeHtml(group.id)}">
          ${escapeHtml(t('agenda.group'))}
        </button>
        ${
          // Cutting the address stops everyone's calendar: the
          // database leaves it to a key that lets people in.
          group.admits
            ? `<button type="button" class="button button--small button--ghost" data-cut-calendar="${escapeHtml(group.id)}">
                 ${escapeHtml(t('agenda.cut'))}
               </button>`
            : ''
        }
        <button type="button" class="button button--small button--ghost button--quiet-danger" data-leave="${escapeHtml(group.id)}">
          ${escapeHtml(t('groups.leave'))}
        </button>
      </div>
      ${
        group.admits === false
          ? ''
          : `<div class="stack stack--tight">
               <span class="muted small">${escapeHtml(t('gate.knocking'))}</span>
               ${requestsHtml(group)}
               <details class="details">
                 <summary>${escapeHtml(t('gate.who'))}</summary>
                 ${devicesHtml(group)}
               </details>
             </div>`
      }`;
}

/**
 * The groups tab: one card per group — what it holds, the way into its page,
 * and what to do with it —, then joining one, then how it all works, folded.
 */
function groupsHtml() {
  const held = groups();
  const how = [
    t('groups.hint'),
    held.length ? t('groups.keepKey') : '',
    // Une app posée sur l'écran d'accueil part de zéro : le dire ici, avant
    // qu'on la pose, plutôt que de la laisser paraître cassée une fois posée.
    // Only on an iPhone: on Android the installed app shares Chrome's data.
    held.length && phoneToInstall() === 'ios' ? t('groups.beforeHomeScreen') : '',
  ].filter(Boolean);
  return `
    <section class="section">
      <div class="section__head">
        <h2>${escapeHtml(t('groups.title'))}</h2>
        ${held.length ? `<span class="muted small">${escapeHtml(t('dash.groupCount', { count: held.length }))}</span>` : ''}
      </div>
      ${
        held.length
          ? groupsByName().map((group) => groupBoardHtml(group, groupManageHtml(group))).join('')
          : `<p class="muted small">${escapeHtml(t('groups.none'))}</p>
             ${inAppWarningHtml()}`
      }
      ${
        pendings().length
          ? `<div class="stack stack--tight">
               <span class="muted small">${escapeHtml(t('gate.mine'))}</span>
               ${myKnocksHtml()}
             </div>`
          : ''
      }
    </section>

    <section class="section">
      <div class="section__head"><h2>${escapeHtml(t('groups.add'))}</h2></div>
      ${
        // An app added to the home screen keeps its own files and its own
        // storage: it is a second device, not the same one, and the first
        // time that surprises someone is when their group is not there.
        !held.length && onHomeScreen()
          ? `<p class="muted small">${escapeHtml(t('groups.standaloneNew'))}</p>`
          : ''
      }
      <label for="group-name">${escapeHtml(t('join.byHand'))}</label>
      <div class="row row--tight">
        <input type="text" id="group-name" autocomplete="off"
               placeholder="${escapeHtml(t('groups.namePlaceholder'))}" />
        <input type="text" id="group-code" class="code-input" inputmode="numeric" autocomplete="one-time-code"
               placeholder="000000" aria-label="${escapeHtml(t('groups.codePlaceholder'))}" />
      </div>
      <button type="button" class="button button--primary button--block" id="group-join">${escapeHtml(t('gate.knock'))}</button>
      <p class="muted small" id="group-state">${escapeHtml(t('groups.codeHint'))}</p>

      <details class="details">
        <summary>${escapeHtml(t('groups.withKey'))}</summary>
        <p class="muted small">${escapeHtml(t('groups.keyHint'))}</p>
        <div class="row row--tight">
          <input type="password" id="group-key" autocomplete="off" spellcheck="false"
                 placeholder="${escapeHtml(t('groups.keyPlaceholder'))}" />
          <button type="button" class="button" id="group-paste">${escapeHtml(t('groups.join'))}</button>
        </div>
      </details>
    </section>

    <details class="details">
      <summary>${escapeHtml(t('groups.how'))}</summary>
      ${how.map((line) => `<p class="muted small">${escapeHtml(line)}</p>`).join('')}
    </details>`;
}

/**
 * Who this device belongs to. Shown here rather than buried in a setting,
 * because it is what the app puts in a group's list of keys and what it offers
 * as the first person of every new list.
 */
function meHtml() {
  const name = myName();
  return `
    <section class="section card stack" id="profile">
      <div class="profile__head">
        ${faceHtml(name, 'face--large')}
        <div class="stack stack--tight">
          <h2>${escapeHtml(t('me.title'))}</h2>
          <p class="muted small">${escapeHtml(t(state.remote ? 'me.hint' : 'me.hintAlone'))}</p>
        </div>
      </div>
      <div class="row row--tight">
        <input type="text" id="me-name" autocomplete="given-name" maxlength="${NAME_KEPT}"
               value="${escapeHtml(name)}" placeholder="${escapeHtml(t('me.placeholder'))}"
               aria-label="${escapeHtml(t('me.placeholder'))}" />
        <button type="button" class="button" id="me-save">${escapeHtml(t('action.save'))}</button>
      </div>
      ${meInGroupsHtml()}
    </section>`;
}

/**
 * Who I am in each group that fixes its names, all in the profile: the same
 * choice as « Je suis » on the group's page, gathered so nobody has to visit
 * every group to say it.
 */
function meInGroupsHtml() {
  const fixed = groupsByName().filter((group) => rosterOf(group.id).length);
  if (!fixed.length) return '';
  return `
    <div class="profile__groups">
      <p class="small">${escapeHtml(t('me.inGroups'))}</p>
      ${fixed
        .map((group) => {
          const me = myNameIn(group.id);
          return `
            <div class="profile__group">
              <span class="muted small">${escapeHtml(group.name)}${me ? '' : ` · <span class="late">${escapeHtml(t('me.toChoose'))}</span>`}</span>
              <div class="row row--chips iam ${me ? '' : 'iam--needed'}" role="group" aria-label="${escapeHtml(t('me.whoIn', { name: group.name }))}">
                ${rosterOf(group.id)
                  .map((one) => `
                    <button type="button" class="chip ${one === me ? 'chip--on' : ''}"
                            data-profile-group="${escapeHtml(group.id)}" data-profile-me="${escapeHtml(one)}"
                            aria-pressed="${one === me ? 'true' : 'false'}">${escapeHtml(one)}</button>`)
                  .join('')}
              </div>
            </div>`;
        })
        .join('')}
    </div>`;
}

/**
 * A group's board on the groups tab: what it has on the go, said in a line,
 * and the way into its own page, which holds everything of the group — then
 * `manage`, what to do with the group itself.
 */
function groupBoardHtml(group, manage = '') {
  const counts = groupCounts(state, group.id);
  const fresh = groupNewsCount(group);
  return `
    <div class="card group-card group stack stack--tight">
      <div class="spread">
        <button type="button" class="group-link" data-goto="#/group/${escapeHtml(encodeURIComponent(group.id))}">
          <strong>${escapeHtml(group.name)}</strong>
          <span class="muted small">${escapeHtml(t('group.open'))} ›</span>
        </button>
        ${
          // The key that may let people in is the one worth naming: it is the
          // only one whose holder has anything to do when someone knocks.
          group.admits === false
            ? `<span class="muted small">${escapeHtml(t('dash.member'))}</span>`
            : `<span class="pill">${escapeHtml(t('dash.gate'))}</span>`
        }
      </div>
      <p class="muted small">
        ${escapeHtml(countsText(counts))} · ${escapeHtml(t('dash.peopleCount', { count: counts.people }))}${
          counts.at ? ` · ${escapeHtml(formatDate(counts.at))}` : ''
        }${counts.late ? ` · <span class="late">${escapeHtml(t('lists.late', { count: counts.late }))}</span>` : ''}${
          fresh ? ` · <span class="pill">${escapeHtml(t('news.badge', { count: fresh }))}</span>` : ''
        }
      </p>
      ${rosterLineHtml(group)}
      ${manage}
    </div>`;
}

/**
 * The group's first names, said on its board in the groups tab — where one
 * looks for anything about a group — with the way to them: fixed, the names;
 * not fixed, the offer to whoever lets people in.
 */
function rosterLineHtml(group) {
  const fixed = rosterOf(group.id);
  if (!fixed.length && (group.admits === false || !state.remote)) return '';
  const me = myNameIn(group.id);
  const said = fixed.length ? t('roster.line', { names: fixed.join(' · ') }) : t('roster.lineOff');
  const action = !fixed.length ? t('roster.fix') : !me ? t('roster.pickShort') : '';
  return `
    <div class="row row--tight">
      <span class="muted small">${escapeHtml(said)}</span>
      ${
        action
          ? `<button type="button" class="button button--small ${me || !fixed.length ? '' : 'button--primary'}"
                     data-goto="#/group/${escapeHtml(encodeURIComponent(group.id))}">${escapeHtml(action)}</button>`
          : ''
      }
    </div>`;
}

/**
 * Who is in a group, and what is still waiting on each of them — folded away
 * by default. It used to sit in the open on the overview, for every group at
 * once; on a page already scoped to one group, it earns a spot, but not one
 * that pushes past what a group is coming here for: what is going on.
 */
function groupPeopleHtml(group) {
  const mine = (documents) => documents.filter((document_) => inGroup(document_, group.id));
  const me = sameName(myNameIn(group.id));
  const names = [...peopleIn({
    lists: mine(state.lists), polls: mine(state.polls), games: mine(state.games), spends: mine(state.spends),
  })].sort((a, b) => (me ? (sameName(a) === me ? 0 : 1) - (sameName(b) === me ? 0 : 1) : 0) || a.localeCompare(b));
  if (!names.length) return '';

  const row = (name) => {
    const waiting = waitingLine(personFile(state, name));
    return `
      <button type="button" class="game-card" data-goto="#/person/${escapeHtml(encodeURIComponent(name))}">
        <span class="game-card__title">${escapeHtml(me && sameName(name) === me ? t('dash.you', { name }) : name)}</span>
        <span class="game-card__meta">${escapeHtml(waiting || t('dash.nothing'))}</span>
      </button>`;
  };

  return `
    <details class="details">
      <summary>${escapeHtml(t('group.who'))}</summary>
      <div class="game-list">${names.map(row).join('')}</div>
    </details>`;
}

/** The names written in a group's lists, polls and accounts. */
function namesWrittenIn(group) {
  const mine = (documents) => documents.filter((document_) => inGroup(document_, group.id) && !document_.linkOnly);
  return peopleIn({ lists: mine(state.lists), polls: mine(state.polls), spends: mine(state.spends) });
}

/**
 * The first names of a group, decided in advance by whoever lets people in:
 * a list, a poll or an account of the group then takes its people from these
 * names and no others. Here the list is fixed and changed, each device says
 * which name it is, and a name written otherwise before — « Guillaume » when
 * the list says « Gui » — is merged into one of the list, on a touch.
 */
function groupRosterHtml(group) {
  const roster = rosterOf(group.id);
  const admits = group.admits !== false;
  if (!roster.length) {
    if (!admits || !state.remote) return '';
    return `
      <section class="section card stack stack--tight" id="group-roster">
        <div class="section__head"><h2>${escapeHtml(t('roster.title'))}</h2></div>
        <p class="muted small">${escapeHtml(t('roster.offHint'))}</p>
        <div class="row">
          <button type="button" class="button button--small" data-roster-edit>${escapeHtml(t('roster.fix'))}</button>
        </div>
      </section>`;
  }
  const me = myNameIn(group.id);
  const strays = offRoster(group.id, namesWrittenIn(group));
  return `
    <section class="section card stack stack--tight" id="group-roster">
      <div class="section__head">
        <h2>${escapeHtml(t('roster.title'))}</h2>
        ${admits ? `<button type="button" class="button button--small button--ghost" data-roster-edit>${escapeHtml(t('roster.edit'))}</button>` : ''}
      </div>
      <p class="muted small">${escapeHtml(t(admits ? 'roster.onHintGate' : 'roster.onHint'))}</p>
      <div class="row row--chips iam ${me ? '' : 'iam--needed'}" role="group" aria-label="${escapeHtml(t('polls.iAm'))}">
        <span class="muted small">${escapeHtml(t('polls.iAm'))}</span>
        ${roster
          .map((name) => `
            <button type="button" class="chip ${name === me ? 'chip--on' : ''}" data-roster-me="${escapeHtml(name)}"
                    aria-pressed="${name === me ? 'true' : 'false'}">${escapeHtml(name)}</button>`)
          .join('')}
      </div>
      ${me ? '' : `<p class="late small">${escapeHtml(t('roster.pickMe'))}</p>`}
      ${
        strays.length
          ? `<div class="stack stack--tight" id="roster-strays">
               <p class="small">${escapeHtml(t('roster.strays'))}</p>
               ${strays
                 .map((name) => `
                   <div class="knock">
                     <strong>${escapeHtml(name)}</strong>
                     <div class="row">
                       <button type="button" class="button button--small" data-stray-merge="${escapeHtml(name)}">${escapeHtml(t('roster.merge'))}</button>
                       ${admits ? `<button type="button" class="button button--small button--ghost" data-stray-add="${escapeHtml(name)}">${escapeHtml(t('roster.addToList'))}</button>` : ''}
                     </div>
                   </div>`)
                 .join('')}
             </div>`
          : ''
      }
    </section>`;
}

/** Keep the group's first names in the database, then here. Null when it could not. */
async function saveRoster(group, names) {
  let kept = null;
  try {
    kept = await state.remote.setPeople(group.key, names);
  } catch {
    kept = null;
  }
  if (!kept) return null;
  const held = groups().find((one) => one.id === group.id) || group;
  rememberGroup({ ...held, people: kept });
  return kept;
}

/** Fix the group's first names, change them, or stop fixing them. */
function openRosterDialog(group) {
  const roster = rosterOf(group.id);
  // Nothing fixed yet: start from the names the group already writes.
  const start = roster.length ? roster : distinctNames([myName(), ...namesWrittenIn(group)]);
  const dialog = makeDialog();
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('roster.editTitle', { name: group.name }))}</h2>
      <p class="muted small">${escapeHtml(t('roster.editHint'))}</p>
      <label class="visually-hidden" for="roster-names">${escapeHtml(t('roster.title'))}</label>
      <textarea id="roster-names" rows="8" autocomplete="off">${escapeHtml(start.join('\n'))}</textarea>
      <p class="late small" id="roster-problem" aria-live="polite" hidden></p>
      <div class="row">
        <button type="button" class="button button--primary" data-roster-save>${escapeHtml(t('action.save'))}</button>
        <button type="button" class="button" data-roster-cancel>${escapeHtml(t('action.cancel'))}</button>
        ${roster.length ? `<button type="button" class="button button--ghost" data-roster-off>${escapeHtml(t('roster.stop'))}</button>` : ''}
      </div>
    </div>`;
  const keep = async (names, said) => {
    const buttons = dialog.querySelectorAll('button');
    buttons.forEach((button) => { button.disabled = true; });
    const kept = await saveRoster(group, names);
    if (!kept) {
      buttons.forEach((button) => { button.disabled = false; });
      const problem = dialog.querySelector('#roster-problem');
      problem.textContent = t('groups.unsure');
      problem.hidden = false;
      return;
    }
    dialog.close();
    flash(said(kept));
    render();
  };
  dialog.querySelector('[data-roster-save]').addEventListener('click', () => {
    const names = distinctNames(dialog.querySelector('#roster-names').value.split('\n')).map((name) => name.slice(0, NAME_KEPT));
    if (!names.length && !roster.length) {
      dialog.querySelector('#roster-names').focus();
      return;
    }
    void keep(names, (kept) => (kept.length ? t('roster.saved', { count: kept.length }) : t('roster.stopped')));
  });
  dialog.querySelector('[data-roster-off]')?.addEventListener('click', () => void keep([], () => t('roster.stopped')));
  dialog.querySelector('[data-roster-cancel]').addEventListener('click', () => dialog.close());
  dialog.showModal();
}

/** « Guillaume », written before the list said « Gui »: which name of the list is it? */
function openMergeDialog(group, stray) {
  const dialog = makeDialog();
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('roster.mergeTitle', { name: stray }))}</h2>
      <p class="muted small">${escapeHtml(t('roster.mergeHint', { name: stray }))}</p>
      <div class="row row--chips">
        ${rosterOf(group.id).map((name) => `<button type="button" class="chip" data-merge-into="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('')}
      </div>
      <div class="row">
        <button type="button" class="button button--ghost" data-merge-cancel>${escapeHtml(t('action.cancel'))}</button>
      </div>
    </div>`;
  dialog.querySelectorAll('[data-merge-into]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const into = chip.dataset.mergeInto;
      dialog.close();
      const { touched, left } = renameAcross(stray, into, (document_) => inGroup(document_, group.id));
      flash(left
        ? t('roster.mergedLeft', { before: stray, after: into, count: touched, left })
        : t('roster.merged', { before: stray, after: into, count: touched }), left ? 'error' : 'info');
      render();
    });
  });
  dialog.querySelector('[data-merge-cancel]').addEventListener('click', () => dialog.close());
  dialog.showModal();
}

/** When each group's first names were last asked for, so a page redrawn does not ask again. */
const rosterAskedAt = new Map();

export function bindGroup(group) {
  view.querySelectorAll('[data-roster-me]').forEach((chip) => {
    chip.addEventListener('click', () => {
      setMyNameIn(group.id, chip.dataset.rosterMe);
      render();
    });
  });
  view.querySelector('[data-roster-edit]')?.addEventListener('click', () => openRosterDialog(group));
  view.querySelectorAll('[data-stray-merge]').forEach((button) => {
    button.addEventListener('click', () => openMergeDialog(group, button.dataset.strayMerge));
  });
  view.querySelectorAll('[data-stray-add]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      const kept = await saveRoster(group, [...rosterOf(group.id), button.dataset.strayAdd]);
      flash(kept ? t('roster.added', { name: button.dataset.strayAdd }) : t('groups.unsure'), kept ? 'info' : 'error');
      render();
    });
  });

  // The names may have been changed from another device: asked on arriving
  // here, and the page redrawn only if they did change.
  if (state.remote && Date.now() - (rosterAskedAt.get(group.id) || 0) > 30000) {
    rosterAskedAt.set(group.id, Date.now());
    const before = rosterOf(group.id).join('\n');
    void refreshGroup(group).then(() => {
      const here = route();
      if (rosterOf(group.id).join('\n') !== before && !isBusy() && here.name === 'group' && here.id === group.id) render();
    });
  }
}

/**
 * One group, and everything going on in it, on one page.
 *
 * The tabs sort by kind — lists here, polls there — but the question people
 * come with is about a group: "what is on with the Thursday lot?". So the
 * answer is on one page: what is coming, what is left to tick, to vote, to
 * play, to pay back. Only what is in progress; "see all" opens the tab,
 * already set on this group, for the rest.
 */
export function groupView(group) {
  const ours = (documents) => documents.filter((document_) => isLive(document_) && inGroup(document_, group.id));
  const today = dayNow();
  const byDay = (a, b) => a.date.localeCompare(b.date) || String(a.at || '').localeCompare(String(b.at || ''));
  const recent = (a, b) => b.updatedAt - a.updatedAt;
  const activities = ours(state.polls).filter((poll) => isActivity(poll, state.polls));
  const events = ours(state.polls)
    .filter((poll) => poll.date && lastDay(poll) >= today && !activities.includes(poll))
    .sort(byDay);
  const polls = ours(state.polls)
    .filter((poll) => !isEvent(poll) && !poll.closedAt && !events.includes(poll) && !activities.includes(poll))
    .sort(recent);
  const lists = ours(state.lists).filter((list) => progress(list).left > 0).sort(recent);
  const games = ours(state.games).filter((game) => !gameStatus(game).finished).sort(recent);
  const spends = ours(state.spends)
    .filter((spend) => balances(spend).some((row) => row.balance !== 0))
    .sort(recent);
  const boards = ours(state.boards).sort(recent);
  const counts = groupCounts(state, group.id);

  const section = (title, documents, cardHtml, tab) =>
    documents.length
      ? `<section class="section">
           <div class="section__head">
             <h2>${escapeHtml(title)}</h2>
             <button type="button" class="button button--small button--ghost"
                     data-group-tile="${escapeHtml(group.id)}" data-tile-goto="${tab}">
               ${escapeHtml(t('group.seeAll'))}
             </button>
           </div>
           <div class="game-list">${documents.map(cardHtml).join('')}</div>
         </section>`
      : '';

  const sections = [
    section(t('events.coming'), events, eventCardHtml, '#/agenda'),
    section(t('tab.lists'), lists, listCardHtml, '#/lists'),
    section(t('tab.polls'), polls, pollCardHtml, '#/polls'),
    section(t('tab.games'), games, gameCardHtml, '#/games'),
    section(t('tab.spends'), spends, spendCardHtml, '#/spends'),
    section(t('tab.ideas'), boards, boardCardHtml, '#/ideas'),
  ].join('');

  // The first names come first while there is something to do with them —
  // fix them, say which one is mine, merge a name written otherwise — and
  // go under what is going on once all is settled.
  const roster = groupRosterHtml(group);
  const fixed = rosterOf(group.id);
  const rosterFirst = Boolean(roster) && (!fixed.length || !myNameIn(group.id)
    || offRoster(group.id, namesWrittenIn(group)).length > 0);

  return `
    ${flashHtml()}
    <div class="spread page-head">
      ${backButtonHtml('#/groups')}
      <h1>${escapeHtml(group.name)}</h1>
    </div>
    <p class="muted small">
      ${escapeHtml(t('dash.peopleCount', { count: counts.people }))} · ${escapeHtml(countsText(counts))}
    </p>
    ${rosterFirst ? roster : ''}
    ${groupNewsHtml(group)}
    ${sections || `<p class="muted small">${escapeHtml(t('group.nothing'))}</p>`}
    ${rosterFirst ? '' : roster}
    ${groupPeopleHtml(group)}`;
}

/**
 * The "+" in the tab bar: whatever can be made, from wherever one is — and
 * where it will go, said and changeable right here.
 *
 * The destination was once only stated ("it will go into Mifa"), and followed
 * whatever filter happened to be set; people found everything landing in one
 * group without having chosen it. So the menu shows the choice as chips, set
 * on the obvious answer — the group whose page this is, the group picked at
 * the top of Home, the only group there is — and one tap changes it. The form
 * that opens carries it on, with the same chips.
 */
export function openCreateMenu() {
  const here = route();
  // On an event's page, the "+" adds to that event.
  const poll = here.name === 'poll' && !here.solo ? getPoll(here.id) : null;
  if (poll?.date) openEventMenu(poll);
  else openPlainMenu();
}

/**
 * One thing to make, in the menu: the mark of its kind — the one its cards
 * carry on Home — its name, and in a few words what it is for.
 */
const CREATE_ROWS = {
  '#/lists/new': ['lists', 'lists.new', 'create.listHint'],
  '#/polls/new': ['polls', 'polls.new', 'create.pollHint'],
  '#/agenda/new': ['agenda', 'events.new', 'create.eventHint'],
  activity: ['activity', 'activity.new', 'create.activityHint'],
  '#/new': ['games', 'action.newGame', 'create.gameHint'],
  '#/spends/new': ['spends', 'spends.new', 'create.spendHint'],
  '#/ideas/new': ['ideas', 'ideas.new', 'create.ideasHint'],
};

function createRowHtml(goto) {
  const [kind, name, hint] = CREATE_ROWS[goto];
  const hook = goto === 'activity' ? 'data-create-activity' : `data-create="${goto}"`;
  return `
    <button type="button" class="news-row" ${hook}>
      ${kindIconHtml(kind)}
      <span class="news-row__text">
        <span class="news-row__title">${escapeHtml(t(name))}</span>
        <span class="news-row__meta">${escapeHtml(t(hint))}</span>
      </span>
    </button>`;
}

function openPlainMenu() {
  const here = route();
  const dialog = makeDialog();
  resetGroupChoice();
  const fromPage = here.name === 'group' ? groups().find((group) => group.id === here.id) : null;
  const start = fromPage ? { group: fromPage, linkOnly: false } : destinationForNew();
  let chosen = start.linkOnly ? LINK_ONLY : start.group?.id || '';
  const asks = Boolean(state.remote && groups().length);

  const chip = (id, label) => `
    <button type="button" class="chip ${chosen === id ? 'chip--on' : ''}"
            data-create-into="${escapeHtml(id)}" aria-pressed="${chosen === id ? 'true' : 'false'}">
      ${escapeHtml(label)}
    </button>`;
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('create.what'))}</h2>
      ${
        asks
          ? `<div class="stack stack--tight">
               <span class="muted small">${escapeHtml(t('groups.willGoIn'))}</span>
               <div class="row" role="group" aria-label="${escapeHtml(t('groups.willGoIn'))}">
                 ${groupsByName().map((group) => chip(group.id, group.name)).join('')}
                 ${chip(LINK_ONLY, t('groups.linkOnly'))}
                 ${chip('', t('groups.keepToMyself'))}
               </div>
             </div>`
          : ''
      }
      <div class="create-menu news-list">
        ${createRowHtml('#/lists/new')}
        ${createRowHtml('#/polls/new')}
        ${createRowHtml('#/agenda/new')}
        ${createRowHtml('activity')}
        ${createRowHtml('#/new')}
        ${createRowHtml('#/spends/new')}
        ${createRowHtml('#/ideas/new')}
      </div>
      <div class="row">
        <button type="button" class="button button--ghost" data-create-close>${escapeHtml(t('action.cancel'))}</button>
      </div>
    </div>`;
  dialog.querySelectorAll('[data-create-into]').forEach((node) => {
    node.addEventListener('click', () => {
      chosen = node.dataset.createInto;
      dialog.querySelectorAll('[data-create-into]').forEach((other) => {
        const on = other.dataset.createInto === chosen;
        other.classList.toggle('chip--on', on);
        other.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
  });
  dialog.querySelectorAll('[data-create]').forEach((node) => {
    node.addEventListener('click', () => {
      // Said in the menu is chosen: the form starts from it.
      if (asks) state.newGroupChoice = { touched: true, id: chosen };
      dialog.close();
      navigate(node.dataset.create);
    });
  });
  dialog.querySelector('[data-create-activity]').addEventListener('click', () => {
    dialog.close();
    openActivityPicker();
  });
  dialog.querySelector('[data-create-close]').addEventListener('click', () => dialog.close());
  dialog.showModal();
}

/**
 * Add something to an event: whatever can be made, already set on the event —
 * in its group, and between the people who are coming. No group to choose:
 * what is made for an event lives where the event does.
 */
export function openEventMenu(poll) {
  const dialog = makeDialog();
  const name = eventName(poll) || pollTitle(poll);
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('event.addTo', { name }))}</h2>
      <p class="muted small">${escapeHtml(t('event.addToHint'))}</p>
      <div class="create-menu news-list">
        ${createRowHtml('activity')}
        ${createRowHtml('#/lists/new')}
        ${createRowHtml('#/polls/new')}
        ${createRowHtml('#/new')}
        ${createRowHtml('#/spends/new')}
        ${createRowHtml('#/ideas/new')}
      </div>
      <div class="row">
        <button type="button" class="button button--ghost" data-create-close>${escapeHtml(t('action.cancel'))}</button>
        <button type="button" class="button button--ghost" data-create-plain>${escapeHtml(t('event.addElsewhere'))}</button>
      </div>
    </div>`;
  dialog.querySelector('[data-create-plain]').addEventListener('click', () => {
    dialog.close();
    openPlainMenu();
  });
  // On an activity's page, a new activity is its event's: one level only.
  dialog.querySelector('[data-create-activity]').addEventListener('click', () => {
    dialog.close();
    openActivityDialog(topEventOf(poll, everything()) || poll);
  });
  dialog.querySelectorAll('[data-create]').forEach((node) => {
    node.addEventListener('click', () => {
      resetGroupChoice();
      chooseEvent(poll);
      // Those coming are the people of whatever is made for the event.
      const coming = goers(poll);
      if (coming.length) {
        state.newListPeople = [...coming];
        state.newPollPeople = [...coming];
        state.newSpendPeople = [...coming];
        state.newGameNames = [...coming];
        state.newGameTouched = true;
      }
      dialog.close();
      navigate(node.dataset.create);
    });
  });
  dialog.querySelector('[data-create-close]').addEventListener('click', () => dialog.close());
  dialog.showModal();
}

/**
 * What someone owes across accounts: added up per currency, since euros and
 * pounds do not add — « 12,00 € + 8,00 £ ».
 */
function owedText(accounts) {
  const byCurrency = new Map();
  for (const row of accounts) {
    if (row.balance >= 0) continue;
    const code = spendCurrency(row.spend);
    byCurrency.set(code, (byCurrency.get(code) || 0) - row.balance);
  }
  return [...byCurrency].map(([code, cents]) => showAmount(cents, getLanguage(), code)).join(' + ');
}

/**
 * What is waiting on someone, in one line. Late first: a line whose day has
 * passed is the only part of this that is worse today than it was yesterday.
 */
export function waitingLine({ counts, accounts = [] }) {
  return [
    counts.late ? t('lists.late', { count: counts.late }) : '',
    counts.left ? t('lists.leftToDo', { count: counts.left }) : '',
    counts.votes ? t('dash.votes', { count: counts.votes }) : '',
    counts.owes ? t('spends.owes', { amount: owedText(accounts) }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Line icons for the welcome's ways in, drawn like the tabs' own. */
const WELCOME_ICONS = {
  poll: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M9 14.5l2 2 4-4"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11"/><path d="M3.5 7l1.2 1.2L7 6M3.5 12l1.2 1.2L7 11M3.5 17l1.2 1.2L7 16"/>',
  spend: '<circle cx="12" cy="12" r="8.5"/><path d="M15.2 8.6a4.3 4.3 0 1 0 0 6.8M7.5 11h6M7.5 13.4h6"/>',
};

/**
 * The first time the app opens, empty and in no group: what it is for, and
 * one way in that matters most — a group — with three smaller ones for
 * starting alone. The first name is not asked here: it is asked where it is
 * used (knocking at a group, Réglages), so the first screen asks for nothing.
 */
function welcomeHtml() {
  const tile = (goto, label, icon) => `
    <button type="button" class="welcome__tile" data-goto="${goto}">
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor"
           stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${WELCOME_ICONS[icon]}</svg>
      <span>${escapeHtml(label)}</span>
    </button>`;
  return `
    <section class="welcome">
      <span class="welcome__mark" aria-hidden="true">
        <svg viewBox="11 18 42 28" width="84" height="56">
          <circle cx="25" cy="32" r="12.5" fill="none" stroke="currentColor" stroke-width="3.6" />
          <circle cx="39" cy="32" r="12.5" fill="none" stroke="currentColor" stroke-width="3.6" />
        </svg>
      </span>
      <h2>${escapeHtml(myName() ? t('welcome.hello', { name: myName() }) : t('welcome.title'))}</h2>
      <p class="lead">${escapeHtml(t('overview.what'))}</p>
      ${
        state.remote
          ? `<button type="button" class="button button--primary welcome__main" data-goto="#/groups">${escapeHtml(t('welcome.join'))}</button>
             <p class="muted small welcome__or">${escapeHtml(t('welcome.alone'))}</p>`
          : ''
      }
      <div class="welcome__tiles">
        ${tile('#/polls/new', t('welcome.poll'), 'poll')}
        ${tile('#/lists/new', t('welcome.list'), 'list')}
        ${tile('#/spends/new', t('welcome.spend'), 'spend')}
      </div>
    </section>`;
}

export function overviewView() {
  const forYou = forYouItems();
  const nothingYet = ![...state.lists, ...state.polls, ...state.games, ...state.spends, ...state.boards].length;
  const pending = pendingHtml(new Set(forYou.items.map((item) => item.goto)));
  const coming = comingHtml();
  // The first opening: the welcome says it all, and empty sections under it
  // would only say « nothing yet » three more times.
  if (nothingYet && !groups().length) {
    return `
      ${flashHtml()}
      ${kindsHtml('overview')}
      ${welcomeHtml()}`;
  }

  return `
    ${flashHtml()}
    ${kindsHtml('overview')}
    ${groupChipsHtml()}
    ${nothingYet ? `<p class="lead">${escapeHtml(t('overview.what'))}</p>` : ''}

    ${accountNeededHtml()}

    ${installReminderHtml()}

    <section class="section">
      <div class="section__head"><h2>${escapeHtml(t('forYou.title'))}</h2></div>
      ${forYouHtml(forYou)}
    </section>

    ${eventsHtml()}

    ${unblockedHtml()}

    ${
      coming
        ? `<section class="section">
             <div class="section__head"><h2>${escapeHtml(t('agenda.dated'))}</h2></div>
             ${coming}
           </section>`
        : ''
    }

    ${
      pending
        ? `<section class="section">
             <div class="section__head"><h2>${escapeHtml(t('overview.pending'))}</h2></div>
             ${pending}
           </section>`
        : ''
    }

    ${holoPlaceHtml()}`;
}


/**
 * What is waiting on this device's person, and on nobody else: a poll they
 * have not answered, lines they were given, money they owe — and, for whoever
 * opens a group's door, the people knocking at it. It is what opening the app
 * is for, so it comes first; the rest of what is going on comes after.
 */
function forYouItems() {
  const items = [];
  for (const group of groupsByName()) {
    const rows = group.admits === false ? null : gate().requests[group.id];
    if (!rows?.length) continue;
    items.push({
      goto: '#/groups',
      title: t('forYou.knocks', { count: rows.length }),
      meta: t('forYou.knocksWhere', { name: group.name }),
    });
  }
  // A group has fixed its first names, and this device has not said which
  // one it is: nothing of that group can be « for you » until it does.
  for (const group of groupsByName()) {
    if (!rosterOf(group.id).length || myNameIn(group.id)) continue;
    items.push({ goto: `#/group/${group.id}`, title: group.name, meta: t('roster.forYou') });
  }
  // One first name in each group that fixes its names, the device's own
  // elsewhere: what waits on this device is gathered name by name.
  const sorted = new Map();
  for (const [kind, documents] of [['lists', state.lists], ['polls', state.polls], ['spends', state.spends]]) {
    for (const one of shownDocs(documents)) {
      const name = myNameFor(one);
      if (!name) continue;
      const key = sameName(name);
      if (!sorted.has(key)) sorted.set(key, { name, lists: [], polls: [], spends: [] });
      sorted.get(key)[kind].push(one);
    }
  }
  if (!myName() && !sorted.size) return { items, noName: true };
  const files = [...sorted.values()].map((held) => ({ ...held, file: personFile(held, held.name) }));
  const file = {
    votes: files.flatMap((held) => held.file.votes),
    lines: files.flatMap((held) => held.file.lines),
    accounts: files.flatMap((held) => held.file.accounts),
  };
  for (const row of file.votes.filter((one) => !one.closed && !one.answered)) {
    items.push({ goto: `#/poll/${row.poll.id}`, title: pollTitle(row.poll), meta: t('forYou.vote') + forEventText(row.poll) });
  }
  // Everyone has answered a poll this device organises, and it is still
  // open: the next move is the organiser's, who may not look at it again.
  for (const poll of shownDocs(state.polls)) {
    if (poll.closedAt || poll.date || poll.archivedAt || isEvent(poll) || !isOrganiser(poll)) continue;
    if (poll.people.length < 2 || !poll.options.length) continue;
    if (tally(poll).answered < poll.people.length) continue;
    items.push({ goto: `#/poll/${poll.id}`, title: pollTitle(poll), meta: t('forYou.decide') + forEventText(poll) });
  }
  for (const row of file.lines.filter((one) => one.left > 0).sort((a, b) => b.late - a.late)) {
    items.push({
      goto: `#/list/${row.list.id}`,
      title: listTitle(row.list),
      meta: t('forYou.lines', { count: row.left }) + forEventText(row.list),
      late: row.late ? t('lists.late', { count: row.late }) : '',
    });
  }
  // Bought, ticked, and in no account yet: the receipt is still in a pocket.
  for (const row of files.flatMap((held) => purchasesToWrite(held.name, held.lists, everything()))) {
    items.push({
      goto: `#/list/${row.list.id}`,
      title: listTitle(row.list),
      meta: t('forYou.purchases', { count: row.items.length, name: spendTitle(row.account) }) + forEventText(row.list),
    });
  }
  for (const row of file.accounts.filter((one) => one.balance < 0)) {
    items.push({
      goto: `#/spend/${row.spend.id}`,
      title: spendTitle(row.spend),
      meta: t('spends.iOwe', { amount: money(-row.balance, row.spend) }) + forEventText(row.spend),
    });
  }
  return { items };
}

function forYouHtml({ items, noName }) {
  const rows = items.map((item) => `
    <button type="button" class="game-card${kindMarkHtml(item.goto) ? ' game-card--marked' : ''}" data-goto="${escapeHtml(item.goto)}">
      ${kindMarkHtml(item.goto)}
      <span class="game-card__title">
        ${escapeHtml(item.title)}
        ${item.late ? `<span class="pill pill--late">${escapeHtml(item.late)}</span>` : ''}
      </span>
      <span class="game-card__meta">${escapeHtml(item.meta)}</span>
    </button>`).join('');
  return `
    ${rows ? `<div class="game-list" id="for-you">${rows}</div>` : ''}
    ${
      noName
        ? `<p class="muted small">${escapeHtml(t('forYou.noName'))}</p>
           <div class="row row--tight">
             <input type="text" id="me-name" autocomplete="given-name" maxlength="${NAME_KEPT}"
                    placeholder="${escapeHtml(t('me.placeholder'))}" aria-label="${escapeHtml(t('me.title'))}" />
             <button type="button" class="button" id="me-save">${escapeHtml(t('welcome.itsMe'))}</button>
           </div>`
        : rows ? '' : `<p class="muted small">${escapeHtml(t('forYou.nothing'))}</p>`
    }`;
}

/**
 * The groups tab: each group this device is in, as a board that opens the
 * group's own page — then everything that lets people in or out of one.
 */
export function groupsView() {
  if (!state.remote) {
    return `
      ${flashHtml()}
      <p class="muted small">${escapeHtml(t('groups.noDatabase'))}</p>`;
  }
  return `
    ${flashHtml()}
    ${
      // Just let in, an account is offered with its form; the same form says
      // what the reminder would.
      accountOfferHtml() || accountNeededHtml()
    }
    ${
      // Knocking at a group asks for a first name: better to meet the field
      // here than to be sent to the settings by an error.
      myName() ? '' : meHtml()
    }
    ${groupsHtml()}`;
}

/**
 * Réglages: a short list, one line a page, as phones' own settings do. Each
 * line has its mark and says where it stands (the name, signed in or not, the
 * style…), so the list alone answers most questions; the lines come in two
 * cards, who you are and how the app behaves, and the app's version closes the
 * list. A page alone has its back arrow and its title; the section inside
 * keeps its own ids, which the tests and the account's links reach.
 */
export function settingsView(part) {
  const pages = settingsPages();
  const page = pages.find((one) => one.part === part);
  if (!page) {
    const card = (which) => `
      <div class="settings-list">
        ${pages
          .filter((one) => one.card === which)
          .map(
            (one) => `
              <a class="settings-row" href="#/settings/${one.part}" data-settings-part="${one.part}">
                ${one.mark()}
                <span class="settings-row__text">
                  <span class="settings-row__title">${escapeHtml(one.title)}</span>
                  ${one.value ? `<span class="settings-row__value muted small">${escapeHtml(one.value)}</span>` : ''}
                </span>
                <svg class="settings-row__go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg>
              </a>`,
          )
          .join('')}
      </div>`;
    return `
      ${flashHtml()}
      <nav class="settings-lists" aria-label="${escapeHtml(t('tab.settings'))}">
        ${card('you')}
        ${card('app')}
      </nav>
      ${appVersion() ? `<p class="settings-foot muted small">${escapeHtml(t('data.version', { version: appVersion() }))}</p>` : ''}`;
  }
  return `
    ${flashHtml()}
    <div class="spread page-head">
      ${backButtonHtml('#/settings')}
      <h1>${escapeHtml(page.title)}</h1>
    </div>
    <div class="settings-page ${page.panel ? 'settings-page--panel' : ''}">${page.html()}</div>`;
}

/**
 * The drawing of each line of Réglages, in the stroke of the Home marks
 * (styles.css, `.kind-mark`), each in its own colour.
 */
const SETTINGS_ART = {
  profile: '<circle cx="32" cy="23" r="11"/><path d="M12 54c2-11 10-17 20-17s18 6 20 17"/>',
  account: '<rect x="8" y="15" width="48" height="36" rx="6"/><path d="M11 19l21 17 21-17"/>',
  look: '<path d="M32 8a24 24 0 1 0 0 48c5 0 6-4 4-8s1-8 6-8h6c5 0 8-4 8-9C56 18 45 8 32 8z"/>'
    + '<circle cx="20" cy="30" r="3.5" class="hint__fill"/><circle cx="28" cy="19" r="3.5" class="hint__fill"/>'
    + '<circle cx="40" cy="19" r="3.5" class="hint__fill"/>',
  notify: '<path d="M18 44V30a14 14 0 0 1 28 0v14l5 6H13z"/><path d="M27 55a5.5 5.5 0 0 0 10 0"/>',
  lang: '<circle cx="32" cy="32" r="22"/><path d="M10 32h44M32 10c-9 9-9 35 0 44M32 10c9 9 9 35 0 44"/>',
  data: '<rect x="9" y="12" width="46" height="12" rx="3"/><path d="M13 24v23a5 5 0 0 0 5 5h28a5 5 0 0 0 5-5V24M26 34h12"/>',
};

function settingsMarkHtml(part) {
  return `<svg class="kind-mark kind-mark--set-${part}" viewBox="0 0 64 64" aria-hidden="true">${SETTINGS_ART[part]}</svg>`;
}

/** The pages there are on this device: no account nor notifications without a shared base. */
function settingsPages() {
  const name = myName();
  const session = state.remote ? account() : null;
  const mark = (part) => () => settingsMarkHtml(part);
  return [
    {
      part: 'profile',
      card: 'you',
      title: t('me.title'),
      value: name || t('settings.noName'),
      // The first name is shown as everywhere else in the app: its initial.
      mark: () => faceHtml(name, 'face--row') || settingsMarkHtml('profile'),
      html: meHtml,
    },
    state.remote && {
      part: 'account',
      card: 'you',
      title: t('account.title'),
      value: session ? session.email : t('settings.noAccount'),
      mark: mark('account'),
      html: accountHtml,
    },
    { part: 'look', card: 'app', title: t('look.title'), value: lookSummary(), mark: mark('look'), html: lookHtml, panel: true },
    state.remote && {
      part: 'notify',
      card: 'app',
      title: t('notify.title'),
      value: notifySummary(),
      mark: mark('notify'),
      html: notifyHtml,
      panel: true,
    },
    { part: 'lang', card: 'app', title: t('lang.title'), value: languageSummary(), mark: mark('lang'), html: languageHtml, panel: true },
    { part: 'data', card: 'app', title: t('home.data'), value: t('settings.dataValue'), mark: mark('data'), html: dataHtml },
  ].filter(Boolean);
}

/**
 * Réglages → Données, in cards by what one comes for: keep a copy (or bring
 * one back), open what was sent, give the app to someone; then whether new
 * things go to the group by themselves, and the version last.
 */
function dataHtml() {
  const organising = Object.keys(heldOrganiserSecrets()).length;
  const button = (id, label, extra = '') =>
    `<button type="button" class="button button--small ${extra}" id="${id}">${escapeHtml(label)}</button>`;
  return `
    <div class="stack">
      <p class="muted small">${escapeHtml(
        t(state.remote ? 'home.storedShared' : state.store ? 'home.storedCloud' : 'home.storedLocal'),
      )}</p>
      <section class="card stack data-card" aria-labelledby="data-backup-title">
        <h2 id="data-backup-title">${escapeHtml(t('data.backupTitle'))}</h2>
        <p class="muted small">${escapeHtml(t('data.holds', heldCounts()))}</p>
        ${organising ? `<p class="muted small" id="organiser-backup">${escapeHtml(t('data.organiserBackup', { count: organising }))}</p>` : ''}
        <div class="row">
          ${button('export', t('action.export'), 'button--primary')}
          ${button('import', t('action.import'))}
          ${button('import-paste', t('action.importPaste'))}
        </div>
        <input type="file" id="import-file" accept="application/json,.json" class="visually-hidden" tabindex="-1" aria-hidden="true" />
      </section>
      <section class="card stack data-card" aria-labelledby="data-open-title">
        <h2 id="data-open-title">${escapeHtml(t('data.openTitle'))}</h2>
        <p class="muted small">${escapeHtml(t('data.openHint'))}</p>
        <div class="row">
          ${button('open-link', t('action.openLink'))}
          ${button('claude-guide', t('claude.button'))}
        </div>
      </section>
      <section class="card stack data-card" aria-labelledby="data-share-title">
        <h2 id="data-share-title">${escapeHtml(t('data.shareTitle'))}</h2>
        <p class="muted small">${escapeHtml(t('data.shareHint'))}</p>
        <div class="row">
          ${button('share-app', t('action.shareApp'))}
          ${lots().length ? button('my-shares', t('lots.title', { count: lots().length }), 'button--ghost') : ''}
        </div>
      </section>
      ${
        state.remote && groups().length
          ? `<section class="card stack data-card">
               <label class="checkbox">
                 <input type="checkbox" id="auto-share" ${state.prefs.autoShare ? 'checked' : ''} />
                 ${escapeHtml(t('data.autoShare'))}
               </label>
               <p class="muted small">${escapeHtml(t('data.autoShareHint'))}</p>
             </section>`
          : ''
      }
      ${
        appVersion()
          ? `<div class="spread data-version">
               <p class="muted small">${escapeHtml(t('data.version', { version: appVersion() }))}</p>
               ${
                 'serviceWorker' in navigator
                   ? `<button type="button" class="button button--small button--ghost" id="look-update">
                        ${escapeHtml(t('data.lookForUpdate'))}
                      </button>`
                   : ''
               }
             </div>`
          : ''
      }
    </div>`;
}

/**
 * Paste an invitation into either field and both fill.
 *
 * Whatever lands in the name or the code box is read as a whole invitation
 * first: the message carries the name, the six digits and the link, and
 * selecting exactly one of them on a phone is the step people fail at. What is
 * not an invitation is left to paste normally.
 */
export function bindInvitationPaste(nameField, codeField) {
  if (!nameField || !codeField) return;
  const take = (event) => {
    const pasted = event.clipboardData?.getData('text') || '';
    const { name, code } = readInvite(pasted);
    if (!code && !name) return;
    event.preventDefault();
    if (name) nameField.value = name;
    if (code) codeField.value = code;
    // Where the paste landed is where the eye is; the other field is now
    // filled behind it, so the button is the only thing left to press.
    (code ? codeField : nameField).focus();
  };
  nameField.addEventListener('paste', take);
  codeField.addEventListener('paste', take);

  // Typed, or pasted by a route that skips the event: the digits are the only
  // thing this box is for.
  codeField.addEventListener('input', () => {
    const digits = codeField.value.replace(/[^0-9]/g, '').slice(0, 6);
    if (digits !== codeField.value) codeField.value = digits;
  });
}

export function bindOverview() {
  bindData();
  bindInAppWarning();

  view.querySelector('#me-save')?.addEventListener('click', () => {
    const name = setMyName(view.querySelector('#me-name').value);
    flash(name ? t('me.saved', { name }) : t('me.cleared'));
    render();
  });
  view.querySelectorAll('[data-profile-me]').forEach((chip) => {
    chip.addEventListener('click', () => {
      setMyNameIn(chip.dataset.profileGroup, chip.dataset.profileMe);
      render();
    });
  });
  view.querySelector('#me-name')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    view.querySelector('#me-save')?.click();
  });

  const joining = (line, message) => {
    line.textContent = message;
  };

  bindInvitationPaste(view.querySelector('#group-name'), view.querySelector('#group-code'));

  view.querySelector('#group-join')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const line = view.querySelector('#group-state');
    const name = view.querySelector('#group-name').value.trim();
    const code = readCode(view.querySelector('#group-code').value);
    if (!name) return joining(line, t('groups.needName'));
    if (!code) return joining(line, t('groups.needCode'));
    // Everything that can refuse without asking the database is refused before
    // the button goes dead, or a missing first name would leave it dead.
    if (!myName()) return joining(line, t('gate.needNameFirst'));

    button.disabled = true;
    joining(line, t('groups.checking'));
    const me = myName();

    // Already in this group: knocking again would hand this device a second,
    // ordinary key — and remembering it would throw away the one it holds,
    // which on the founder's phone is the only key that lets anyone in.
    const held = groupNamed(name);
    if (held) {
      let taken = 0;
      try {
        taken = await catchUpWith(held);
      } catch {
        button.disabled = false;
        return joining(line, t('groups.unsure'));
      }
      button.disabled = false;
      flash(taken
        ? t('join.alreadyCaughtUp', { name: held.name, count: taken })
        : t('join.alreadyUpToDate', { name: held.name }));
      render();
      return;
    }

    let answer = { status: 'unknown' };
    try {
      answer = await knockAs(name, code, me);
    } catch {
      button.disabled = false;
      return joining(line, t('groups.unsure'));
    }
    button.disabled = false;

    if (answer.status === 'busy') return joining(line, t('gate.busy'));
    if (answer.status === 'who') return joining(line, t('roster.whoNeeded'));
    if (answer.status !== 'waiting') return joining(line, t('groups.codeRefused'));

    rememberPending({
      ticket: answer.ticket,
      groupId: answer.id,
      groupName: answer.name || name,
      me: answer.me,
      at: Date.now(),
    });
    flash(t('gate.asked', { name: answer.name || name }));
    render();
  });

  view.querySelector('#group-code')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    view.querySelector('#group-join')?.click();
  });

  // The very first device of a group has no one to invite it: it starts from
  // the key the database printed in the SQL editor.
  view.querySelector('#group-paste')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const line = view.querySelector('#group-state');
    const key = view.querySelector('#group-key').value.trim();
    if (!key) return;
    // A return link pasted where a key goes: it brings this device back all the same.
    const backToken = backTokenFrom(key);
    if (backToken) return navigate(`#/back/${backToken}`);

    button.disabled = true;
    joining(line, t('groups.checking'));
    let group = null;
    try {
      group = await joinGroup(key);
    } catch {
      button.disabled = false;
      return joining(line, t('groups.unsure'));
    }
    button.disabled = false;
    if (!group) return joining(line, t('groups.refused'));

    flash(t('groups.joined', { name: group.name }));
    render();
  });

  view.querySelectorAll('[data-invite]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.invite);
      if (!group) return;

      // Two shapes, and the usual one first: a link good for the day that
      // several people can knock with, or one meant for a single person.
      const shape = await askInvitationShape();
      if (!shape) return;

      button.disabled = true;
      button.textContent = t('share.sending');
      let invitation = null;
      try {
        invitation = await state.remote.invite(group.key, shape.minutes, shape.uses);
      } catch (error) {
        flash(remoteReason(error), 'error');
        render();
        return;
      }
      if (!invitation) {
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      render();
      // Everything in one message: the group, the code in plain sight, the link
      // and how to install the app. It is the only thing the person will read —
      // they will not open a guide, and will remember nothing else.
      const url = joinLink(location, group.name, invitation.code);
      const days = Math.max(1, Math.round(invitation.minutes / (24 * 60)));
      await shareMessage({
        title: t('groups.inviteReady', { name: group.name }),
        hint: t('groups.inviteWhy'),
        message: t('groups.inviteText', { name: group.name, code: invitation.code, url, days }),
        url,
        code: invitation.code,
      });
    });
  });

  view.querySelectorAll('[data-admit], [data-refuse]').forEach((button) => {
    button.addEventListener('click', async () => {
      const admit = 'admit' in button.dataset;
      const group = groups().find((item) => item.id === (admit ? button.dataset.admit : button.dataset.refuse));
      if (!group) return;
      button.disabled = true;
      let status = 'unknown';
      try {
        status = await state.remote.answer(group.key, button.dataset.request, admit);
      } catch {
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      forgetGate(group.id);
      await loadGate(group);
      if (status === 'ok') flash(t('gate.admitted'));
      else if (status === 'refused') flash(t('gate.refused'));
      else flash(t('gate.gone'), 'error');
      render();
    });
  });

  // Who may let people in, decided from the app: the same thing the guide used to
  // ask for an `update` in the SQL editor for.
  view.querySelectorAll('[data-accounts]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.accounts);
      if (!group) return;
      const on = button.dataset.on === 'yes';
      const sure = await ask(t(on ? 'gate.accountsConfirmOn' : 'gate.accountsConfirmOff'),
        { confirmLabel: t(on ? 'gate.accountsOn' : 'gate.accountsOff'), danger: on });
      if (!sure) return;
      button.disabled = true;
      let status = 'unknown';
      try {
        // Requiring one takes this device signed in, its key the account's:
        // the account learns the key first.
        if (on) await syncAccount({ restore: false, force: true });
        status = await state.remote.setAccounts(group.key, on, on ? await accountToken() : null);
      } catch {
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      await refreshGroup(group);
      forgetGate(group.id);
      await loadGate(group);
      flash(t(status === 'ok' ? (on ? 'gate.accountsDoneOn' : 'gate.accountsDoneOff') : 'gate.accountsNeedMine'), status === 'ok' ? 'info' : 'error');
      render();
    });
  });

  view.querySelectorAll('[data-admits]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.admits);
      if (!group) return;
      const allow = button.dataset.allow === 'yes';
      const sure = await ask(t(allow ? 'gate.confirmGiveAdmits' : 'gate.confirmDropAdmits'),
        { confirmLabel: t(allow ? 'gate.giveAdmits' : 'gate.dropAdmits'), danger: !allow });
      if (!sure) return;

      button.disabled = true;
      let status = 'unknown';
      try {
        status = await state.remote.setAdmits(group.key, button.dataset.key, allow);
      } catch {
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      forgetGate(group.id);
      await loadGate(group);
      // This device may have just changed what it is allowed to do.
      await refreshGroup(group);
      if (status === 'ok') flash(t(allow ? 'gate.gaveAdmits' : 'gate.droppedAdmits'));
      else if (status === 'last') flash(t('gate.cutLast'), 'error');
      else flash(t('gate.gone'), 'error');
      render();
    });
  });

  view.querySelectorAll('[data-cut-link]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.cutLink);
      if (!group) return;
      if (!(await ask(t('back.confirmCutLink'), { confirmLabel: t('back.cutLink'), danger: true }))) return;
      button.disabled = true;
      let status = 'unknown';
      try {
        status = await state.remote.forgetLink(group.key, button.dataset.person);
      } catch {
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      forgetGate(group.id);
      await loadGate(group);
      flash(status === 'ok' ? t('back.cutLinkDone') : t('gate.gone'), status === 'ok' ? 'info' : 'error');
      render();
    });
  });

  view.querySelectorAll('[data-cut]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.cut);
      if (!group) return;
      const question = 'withLink' in button.dataset ? 'gate.confirmCutWithLink' : 'gate.confirmCut';
      if (!(await ask(t(question), { confirmLabel: t('gate.cut'), danger: true }))) return;
      let status = 'unknown';
      try {
        status = await state.remote.cutKey(group.key, button.dataset.key);
      } catch {
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      forgetGate(group.id);
      await loadGate(group);
      if (status === 'ok') flash(t('gate.cutDone'));
      else if (status === 'last') flash(t('gate.cutLast'), 'error');
      else flash(t('gate.gone'), 'error');
      render();
    });
  });

  view.querySelectorAll('[data-check]').forEach((button) => {
    button.addEventListener('click', async () => {
      const knock = pendings()[Number(button.dataset.check)];
      if (!knock) return;
      button.disabled = true;
      const status = await checkPending(knock);
      if (status === 'waiting') flash(t('gate.stillWaiting'));
      else if (status === null) flash(t('groups.unsure'), 'error');
      render();
    });
  });

  view.querySelectorAll('[data-drop]').forEach((button) => {
    button.addEventListener('click', async () => {
      const knock = pendings()[Number(button.dataset.drop)];
      if (!knock) return;
      if (!(await ask(t('gate.confirmDropMine', { name: knock.groupName }),
        { confirmLabel: t('gate.dropMine'), danger: true }))) return;
      forgetPending(knock.ticket);
      flash(t('gate.droppedMine', { name: knock.groupName }));
      render();
    });
  });

  // What the gatekeeper's blocks need, asked once and then kept.
  for (const group of showsGate() ? groups() : []) {
    if (group.admits === undefined) {
      refreshGroup(group).then((learnt) => {
        if (learnt && !isBusy() && showsGate()) render();
      });
      continue;
    }
    if (group.admits === false) continue;
    loadGate(group).then((learnt) => {
      if (learnt && !isBusy() && showsGate()) render();
    });
  }

  view.querySelectorAll('[data-catch-up]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.catchUp);
      if (!group) return;
      button.disabled = true;
      button.textContent = t('share.sending');
      let taken = 0;
      try {
        taken = await catchUpWith(group);
      } catch {
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      flash(taken ? t('groups.caughtUp', { count: taken }) : t('groups.upToDate'));
      render();
    });
  });

  // The key this device holds, readable again — so it can be kept somewhere safe,
  // or put into a second installation (the app on a home screen, a new phone)
  // without inviting anyone or asking anyone to accept anything.
  view.querySelectorAll('[data-my-link]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.myLink);
      if (!group) return;
      if (!(await ask(t('back.confirmMyLink'), { confirmLabel: t('back.myLink') }))) return;
      button.disabled = true;
      await showMyLink(group);
    });
  });

  view.querySelectorAll('[data-calendar]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.calendar);
      if (!group) return;
      // Disabled while the database is asked, and given back afterwards: the
      // dialog that opens does not redraw the page behind it, so a button left
      // disabled here would stay grey until something else redrew it.
      button.disabled = true;
      try {
        await showCalendar(group);
      } finally {
        button.disabled = false;
      }
    });
  });

  view.querySelectorAll('[data-cut-calendar]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.cutCalendar);
      if (!group) return;
      if (!(await ask(t('agenda.confirmCut'), { confirmLabel: t('agenda.cut'), danger: true }))) return;
      button.disabled = true;
      let answer = 'unknown';
      try {
        answer = await state.remote.forgetCalendar(group.key);
      } catch {
        button.disabled = false;
        flash(t('groups.unsure'), 'error');
        render();
        return;
      }
      flash(answer === 'ok' ? t('agenda.cutDone') : t('agenda.none'), answer === 'ok' ? 'info' : 'error');
      render();
    });
  });

  view.querySelectorAll('[data-show-key]').forEach((button) => {
    button.addEventListener('click', async () => {
      const group = groups().find((item) => item.id === button.dataset.showKey);
      if (!group) return;
      if (!(await ask(t('groups.confirmShowKey', { name: group.name }), { confirmLabel: t('groups.showKey') }))) return;
      showCopyDialog({
        title: t('groups.keyTitle', { name: group.name }),
        // Which key this is matters more than the key itself: the one printed at
        // the group's creation lets people in, every other one does not.
        hint: `${t('groups.keyWarning')} ${t(group.admits ? 'groups.keyAdmits' : 'groups.keyPlain')}`,
        text: group.key,
      });
    });
  });

  view.querySelectorAll('[data-leave]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!(await ask(t('groups.confirmLeave'), { confirmLabel: t('groups.leave'), danger: true }))) return;
      await leaveWithAccount(groups().find((group) => group.id === button.dataset.leave));
      forgetGroup(button.dataset.leave);
      render();
    });
  });
}

/* ------------------------------------------------------------- 3D view --- */

/**
 * Home's 3D view (view-holo.js, holo.js): a part of its own, fetched the
 * first time Home has something to show in it (later.js). Until it is here,
 * its place is kept, the size it will be, so that Home does not jump.
 */
function holoPart() {
  return laterPart('holo', () => import('./view-holo.js'));
}

function holoPlaceHtml() {
  const kinds = [state.lists, state.polls, state.games, state.spends, state.boards];
  if (!kinds.some((docs) => shownDocs(docs || []).length)) return '';
  const part = holoPart();
  if (part.module) return part.module.holoHtml();
  return '<section class="holo holo--waiting" id="holo-wait" aria-hidden="true"></section>';
}

/** Wire the 3D view once Home is drawn, or draw it in its place once it has come. */
export function bindHoloPlace() {
  if (!document.getElementById('holo') && !document.getElementById('holo-wait')) return;
  const part = holoPart();
  if (part.module) {
    part.module.bindHolo();
    return;
  }
  part.coming.then(
    (module) => {
      const wait = document.getElementById('holo-wait');
      if (!wait) return;
      wait.outerHTML = module.holoHtml();
      module.bindHolo();
    },
    () => document.getElementById('holo-wait')?.remove(),
  );
}
