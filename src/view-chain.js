/**
 * The chain on screen: the dialogs that attach a document to another, gather
 * others under it, or link two of them (dashboard.js keeps the rules).
 *
 * Split out of view-groups.js. Calls back into app.js only from inside
 * functions, so the two may import each other.
 */

import { flash } from './app.js';
import { chainLabelShort } from './view-bits.js';
import { chainLabel, chainOf, documentTitle, escapeHtml, everything } from './format.js';
import { replacePoll, replaceSpend } from './view-polls.js';
import { replaceGame, replaceList } from './view-lists.js';
import { replaceBoard } from './view-ideas.js';
import { makeDialog } from './view-share.js';
import {
  attach, attachTargets, isEventDoc, kindOf, parentId, relationsOf, linkTargets, linkTo, unlinkFrom,
} from './dashboard.js';
import { t } from './i18n.js';

/* ------------------------------------------------------------- the chain --- */

/** Write a document back, whatever its kind. */
export function replaceAny(next) {
  const kind = kindOf(next);
  if (kind === 'list') replaceList(next);
  else if (kind === 'poll') replacePoll(next);
  else if (kind === 'spend') replaceSpend(next);
  else if (kind === 'board') replaceBoard(next);
  else replaceGame(next);
}

/** What a document is, in a word: « Liste », « Sondage »… — an event says so. */
export function kindLabel(document_) {
  if (isEventDoc(document_)) return t('chain.kind.event');
  return t(`chain.kind.${kindOf(document_) || 'game'}`);
}

/** The choices of an attach dialog: events first, soonest first; then the rest, newest first. */
function candidatesHtml(documents, { on = null, attr }) {
  const events = documents.filter(isEventDoc).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const others = documents.filter((one) => !isEventDoc(one)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const row = (one) => `
    <button type="button" class="game-card ${one.id === on ? 'game-card--on' : ''}" ${attr}="${escapeHtml(one.id)}"
            ${one.id === on ? 'aria-current="true"' : ''}>
      <span class="game-card__title">${escapeHtml(chainLabel(one))}</span>
      <span class="game-card__meta">${escapeHtml([kindLabel(one), ...chainOf(one).map(chainLabel)].join(' · '))}</span>
    </button>`;
  const block = (title, rows) => (rows.length
    ? `<span class="muted small">${escapeHtml(title)}</span><div class="game-list">${rows.map(row).join('')}</div>`
    : '');
  return `${block(t('events.title'), events)}${block(t('chain.others'), others)}`;
}

/**
 * Attach a document to another — an event, or anything in its chain — or
 * detach it, to attach it elsewhere later. Only what lives in the same group
 * is offered, and nothing below it: the chain never closes on itself.
 */
export function openAttachDialog(document_) {
  const targets = attachTargets(document_, everything());
  const chain = chainOf(document_);
  const current = parentId(document_) && chain.length ? chain[chain.length - 1] : null;
  const dialog = makeDialog();
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('chain.attachTitle', { name: documentTitle(document_) }))}</h2>
      ${
        current
          ? `<p class="small">${escapeHtml(t('chain.now', { chain: chain.map(chainLabel).join(' › ') }))}</p>
             <div class="row"><button type="button" class="button" data-detach>${escapeHtml(t('chain.detach'))}</button></div>`
          : `<p class="muted small">${escapeHtml(t(isEventDoc(document_) ? 'activity.attachHint' : 'chain.attachHint'))}</p>`
      }
      ${targets.length ? candidatesHtml(targets, { on: current?.id, attr: 'data-attach-to' }) : `<p class="muted small">${escapeHtml(t('chain.nothing'))}</p>`}
      <div class="row">
        <button type="button" class="button button--ghost" data-attach-cancel>${escapeHtml(t('action.cancel'))}</button>
      </div>
    </div>`;
  dialog.querySelector('[data-attach-cancel]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-detach]')?.addEventListener('click', () => {
    dialog.close();
    replaceAny(attach(document_, null));
    flash(t('chain.detached', { name: chainLabel(current) }));
  });
  dialog.querySelectorAll('[data-attach-to]').forEach((node) => {
    node.addEventListener('click', () => {
      const target = targets.find((one) => one.id === node.dataset.attachTo);
      dialog.close();
      if (!target || target.id === current?.id) return;
      replaceAny(attach(document_, target.id));
      flash(t('chain.attached', { name: chainLabel(target) }));
    });
  });
  dialog.showModal();
}

/**
 * The other way round: bring existing things under this one — on an event,
 * the list made last week, the poll started before the date was known. Offers
 * what may go there and is not there yet.
 */
export function openGatherDialog(target) {
  const all = everything();
  const offered = all.filter(
    (one) => parentId(one) !== target.id && attachTargets(one, all).some((candidate) => candidate.id === target.id),
  );
  const dialog = makeDialog();
  dialog.innerHTML = `
    <div class="stack">
      <h2>${escapeHtml(t('chain.gatherTitle', { name: chainLabel(target) }))}</h2>
      <p class="muted small">${escapeHtml(t('chain.gatherHint'))}</p>
      ${offered.length ? candidatesHtml(offered, { attr: 'data-gather' }) : `<p class="muted small">${escapeHtml(t('chain.nothingToGather'))}</p>`}
      <div class="row">
        <button type="button" class="button button--ghost" data-gather-close>${escapeHtml(t('action.close'))}</button>
      </div>
    </div>`;
  dialog.querySelector('[data-gather-close]').addEventListener('click', () => dialog.close());
  dialog.querySelectorAll('[data-gather]').forEach((node) => {
    node.addEventListener('click', () => {
      const one = offered.find((candidate) => candidate.id === node.dataset.gather);
      dialog.close();
      if (!one) return;
      replaceAny(attach(one, target.id));
      flash(t('chain.gathered', { name: documentTitle(one), target: chainLabel(target) }));
    });
  });
  dialog.showModal();
}

/**
 * Link a document to another, across the chain. The links it has already come
 * first, each said as a sentence, with a way to undo it; then what to link it
 * to; then how, in sentences naming both — « Courses » se fait après « Quel
 * vin ? » — never one that would make an order go round in a circle.
 */
export function openRelateDialog(document_) {
  const dialog = makeDialog();
  let target = null;
  // A link as it reads from here, whichever side holds it.
  const sentence = (kind, other) => t(`relate.says.${kind}`, { name: chainLabelShort(document_), other: chainLabelShort(other) });
  const fromHere = { with: 'with', waits: 'after', unblocks: 'before' };
  const draw = () => {
    const all = everything();
    const relations = relationsOf(document_, all);
    const targets = linkTargets(document_, all, 'with');
    // Two ways, one verb each: goes with it, or waits for it. That the other
    // waits for this one is said from the other one — the same link, seen
    // from there; links made that way before keep their meaning.
    const ways = target
      ? ['with', 'after'].filter((kind) => linkTargets(document_, all, kind).some((one) => one.id === target.id))
      : [];
    const close = `<button type="button" class="button button--ghost" data-relate-close>${escapeHtml(t('action.close'))}</button>`;
    dialog.innerHTML = `
      <div class="stack">
        <h2>${escapeHtml(t('relate.title', { name: documentTitle(document_) }))}</h2>
        ${
          target
            ? `<span class="muted small">${escapeHtml(t('relate.how'))}</span>
               ${
                 ways.length
                   ? `<div class="game-list">${ways.map((kind) => `
                       <button type="button" class="game-card" data-relate-kind="${kind}">
                         <span class="game-card__title">${escapeHtml(sentence(kind, target))}</span>
                       </button>`).join('')}</div>`
                   : `<p class="muted small">${escapeHtml(t('relate.nothing'))}</p>`
               }
               <div class="row">
                 <button type="button" class="button" data-relate-back>${escapeHtml(t('relate.back'))}</button>
                 ${close}
               </div>`
            : `<p class="muted small">${escapeHtml(t('relate.hint'))}</p>
               ${
                 relations.length
                   ? `<span class="muted small">${escapeHtml(t('relate.current'))}</span>
                      <ul class="relate-list">${relations.map((one) => `
                        <li class="relate-list__row">
                          <span>${escapeHtml(sentence(fromHere[one.kind], one.document))}</span>
                          <button type="button" class="button button--small button--ghost" data-unrelate="${escapeHtml(one.document.id)}">${escapeHtml(t('relate.undo'))}</button>
                        </li>`).join('')}</ul>`
                   : ''
               }
               <span class="muted small">${escapeHtml(t('relate.pick'))}</span>
               ${targets.length ? candidatesHtml(targets, { attr: 'data-relate-to' }) : `<p class="muted small">${escapeHtml(t('relate.nothing'))}</p>`}
               <div class="row">${close}</div>`
        }
      </div>`;
    dialog.querySelector('[data-relate-close]').addEventListener('click', () => dialog.close());
    // Each step replaces the last: the focus goes on with the reader.
    dialog.querySelector('[data-relate-back]')?.addEventListener('click', () => {
      const was = target;
      target = null;
      draw();
      [...dialog.querySelectorAll('[data-relate-to]')].find((one) => one.dataset.relateTo === was?.id)?.focus();
    });
    dialog.querySelectorAll('[data-relate-to]').forEach((node) => {
      node.addEventListener('click', () => {
        target = targets.find((one) => one.id === node.dataset.relateTo) || null;
        draw();
        dialog.querySelector('[data-relate-kind], [data-relate-back]')?.focus();
      });
    });
    dialog.querySelectorAll('[data-relate-kind]').forEach((node) => {
      node.addEventListener('click', () => {
        const kind = node.dataset.relateKind;
        dialog.close();
        if (!target) return;
        const fresh = everything().find((one) => one.id === document_.id) || document_;
        replaceAny(linkTo(fresh, target.id, kind));
        flash(t('relate.done', { name: chainLabel(target) }));
      });
    });
    dialog.querySelectorAll('[data-unrelate]').forEach((node) => {
      node.addEventListener('click', () => {
        const one = relations.find((relation) => relation.document.id === node.dataset.unrelate);
        if (!one) return;
        // Either side may hold it — both, even, if two phones linked them at once.
        for (const [holder, other] of [[document_.id, one.document.id], [one.document.id, document_.id]]) {
          const held = everything().find((doc) => doc.id === holder);
          if (held && (held.links || []).some((link) => link?.id === other)) replaceAny(unlinkFrom(held, other));
        }
        flash(t('relate.undone', { name: chainLabel(one.document) }));
        draw();
      });
    });
  };
  draw();
  dialog.showModal();
}
