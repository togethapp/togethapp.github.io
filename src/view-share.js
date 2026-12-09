/**
 * What every screen shares: the app's own dialogs (ask, makeDialog), the
 * copy-and-share sheet with its QR code, the export and import of everything
 * on the device, and the downloads.
 *
 * Split out of view-games.js so that the games themselves can be fetched only
 * once opened (src/later.js) while every other screen keeps these at hand.
 * Calls back into app.js only from inside functions.
 */

import { flash, pullGame, render, state } from './app.js';
import { escapeHtml } from './format.js';
import { navigate } from './routes.js';
import { dropDeleted, getPoll, pullPoll } from './view-polls.js';
import { getGame, getList, pullList } from './view-lists.js';
import { heldOrganiserSecrets, keyFor, organiserSecret, restoreOrganiserSecrets } from './view-groups.js';
import { openSet } from './view-lots.js';
import { isValidGame } from './model.js';
import { qrSvg, qrMatrix } from './qr.js';
import { isValidList } from './lists.js';
import { isValidPoll } from './polls.js';
import { isValidSpend } from './spends.js';
import { isValidBoard } from './ideas.js';
import { saveGames, saveLists, savePolls, saveSpends, saveBoards } from './storage.js';
import { backTokenFrom, gameIdFrom, listIdFrom, pollIdFrom, setIdFrom, joinFrom, wasDeleted } from './remote.js';
import { prefillLinkFrom } from './prefill.js';
import { t } from './i18n.js';

/**
 * A dialog made for one use. It takes itself off the page when it closes —
 * including when Escape closes it, which is the case that otherwise leaves
 * orphans behind: duplicate ids, and radio buttons quietly sharing a group
 * with the dialog opened before them.
 */
export function makeDialog(className = 'dialog') {
  const dialog = document.createElement('dialog');
  dialog.className = className;
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  return dialog;
}

/**
 * Ask a yes/no question.
 *
 * Not the browser's own confirm dialog: a sandboxed page — the app embedded
 * in another site — is refused browser modals, and the call then returns
 * false without ever asking, so every action behind one silently does
 * nothing. A `<dialog>` is ordinary DOM and works everywhere.
 */
export function ask(message, { confirmLabel, danger = false } = {}) {
  return new Promise((resolve) => {
    const dialog = makeDialog('dialog dialog--ask');
    dialog.innerHTML = `
      <div class="stack">
        <p class="ask-message"></p>
        <div class="row">
          <button type="button" class="button ${danger ? 'button--danger' : 'button--primary'}"
                  data-answer="yes"></button>
          <button type="button" class="button" data-answer="no"></button>
        </div>
      </div>`;
    dialog.querySelector('.ask-message').textContent = message;
    dialog.querySelector('[data-answer="yes"]').textContent = confirmLabel || t('action.save');
    dialog.querySelector('[data-answer="no"]').textContent = t('action.cancel');

    let settled = false;
    const finish = (answer) => {
      if (settled) return;
      settled = true;
      resolve(answer);
      dialog.close();
    };

    dialog.querySelector('[data-answer="yes"]').addEventListener('click', () => finish(true));
    dialog.querySelector('[data-answer="no"]').addEventListener('click', () => finish(false));
    // Escape, or a close from anywhere else, means no.
    dialog.addEventListener('close', () => finish(false));

    dialog.showModal();
    dialog.querySelector('[data-answer="no"]').focus();
  });
}

/**
 * Some hosts (a sandboxed page, for instance) silently ignore a download a
 * page starts by itself. Where that is the case the build sets
 * MARQUE_POINTS_EXPORT_MODE = 'copy' and the data is shown to be copied
 * instead, so the button never looks like it did nothing.
 */
export const EXPORT_MODE = globalThis.MARQUE_POINTS_EXPORT_MODE === 'copy' ? 'copy' : 'download';

export function exportGames() {
  const json = JSON.stringify(
    {
      version: 1,
      games: state.games,
      lists: state.lists,
      polls: state.polls,
      spends: state.spends,
      boards: state.boards,
      // The organiser's secrets, for the polls in this file: they live on this
      // device alone, and a phone replaced, or Safari clearing the app after
      // a few weeks unopened, would leave those polls with no one to set
      // their date or close them. Group keys stay out, as always.
      organiser: heldOrganiserSecrets(),
    },
    null,
    2,
  );
  if (EXPORT_MODE === 'copy') {
    showExportDialog(json);
    return;
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `marque-points-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function showExportDialog(json) {
  showCopyDialog({ title: t('export.title'), hint: t('export.hint'), text: json });
}

/**
 * A QR code sized to whole pixels per module: a fractional size blurs the
 * edges and readers give up — something a reference encoder does too.
 */
function qrFor(text) {
  const modules = qrMatrix(text);
  if (!modules) return null;
  const side = modules.length + 8;
  const scale = Math.max(4, Math.floor(260 / side));
  return qrSvg(text, { size: side * scale });
}

export function showCopyDialog({
  title,
  hint,
  text: content,
  qr = false,
  // The QR carries the link, while the box shows the whole message: a QR of a
  // twelve-line message is unreadable, and a link is what a camera is for.
  qrText = null,
  code = null,
  send = false,
  // A lot's code is a second secret, to be sent by another route; an
  // invitation's is already inside the link, and saying otherwise would be
  // advice nobody can follow.
  codeLabel = 'shareSet.codeLabel',
  codeHint = 'shareSet.codeApart',
}) {
  let dialog = document.getElementById('export-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'export-dialog';
    dialog.className = 'dialog';
    dialog.innerHTML = `
      <div class="stack">
        <h2 id="export-title"></h2>
        <p class="muted small" id="export-hint"></p>
        <div class="code-box" id="export-code" hidden>
          <span class="code-box__label" id="export-code-label"></span>
          <strong class="code-box__value" id="export-code-value"></strong>
          <span class="muted small" id="export-code-hint"></span>
        </div>
        <div id="export-qr" class="qr" hidden></div>
        <textarea id="export-text" readonly rows="12"></textarea>
        <div class="row">
          <button type="button" class="button button--primary" id="export-copy"></button>
          <button type="button" class="button" id="export-send" hidden></button>
          <button type="button" class="button" id="export-close"></button>
        </div>
      </div>`;
    document.body.append(dialog);

    dialog.querySelector('#export-close').addEventListener('click', () => dialog.close());
    // Sending hands over what the box holds. A bare link goes as a link: for
    // a lot that is the whole point — its code travels by another route — and
    // for an invitation the code is in the link already, on purpose. A
    // message goes whole, as text: it carries its link, and handed it again
    // as `url`, iOS and Android would add it a second time (see shareMessage).
    dialog.querySelector('#export-send').addEventListener('click', async () => {
      const content = dialog.querySelector('#export-text').value.trim();
      try {
        await navigator.share(/\s/.test(content)
          ? { title: t('app.title'), text: content }
          : { title: t('app.title'), text: t('shareSet.text'), url: content });
      } catch {
        // Cancelled, or refused: the text and its code are still on screen.
      }
    });
    dialog.querySelector('#export-copy').addEventListener('click', async (event) => {
      // Hold on to the button: currentTarget is null once the handler awaits.
      const button = event.currentTarget;
      const text = dialog.querySelector('#export-text');
      text.select();

      // Where the clipboard is blocked the promise can also simply never
      // settle, so the button answers on its own after a moment rather than
      // looking dead. The text is selected either way.
      const copied = await Promise.race([
        Promise.resolve(navigator.clipboard?.writeText(text.value)).then(() => true, () => false),
        new Promise((done) => setTimeout(() => done(false), 600)),
      ]);
      button.textContent = copied ? t('export.copied') : t('export.copyByHand');
    });
  }

  dialog.querySelector('#export-title').textContent = title;
  dialog.querySelector('#export-hint').textContent = hint;
  const text = dialog.querySelector('#export-text');
  text.value = content;
  text.setAttribute('aria-label', title);

  const image = dialog.querySelector('#export-qr');
  const svg = qr ? qrFor(qrText || content) : null;
  image.innerHTML = svg || '';
  image.hidden = !svg;
  if (svg) image.setAttribute('aria-label', t('share.qrLabel'));
  const box = dialog.querySelector('#export-code');
  box.hidden = !code;
  if (code) {
    dialog.querySelector('#export-code-label').textContent = t(codeLabel);
    dialog.querySelector('#export-code-value').textContent = code;
    dialog.querySelector('#export-code-hint').textContent = t(codeHint);
  }

  const sendButton = dialog.querySelector('#export-send');
  sendButton.hidden = !(send && navigator.share);
  sendButton.textContent = t('shareSet.send');

  dialog.querySelector('#export-copy').textContent = t('action.copy');
  dialog.querySelector('#export-close').textContent = t('action.close');
  dialog.showModal();
  // After opening, not before: opening the dialog puts the caret at the end of
  // the box, and a message longer than it then starts on its last line — which
  // reads as if the beginning were missing.
  text.scrollTop = 0;
}

/**
 * Take in an export, from wherever it came. Games already here are left
 * alone — importing twice must not double everything.
 */
export function importGames(source) {
  let parsed = null;
  try {
    parsed = JSON.parse(source);
  } catch {
    flash(t('home.importFailed'), 'error');
    return false;
  }

  const all = Array.isArray(parsed)
    ? parsed
    : [
        ...(parsed?.games || []), ...(parsed?.lists || []), ...(parsed?.polls || []), ...(parsed?.spends || []),
        ...(parsed?.boards || []),
      ];
  const games = all.filter(isValidGame);
  const lists = all.filter(isValidList);
  const polls = all.filter(isValidPoll);
  const spends = all.filter(isValidSpend);
  const boards = all.filter(isValidBoard);
  if (!games.length && !lists.length && !polls.length && !spends.length && !boards.length) {
    flash(t('home.importFailed'), 'error');
    return false;
  }

  // First, so that what is sent below goes with its organiser — and for the
  // polls already here too: after a reinstall, the group brings the polls
  // back, but only a backup brings back the right to set them.
  const organising = restoreOrganiserSecrets(Array.isArray(parsed) ? null : parsed?.organiser);

  const knownGames = new Set(state.games.map((game) => game.id));
  const freshGames = games.filter((game) => !knownGames.has(game.id));
  state.games = [...state.games, ...freshGames];
  saveGames(state.games);

  const knownLists = new Set(state.lists.map((list) => list.id));
  const freshLists = lists.filter((list) => !knownLists.has(list.id));
  state.lists = [...state.lists, ...freshLists];
  saveLists(state.lists);

  const knownPolls = new Set(state.polls.map((poll) => poll.id));
  const freshPolls = polls.filter((poll) => !knownPolls.has(poll.id));
  state.polls = [...state.polls, ...freshPolls];
  savePolls(state.polls);

  const knownSpends = new Set(state.spends.map((spend) => spend.id));
  const freshSpends = spends.filter((spend) => !knownSpends.has(spend.id));
  state.spends = [...state.spends, ...freshSpends];
  saveSpends(state.spends);

  const knownBoards = new Set(state.boards.map((board) => board.id));
  const freshBoards = boards.filter((board) => !knownBoards.has(board.id));
  state.boards = [...state.boards, ...freshBoards];
  saveBoards(state.boards);

  for (const document_ of [...freshGames, ...freshLists, ...freshPolls, ...freshSpends, ...freshBoards]) {
    if (state.store) void state.store.save(document_);
    if (state.remote && document_.shared) {
      // A backup older than a deletion must not bring the thing back for everyone.
      state.remote.put(document_, keyFor(document_), organiserSecret(document_.id))
        .catch((error) => wasDeleted(error) && dropDeleted(document_.id));
    }
  }
  const count = freshGames.length + freshLists.length + freshPolls.length + freshSpends.length + freshBoards.length;
  flash(organising
    ? t('home.importOrganiser', { count, polls: organising })
    : t('home.importDone', { count }));
  return true;
}

/**
 * Paste an export in. A phone cannot easily hand a file to a web page, and an
 * app installed on the home screen keeps its own storage — so this is how
 * games move from one to the other.
 */
export function openPasteDialog() {
  const dialog = makeDialog();
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('paste.title'))}</h2>
      <p class="muted small">${escapeHtml(t('paste.hint'))}</p>
      <textarea id="paste-text" rows="8" aria-label="${escapeHtml(t('paste.title'))}"></textarea>
      <p class="banner banner--warn" id="paste-error" hidden></p>
      <div class="row">
        <button type="button" class="button button--primary" id="paste-import">${escapeHtml(t('action.import'))}</button>
        <button type="button" class="button" id="paste-cancel">${escapeHtml(t('action.cancel'))}</button>
      </div>
    </div>`;

  const close = () => dialog.close();
  dialog.querySelector('#paste-cancel').addEventListener('click', close);
  dialog.querySelector('#paste-import').addEventListener('click', () => {
    const value = dialog.querySelector('#paste-text').value.trim();
    if (!value) return;
    if (!importGames(value)) {
      const error = dialog.querySelector('#paste-error');
      error.textContent = t('home.importFailed');
      error.hidden = false;
      return;
    }
    close();
    render();
  });

  dialog.showModal();
  dialog.querySelector('#paste-text').focus();
}

/**
 * Open a shared game from its link.
 *
 * The database can only be asked for a game by its exact id — that is what
 * keeps anyone from listing someone else's games, and it means a game already
 * in the database still has to be *named* to be found. On a phone there is no
 * other way in: tapping a link opens the browser, never the installed app,
 * which has no address bar of its own.
 */
export function openLinkDialog() {
  const dialog = makeDialog();
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('openLink.title'))}</h2>
      <p class="muted small">${escapeHtml(t('openLink.hint'))}</p>
      <textarea id="link-text" rows="3" aria-label="${escapeHtml(t('openLink.title'))}"></textarea>
      <p class="banner banner--warn" id="link-error" hidden></p>
      <div class="row">
        <button type="button" class="button button--primary" id="link-open">${escapeHtml(t('openLink.open'))}</button>
        <button type="button" class="button" id="link-cancel">${escapeHtml(t('action.cancel'))}</button>
      </div>
    </div>`;

  const close = () => dialog.close();
  const fail = (message) => {
    const error = dialog.querySelector('#link-error');
    error.textContent = message;
    error.hidden = false;
    dialog.querySelector('#link-open').disabled = false;
    dialog.querySelector('#link-open').textContent = t('openLink.open');
  };

  dialog.querySelector('#link-cancel').addEventListener('click', close);
  dialog.querySelector('#link-open').addEventListener('click', async (event) => {
    const pasted = dialog.querySelector('#link-text').value;

    // A link to a whole set of games is pasted here too: on a phone the
    // installed app has no address bar, so this is the only way in.
    // An invitation pasted rather than tapped: the same screen, prefilled.
    const invitation = joinFrom(pasted);
    if (invitation) {
      close();
      navigate(`#/join/${invitation.code}/${encodeURIComponent(invitation.name)}`);
      return;
    }

    // A return link, pasted: on an iPhone the installed app is never handed a
    // link, so this is the only way it can use one.
    const backToken = backTokenFrom(pasted);
    if (backToken) {
      close();
      navigate(`#/back/${backToken}`);
      return;
    }

    // A form filled in elsewhere (by Claude, say): opened here, in the
    // installed app, rather than in the browser the link would open in.
    const form = prefillLinkFrom(pasted);
    if (form) {
      close();
      navigate(form);
      return;
    }

    const setId = setIdFrom(pasted);
    if (setId) {
      event.currentTarget.disabled = true;
      event.currentTarget.textContent = t('share.sending');
      await openSet(setId);
      close();
      navigate('#/');
      return;
    }

    const listId = listIdFrom(pasted);
    if (listId) {
      event.currentTarget.disabled = true;
      event.currentTarget.textContent = t('share.sending');
      if (!getList(listId) && !(await pullList(listId))) return fail(t('openLink.notFound'));
      close();
      navigate(`#/list/${listId}`);
      return;
    }

    const pollId = pollIdFrom(pasted);
    if (pollId) {
      event.currentTarget.disabled = true;
      event.currentTarget.textContent = t('share.sending');
      if (!getPoll(pollId) && !(await pullPoll(pollId))) return fail(t('openLink.notFound'));
      close();
      navigate(`#/poll/${pollId}`);
      return;
    }

    const id = gameIdFrom(pasted);
    if (!id) return fail(t('openLink.noId'));

    event.currentTarget.disabled = true;
    event.currentTarget.textContent = t('share.sending');

    if (getGame(id)) {
      close();
      navigate(`#/game/${id}`);
      return;
    }
    // A bare identifier says nothing about what it stands for.
    if (await pullGame(id)) {
      close();
      navigate(`#/game/${id}`);
      return;
    }
    if (await pullList(id)) {
      close();
      navigate(`#/list/${id}`);
      return;
    }
    if (await pullPoll(id)) {
      close();
      navigate(`#/poll/${id}`);
      return;
    }
    return fail(t('openLink.notFound'));
  });

  dialog.showModal();
  dialog.querySelector('#link-text').focus();
}

/**
 * Hand a link over the easy way when the device offers one — one tap to a
 * message — and fall back to the text with its QR code everywhere else.
 */
/**
 * Hand over a whole message rather than a bare link.
 *
 * An invitation is not a link with a sentence around it: it is a name, a code,
 * a link and how to install the app, and all four have to survive the trip.
 * The message already carries the link, so it goes alone: handed `url` as
 * well, iOS and Android add the link a second time under the text. Where
 * navigator.share is absent, the message is on screen in one block, ready to
 * copy.
 */
export async function shareMessage({ title, hint, message, url, code = null }) {
  if (navigator.share) {
    try {
      await navigator.share({ title: t('app.title'), text: message.includes(url) ? message : `${message}\n${url}` });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  // The six digits stay in their own box, big, above the message: they are
  // what gets read out over the phone when the link will not go through.
  showCopyDialog({
    title,
    hint,
    text: message,
    qr: true,
    qrText: url,
    code,
    codeLabel: 'groups.codeLabel',
    codeHint: 'groups.codeInLink',
  });
}

export async function shareUrl({ url, title, hint, text, code = null, codeLabel, codeHint }) {
  if (navigator.share) {
    try {
      await navigator.share({ title: t('app.title'), text, url });
      return;
    } catch (error) {
      // Cancelling is not a failure, and nothing should be shown for it.
      if (error?.name === 'AbortError') return;
      // Anything else: fall through to the text everyone can copy.
    }
  }
  showCopyDialog({ title, hint, text: url, qr: true, code, codeLabel, codeHint });
}

/** Hand the viewer a file. Where the page is not allowed to, nothing happens. */
export function download(filename, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** A safe-ish file name from any title: letters, digits, and what joins them. */
export function fileName(title) {
  const base = String(title || '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return base || 'together';
}
