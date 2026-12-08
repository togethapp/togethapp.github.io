/**
 * Lots of games shared with a code, and sharing the app itself: making a lot,
 * the list of one's own, and opening one received.
 *
 * Split out of view-groups.js. Calls back into app.js only from inside
 * functions, so the two may import each other.
 */

import { flash, pullAny, render, state } from './app.js';
import { appLink, documentTitle, escapeHtml, formatDate } from './format.js';
import { getPoll } from './view-polls.js';
import { getGame, getList } from './view-lists.js';
import { ask, makeDialog, shareUrl, showCopyDialog } from './view-share.js';
import { uid } from './model.js';
import { saveGames, saveLists, savePolls, savePrefs } from './storage.js';
import { setLink } from './remote.js';
import { canSeal, newCode, readCode, seal, unseal } from './lock.js';
import { t } from './i18n.js';
import { groups, organiserSecret, askGroup } from './view-groups.js';

/* ------------------------------------------------------------------- lots --- */

/**
 * The lots shared from this device, newest first. Their codes are kept so a
 * code can be read again later, and so a lot can be revoked — both of which
 * are the point of the sharing key: the shares stay in one pair of hands.
 */
export function lots() {
  const value = state.prefs.lots;
  return Array.isArray(value) ? value.filter((lot) => lot && typeof lot.id === 'string') : [];
}

/**
 * Remembered shares are kept generously: the entry is the only record of a
 * lot's id and its code, so dropping one leaves a live share that can never be
 * read again nor revoked. Two hundred of them weigh some twenty kilobytes, and
 * nobody shares two hundred times.
 */
const LOTS_KEPT = 200;

function rememberLot(lot) {
  state.prefs = { ...state.prefs, lots: [lot, ...lots()].slice(0, LOTS_KEPT) };
  savePrefs(state.prefs);
}

function forgetLot(id) {
  state.prefs = { ...state.prefs, lots: lots().filter((lot) => lot.id !== id) };
  savePrefs(state.prefs);
}

/** Why the database refused, in words that say what to do about it. */
export function remoteReason(error) {
  const text = String(error?.message || '');
  // "That function does not exist" has two causes, and they call for opposite
  // things: the database has not been brought up to date, or this copy of the app
  // has not. Only whoever set the database up can do the first, so the message
  // names both and points at the update button rather than at the SQL guide.
  if (error?.status === 404 || /PGRST202/.test(text)) {
    return t(groups().some((group) => group.admits) ? 'shareApp.needsSql' : 'shareApp.needsUpdate');
  }
  if (/cle de (partage|groupe)/i.test(text)) return t('groups.refused');
  return t('shareApp.failed');
}

/* --------------------------------------------------------- sharing the app --- */

/**
 * Share the app, on its own or carrying games.
 *
 * A link cannot carry the games themselves: ten of them would make an address
 * no one could paste and no QR code could hold. So the games are sent to the
 * shared database — which is what makes them openable elsewhere anyway — and
 * the link carries one short identifier standing for the lot.
 *
 * A lot is not something anyone may create: the database asks for the sharing
 * key first, and that key lives only on the devices its holder typed it into.
 * Opening one asks the receiver for a six-digit code, drawn afresh for every
 * share — so a link passed on to someone else is worth nothing on its own.
 */
export function openShareAppDialog() {
  // Games and lists travel together: they are documents of the same kind to
  // the database, and "everything I have" is what the link is asked for.
  const games = [...state.games, ...state.lists, ...state.polls, ...state.spends, ...state.boards].sort((a, b) => b.updatedAt - a.updatedAt);
  const held = groups();
  // Without a shared database there is nothing to attach: the app alone, then.
  if (!state.remote || !games.length) {
    void shareUrl({
      url: appLink(),
      title: t('shareApp.title'),
      hint: t('shareApp.hint'),
      text: t('shareApp.text'),
    });
    return;
  }

  const off = held.length ? '' : ' disabled';
  const dialog = makeDialog();
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('shareApp.title'))}</h2>
      <div class="stack stack--tight" role="radiogroup" aria-label="${escapeHtml(t('shareApp.title'))}">
        <label class="choice">
          <input type="radio" name="share-kind" value="app" checked />
          <span>${escapeHtml(t('shareApp.kindApp'))}<span class="muted small"> — ${escapeHtml(t('shareApp.kindAppHint'))}</span></span>
        </label>
        <label class="choice${held.length ? '' : ' choice--off'}">
          <input type="radio" name="share-kind" value="all"${off} />
          <span>${escapeHtml(t('shareApp.kindAll', { count: games.length }))}</span>
        </label>
        <label class="choice${held.length ? '' : ' choice--off'}">
          <input type="radio" name="share-kind" value="some"${off} />
          <span>${escapeHtml(t('shareApp.kindSome'))}</span>
        </label>
      </div>

      ${held.length ? '' : `<p class="banner">${escapeHtml(t('groups.needOne'))}</p>`}

      <div class="stack stack--tight" id="share-pick" hidden>
        <p class="muted small">${escapeHtml(t('shareApp.pickHint'))}</p>
        ${games
          .map(
            (game) => `
              <label class="choice">
                <input type="checkbox" data-share-id="${escapeHtml(game.id)}" />
                <span>${escapeHtml(documentTitle(game))}<span class="muted small"> — ${escapeHtml(formatDate(game.updatedAt))}</span></span>
              </label>`,
          )
          .join('')}
      </div>

      <p class="muted small" id="share-note" hidden>${escapeHtml(t('shareApp.note'))}</p>
      <p class="banner banner--warn" id="share-error" hidden></p>
      <div class="row">
        <button type="button" class="button button--primary" id="share-make">${escapeHtml(t('shareApp.make'))}</button>
        <button type="button" class="button" id="share-cancel">${escapeHtml(t('action.cancel'))}</button>
      </div>
    </div>`;

  const close = () => dialog.close();
  const button = dialog.querySelector('#share-make');
  const error = dialog.querySelector('#share-error');
  const kind = () => dialog.querySelector('input[name="share-kind"]:checked').value;

  const refresh = () => {
    dialog.querySelector('#share-pick').hidden = kind() !== 'some';
    dialog.querySelector('#share-note').hidden = kind() === 'app';
    error.hidden = true;
  };
  dialog.querySelectorAll('input[name="share-kind"]').forEach((input) => {
    input.addEventListener('change', refresh);
  });

  const fail = (message) => {
    error.textContent = message;
    error.hidden = false;
    button.disabled = false;
    button.textContent = t('shareApp.make');
  };

  dialog.querySelector('#share-cancel').addEventListener('click', close);
  button.addEventListener('click', async () => {
    const choice = kind();
    if (choice === 'app') {
      close();
      void shareUrl({
        url: appLink(),
        title: t('shareApp.title'),
        hint: t('shareApp.hint'),
        text: t('shareApp.text'),
      });
      return;
    }

    const chosen =
      choice === 'all'
        ? games
        : [...dialog.querySelectorAll('input[data-share-id]:checked')]
            .map((input) =>
              getGame(input.dataset.shareId) || getList(input.dataset.shareId) || getPoll(input.dataset.shareId))
            .filter(Boolean);
    if (!chosen.length) return fail(t('shareApp.pickNone'));

    button.disabled = true;
    button.textContent = t('share.sending');

    const setId = uid('lot');
    const code = newCode();
    const ids = chosen.map((game) => game.id);
    const group = await askGroup();
    if (!group) return fail(t('groups.needOne'));

    try {
      // The key first, and only then the documents: a key the database no
      // longer recognises must not cost an evening its privacy on the way to
      // being told so.
      if (!(await state.remote.groupOf(group.key))) return fail(t('groups.refused'));
      // Sealed where the browser can: then the stored lot holds no identifier
      // at all, only their encrypted form.
      const contents = canSeal() ? { sealed: await seal(ids, code) } : { ids };
      await shareGames(chosen, group);
      await state.remote.putSet(setId, contents, code, group.key);
    } catch (error_) {
      return fail(remoteReason(error_));
    }

    rememberLot({ id: setId, code, count: chosen.length, createdAt: Date.now() });
    close();
    // The games are shared now, and the share is remembered: the list shows it.
    render();
    showLotLink(setId, code, chosen.length);
  });

  dialog.showModal();
}

/**
 * The link and its code, side by side but never in the same message: the link
 * is what gets sent, the code is what is said out loud. Copying the link alone
 * is what the button does, on purpose.
 */
function showLotLink(setId, code, count) {
  showCopyDialog({
    title: t('shareSet.title'),
    hint: t('shareSet.hint', { count }),
    text: setLink(location, setId),
    qr: true,
    code,
    send: true,
  });
}

/**
 * Put every one of these games in the shared database, marking as shared those
 * that were not — a link that hands over a game no one sent would open nothing.
 */
async function shareGames(games, group) {
  try {
    for (const document_ of games) {
      const next = document_.shared
        ? document_
        : { ...document_, shared: true, groupId: group.id, updatedAt: Date.now() };
      await state.remote.put(next, group.key, organiserSecret(next.id));
      if (next === document_) continue;
      state.games = state.games.map((item) => (item.id === next.id ? next : item));
      state.lists = state.lists.map((item) => (item.id === next.id ? next : item));
      state.polls = state.polls.map((item) => (item.id === next.id ? next : item));
      if (state.store) void state.store.save(next);
    }
  } finally {
    // Whatever went through is written down, so a failure halfway is not lost.
    saveGames(state.games);
    saveLists(state.lists);
    savePolls(state.polls);
  }
}

/* --------------------------------------------------------- my own shares --- */

/**
 * The shares made from this device: their code, to read again, and a way to
 * revoke them. Revoking takes the sharing key, so a link handed out can be
 * taken back — by its author, and by nobody else.
 */
export function openMySharesDialog() {
  const dialog = makeDialog();
  const close = () => dialog.close();

  const draw = () => {
    const mine = lots();
    dialog.innerHTML = `
      <div class="stack">
        <h2>${escapeHtml(t('lots.title', { count: mine.length }))}</h2>
        <p class="muted small">${escapeHtml(t('lots.hint'))}</p>
        <p class="banner banner--warn" id="lots-error" hidden></p>
        ${
          mine.length
            ? `<div class="stack stack--tight">${mine
                .map(
                  (lot) => `
                    <div class="lot">
                      <div>
                        <span class="lot__code">${escapeHtml(lot.code || '······')}</span>
                        <span class="muted small">${escapeHtml(t('lots.line', {
                          count: lot.count || 0,
                          date: formatDate(lot.createdAt || Date.now()),
                        }))}</span>
                      </div>
                      <div class="row">
                        <button type="button" class="button button--small" data-lot-link="${escapeHtml(lot.id)}">${escapeHtml(t('lots.link'))}</button>
                        <button type="button" class="button button--small button--ghost" data-lot-revoke="${escapeHtml(lot.id)}">${escapeHtml(t('lots.revoke'))}</button>
                      </div>
                    </div>`,
                )
                .join('')}</div>`
            : `<p class="muted small">${escapeHtml(t('lots.empty'))}</p>`
        }
        <div class="row">
          <button type="button" class="button" id="lots-close">${escapeHtml(t('action.close'))}</button>
        </div>
      </div>`;

    dialog.querySelector('#lots-close').addEventListener('click', close);

    dialog.querySelectorAll('[data-lot-link]').forEach((node) => {
      node.addEventListener('click', () => {
        const lot = lots().find((item) => item.id === node.dataset.lotLink);
        if (lot) showLotLink(lot.id, lot.code, lot.count || 0);
      });
    });

    dialog.querySelectorAll('[data-lot-revoke]').forEach((node) => {
      node.addEventListener('click', async () => {
        const id = node.dataset.lotRevoke;
        if (!(await ask(t('lots.confirmRevoke'), { confirmLabel: t('lots.revoke'), danger: true }))) return;
        node.disabled = true;
        node.textContent = t('share.sending');
        let gone = false;
        try {
          gone = await state.remote.forgetSet(id, groups()[0]?.key || '');
        } catch (error) {
          const line = dialog.querySelector('#lots-error');
          line.textContent = remoteReason(error);
          line.hidden = false;
          node.disabled = false;
          node.textContent = t('lots.revoke');
          return;
        }
        // Not there any more either way: stop remembering it.
        forgetLot(id);
        draw();
        if (!gone) {
          const line = dialog.querySelector('#lots-error');
          line.textContent = t('lots.alreadyGone');
          line.hidden = false;
        }
        render();
      });
    });
  };

  draw();
  dialog.showModal();
}

/* ------------------------------------------------- opening a shared lot --- */

/**
 * Ask for the six-digit code, and give back the game ids it unlocks.
 *
 * The database allows ten wrong answers, then closes that lot for good — which
 * is what makes six digits enough to be worth typing. Resolves null when the
 * person gives up, or when the answer leaves nothing to try again with.
 */
function askLotCode(id) {
  return new Promise((resolve) => {
    const dialog = makeDialog('dialog dialog--ask');
    dialog.innerHTML = `
      <div class="stack">
        <h2>${escapeHtml(t('shareSet.codeTitle'))}</h2>
        <p class="muted small">${escapeHtml(t('shareSet.codeHint'))}</p>
        <input type="text" id="lot-code" class="code-input" inputmode="numeric" autocomplete="one-time-code"
               maxlength="7" aria-label="${escapeHtml(t('shareSet.codeTitle'))}" />
        <p class="banner banner--warn" id="lot-error" hidden></p>
        <div class="row">
          <button type="button" class="button button--primary" id="lot-open">${escapeHtml(t('openLink.open'))}</button>
          <button type="button" class="button" id="lot-cancel">${escapeHtml(t('action.cancel'))}</button>
        </div>
      </div>`;

    const button = dialog.querySelector('#lot-open');
    const error = dialog.querySelector('#lot-error');
    const done = (value) => { resolve(value); dialog.close(); };
    // Escape closes a dialog without asking anyone: whoever is waiting on this
    // promise must be told, or the view stays on "fetching" for good.
    dialog.addEventListener('close', () => resolve(null));
    const fail = (message) => {
      error.textContent = message;
      error.hidden = false;
      button.disabled = false;
      button.textContent = t('openLink.open');
      dialog.querySelector('#lot-code').select();
    };

    dialog.querySelector('#lot-cancel').addEventListener('click', () => done(null));
    button.addEventListener('click', async () => {
      const code = readCode(dialog.querySelector('#lot-code').value);
      if (!code) return fail(t('shareSet.badCode'));

      button.disabled = true;
      button.textContent = t('share.sending');

      let answer = null;
      try {
        answer = await state.remote.openSet(id, code);
      } catch (error_) {
        return fail(remoteReason(error_));
      }

      if (answer.status === 'wrong') return fail(t('shareSet.wrongCode', { left: answer.left }));
      if (answer.status === 'locked') {
        flash(t('shareSet.locked'), 'error');
        return done(null);
      }
      if (answer.status !== 'ok') {
        flash(t('shareSet.notFound'), 'error');
        return done(null);
      }

      const ids = answer.contents?.sealed
        ? await unseal(answer.contents.sealed, code)
        : answer.contents?.ids;
      const clean = Array.isArray(ids) ? ids.filter((value) => typeof value === 'string') : [];
      // The code was right, so a lot that will not open is a lot this browser
      // cannot unseal — over http, where Web Crypto is not offered.
      if (!clean.length) return fail(t('shareSet.cannotUnseal'));
      done(clean);
    });

    dialog.showModal();
    dialog.querySelector('#lot-code').focus();
  });
}

/**
 * Take in a lot of games from its link: the code, then the list, then each
 * game.
 *
 * A game already here is merged rather than replaced, exactly as a single
 * shared game is, so opening the link twice costs nothing and opening it while
 * a game is in progress loses no round.
 */
export async function openSet(id) {
  if (!state.remote) {
    flash(t('shareSet.noDatabase'), 'error');
    return;
  }

  const ids = await askLotCode(id);
  if (!ids) return;

  // Everything, even what is already here: the point of a lot shared again is
  // to bring what has happened since, and pulling merges rather than replaces.
  for (const id_ of ids) await pullAny(id_);

  const held = ids.filter((id_) => getGame(id_) || getList(id_) || getPoll(id_)).length;
  if (!held) {
    flash(t('shareSet.notFound'), 'error');
    return;
  }
  flash(
    held === ids.length
      ? t('shareSet.opened', { count: held })
      : t('shareSet.openedSome', { count: held, total: ids.length }),
  );
}
