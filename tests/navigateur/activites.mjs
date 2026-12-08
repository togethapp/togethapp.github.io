/**
 * Les activités : un événement dans un événement. Le programme de
 * l'événement, une activité à caler puis calée (à la main ou par un sondage
 * des jours de l'événement), des idées et d'un sondage clos, des activités ;
 * un événement qui devient l'activité d'un autre.
 */
import { chromium } from 'playwright';
import { createEvent, createPoll, addOptions, addDays, setVote, setClosed, setPollDate } from '../../src/polls.js';
import { createBoard, addCard, editCardText } from '../../src/ideas.js';
import { attach } from '../../src/dashboard.js';

const results = [];
const check = (n, ok, d = '') => results.push({ n, ok, d });
const B = 'http://localhost:8099/dist/marque-points.html';
const g = { groupId: 'grp_famille', shared: true };
const pad = (n) => String(n).padStart(2, '0');
const dayIn = (days) => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const [d1, d2, d3] = [dayIn(10), dayIn(11), dayIn(12)];

const annecy = { ...createEvent({ name: 'Annecy', names: ['Gui', 'Alice'], date: d1, until: d3 }), ...g };
const resto = { ...createEvent({ name: 'Resto', names: ['Gui'], date: d1, at: '20:00' }), ...g };
let idees = attach({ ...createBoard({ name: 'Que faire ?' }), ...g }, annecy.id);
const made = addCard(idees, 'note');
idees = editCardText(made.board, made.cardId, 'Paddle');
let quoi = attach({ ...addOptions(createPoll({ question: 'Quelle activité ?', names: ['Gui'] }), 'Karaoké\nBowling'), ...g }, annecy.id);
quoi = setClosed(setVote(quoi, quoi.people[0].id, quoi.options[0].id, 'yes'), true);
quoi = { ...quoi, forActivity: true };
const sorties = { ...attach({ ...createPoll({ question: 'Que faire là-bas ?', names: ['Gui'] }), ...g }, annecy.id), forActivity: true };

// Avant les activités à part entière : un sondage daté sous l'événement, qui
// tenait lieu d'activité ; et un sondage dont les choix ont un jour, à retenir.
let ancien = attach({ ...addOptions(createPoll({ question: 'Raclette ou pizza le samedi soir ?', names: ['Gui'] }), 'Raclette\nPizza'), ...g }, annecy.id);
ancien = setClosed(setPollDate(setVote(ancien, ancien.people[0].id, ancien.options[0].id, 'yes'), d2, '20:00'), true);
const soir = attach({ ...addOptions(createPoll({ question: 'Fondue ou crêpes ?', names: ['Gui'] }), 'Fondue\nCrêpes'), ...g }, annecy.id);
let karaokeQuand = attach({ ...createPoll({ question: 'Quand le karaoké ?', names: ['Gui'] }), ...g }, annecy.id);
karaokeQuand = addDays(karaokeQuand, [d3], '21:00');
karaokeQuand = setVote(karaokeQuand, karaokeQuand.people[0].id, karaokeQuand.options[0].id, 'yes');

const seed = {
  'marque-points:prefs:v1': { me: 'Gui', groups: [{ id: 'grp_famille', name: 'Mifa', key: 'la-cle-famille', admits: true }],
    organiser: { [annecy.id]: 'a'.repeat(32), [resto.id]: 'b'.repeat(32), [quoi.id]: 'c'.repeat(32), [ancien.id]: 'd'.repeat(32), [soir.id]: 'e'.repeat(32), [karaokeQuand.id]: 'f'.repeat(32) } },
  'marque-points:remote:v1': { url: 'http://127.0.0.1:8123', key: 'test-anon-key' },
  'marque-points:polls:v1': [{ ...annecy, owned: true }, { ...resto, owned: true }, { ...quoi, owned: true }, { ...soir, owned: true }, { ...karaokeQuand, owned: true }],
  'marque-points:boards:v1': [idees],
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const page = await (await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'fr-FR' })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message)));
await page.addInitScript((data) => {
  if (localStorage.getItem('marque-points:prefs:v1')) return;
  for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
}, seed);
const text = async (selector) => ((await page.locator(selector).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const polls = () => page.evaluate(() => JSON.parse(localStorage.getItem('marque-points:polls:v1')));
const byTitle = async (title) => (await polls()).find((p) => p.title === title || p.question === title);
const more = () => page.evaluate(() => document.querySelectorAll('#view details').forEach((d) => { d.open = true; }));

/* --- 0. « + → Activité » ------------------------------------------------- */

await page.goto(`${B}#/`);
await page.waitForSelector('#create');
await page.click('#create');
await page.waitForSelector('dialog[open] [data-create-activity]');
await page.click('dialog[open] [data-create-activity]');
await page.waitForSelector('dialog[open] [data-activity-for]');
check('« + → Activité » demande pour quel événement', (await page.locator('dialog[open] [data-activity-for]').count()) === 2);
await page.click(`dialog[open] [data-activity-for="${annecy.id}"]`);
await page.waitForSelector('dialog[open] #activity-name');
check('puis ouvre l’activité de cet événement', /pendant « Annecy »/.test(await text('dialog[open] h2')));
await page.click('dialog[open] [data-activity-cancel]');
await page.goto(`${B}#/poll/${annecy.id}`);
await page.waitForSelector('.programme');
await page.click('#create');
await page.waitForSelector('dialog[open] [data-create-activity]');
await page.click('dialog[open] [data-create-activity]');
await page.waitForSelector('dialog[open] #activity-name');
check('sur l’événement, « + → Activité » va droit à lui', /pendant « Annecy »/.test(await text('dialog[open] h2')));
await page.click('dialog[open] [data-activity-cancel]');

/* --- 1. le programme de l'événement -------------------------------------- */

await page.goto(`${B}#/poll/${annecy.id}`);
await page.waitForSelector('.programme');
check('l’événement a un programme, vide pour l’instant', /Programme.*Pas encore d’activité/.test(await text('.programme')), await text('.programme'));
await page.click('[data-flow-activity]');
await page.waitForSelector('dialog[open] #activity-name');
check('les jours proposés sont ceux de l’événement, et « à caler »', (await page.locator('dialog[open] [data-activity-day]').count()) === 4);
check('sans jour, pas d’heure', await page.locator('dialog[open] #activity-at').isDisabled());
await page.fill('dialog[open] #activity-name', 'Rando');
await page.click(`dialog[open] [data-activity-day="${d2}"]`);
check('le nom tapé reste quand on choisit le jour', (await page.inputValue('dialog[open] #activity-name')) === 'Rando');
await page.fill('dialog[open] #activity-at', '10:00');
await page.click('dialog[open] #activity-ok');
await page.waitForFunction(() => /Rando/.test(document.querySelector('.programme')?.textContent || ''));
const rando = await byTitle('Rando');
check('l’activité est un événement sous l’événement', rando && rando.parent === annecy.id && rando.date === d2 && rando.at === '10:00', JSON.stringify(rando));
check('avec ceux qui viennent', rando.people.map((p) => p.name).join() === 'Gui,Alice');

await page.click('[data-flow-activity]');
await page.waitForSelector('dialog[open] #activity-name');
await page.fill('dialog[open] #activity-name', 'Lac');
await page.click('dialog[open] #activity-ok');
await page.waitForFunction(() => /Lac/.test(document.querySelector('.programme')?.textContent || ''));
check('sans jour, elle est « à caler », en fin de programme', /Rando.*à planifier Lac/.test(await text('.programme')), await text('.programme'));

/* --- 2. caler par un sondage des jours ----------------------------------- */

const lac = await byTitle('Lac');
await page.click(`.programme [data-goto="#/poll/${lac.id}"]`);
await page.waitForSelector('.activity-head');
check('l’activité dit de quel événement elle est', /Une activité de « Annecy »/.test(await text('.activity-head')));
await page.click('[data-flow-when]');
await page.waitForFunction(() => /^#\/poll\//.test(location.hash) && document.querySelector('.votes'));
const quand = (await polls()).find((p) => p.whenFor === lac.id);
check('un sondage avec les trois jours de l’événement', quand && quand.options.length === 3, JSON.stringify(quand?.options));
const gui = quand.people.find((p) => p.name === 'Gui');
await page.click(`[data-me="${gui.id}"]`);
await page.waitForTimeout(150);
await page.click(`[data-vote="${gui.id}|${quand.options[1].id}"]`);
await page.waitForSelector('[data-retain]');
await page.click('[data-retain]');
await page.waitForFunction((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).find((p) => p.id === id)?.date, lac.id);
const cale = (await polls()).find((p) => p.id === lac.id);
const clos = (await polls()).find((p) => p.id === quand.id);
check('tranché, le jour va à l’activité', cale.date === d2, cale.date);
check('et le sondage se ferme sans devenir un événement', clos.closedAt && !clos.date);

/* --- 3. des idées, des activités ----------------------------------------- */

await page.goto(`${B}#/idea/${idees.id}`);
await page.waitForSelector('[data-flow-idea-activities]');
await page.click('[data-flow-idea-activities]');
await page.waitForSelector('dialog[open] [data-idea-activity]');
await page.click('dialog[open] [data-idea-activity]');
await page.waitForSelector('dialog[open] .chip--on');
check('une idée devient une activité, et le dialogue le dit', /✓ Paddle/.test(await text('dialog[open]')));
const paddle = await byTitle('Paddle');
check('au programme de l’événement, à caler', paddle && paddle.parent === annecy.id && !paddle.date && paddle.from?.doc === idees.id);
await page.click('dialog[open] [data-idea-activities-close]');

/* --- 4. d'un sondage clos, une activité ---------------------------------- */

await page.goto(`${B}#/poll/${quoi.id}`);
await page.waitForSelector('[data-flow-choice-activity]');
check('le sondage clos propose d’organiser son choix', /L’organiser pendant « Annecy ».*Karaoké/.test(await text('.flows')));
await page.click('[data-flow-choice-activity]');
await page.waitForSelector('dialog[open] #activity-name');
check('le nom est déjà écrit', (await page.inputValue('dialog[open] #activity-name')) === 'Karaoké');
await page.click(`dialog[open] [data-activity-day="${d1}"]`);
await page.click('dialog[open] #activity-ok');
await page.waitForFunction(() => !document.querySelector('[data-flow-choice-activity]'));
check('créée, elle n’est plus proposée', (await byTitle('Karaoké'))?.from?.doc === quoi.id);

/* --- 5. un événement devient une activité -------------------------------- */

await page.goto(`${B}#/poll/${resto.id}`);
await page.waitForSelector('#view h1');
await more();
await page.click('#view [data-attach-doc]');
await page.waitForSelector('dialog[open] [data-attach-to]');
check('un événement se rattache à un autre, comme activité', /il en devient une activité/.test(await text('dialog[open]')));
await page.locator('dialog[open] [data-attach-to]', { hasText: 'Annecy' }).click();
await page.waitForSelector('.activity-head');
check('le voilà activité d’Annecy', /Une activité de « Annecy »/.test(await text('.activity-head')));

/* --- 6. l'Accueil ------------------------------------------------------- */

await page.goto(`${B}#/`);
await page.waitForSelector('#view h2');
const home = await text('#view');
check('l’Accueil montre l’événement et son programme', /Annecy.*Programme :.*Resto/.test(home), home.slice(0, 400));
check('sans ajouter ses activités comme des événements', (await page.locator(`#view [data-goto="#/poll/${resto.id}"].game-card`).count()) === 0);

for (const [where, hash] of [['l’agenda', '#/agenda'], ['la page du groupe', '#/group/grp_famille']]) {
  await page.goto(`${B}${hash}`);
  await page.waitForSelector('#view h2');
  check(`${where} montre l’événement, pas ses activités à côté`,
    (await page.locator(`#view [data-goto="#/poll/${annecy.id}"].game-card`).count()) === 1
      && (await page.locator(`#view [data-goto="#/poll/${resto.id}"].game-card`).count()) === 0, await text('#view'));
}

/* --- 7. l'étiquette 🎯 : un sondage qui choisit une activité ------------- */

await page.goto(`${B}#/poll/${annecy.id}`);
await page.waitForSelector('.programme');
await page.click('#create');
await page.waitForSelector('dialog[open] [data-create="#/polls/new"]');
await page.click('dialog[open] [data-create="#/polls/new"]');
await page.waitForSelector('#poll-for-activity');
await page.fill('#poll-question', 'Ciné ou piscine ?');
await page.fill('#poll-choices', 'Ciné\nPiscine');
await page.check('#poll-for-activity');
await page.click('#new-poll button[type=submit]');
await page.waitForFunction(() => /^#\/poll\//.test(location.hash) && document.querySelector('.votes'));
const cine = await byTitle('Ciné ou piscine ?');
check('le sondage porte l’étiquette', cine?.forActivity === true && cine.parent === annecy.id, JSON.stringify({ f: cine?.forActivity, p: cine?.parent }));
await page.goto(`${B}#/poll/${annecy.id}`);
await page.waitForSelector('.programme');
check('au programme, « en vote »', /en vote Ciné ou piscine/.test(await text('.programme')), await text('.programme'));
check('et 🎯 dans l’arbre', /🎯 Ciné ou piscine/.test(await text('.chain-map')));
await page.goto(`${B}#/poll/${cine.id}`);
await page.waitForSelector('.votes');
const moi = cine.people.find((p) => p.name === 'Gui') || cine.people[0];
await page.click(`[data-me="${moi.id}"]`);
await page.waitForTimeout(150);
await page.click(`[data-vote="${moi.id}|${cine.options[0].id}"]`);
await page.waitForSelector('#poll-close');
await page.click('#poll-close');
await page.waitForFunction(() => JSON.parse(localStorage.getItem('marque-points:polls:v1')).some((p) => p.title === 'Ciné'));
const cineActivite = await byTitle('Ciné');
check('clos : le gagnant est au programme, d’office', cineActivite.parent === annecy.id && cineActivite.from?.doc === cine.id && !cineActivite.date);
check('le sondage ne propose plus rien', (await page.locator('[data-flow-choice-activity]').count()) === 0);
await page.goto(`${B}#/poll/${annecy.id}`);
await page.waitForSelector('.programme');
check('le programme a l’activité, plus le vote', /à planifier Ciné/.test(await text('.programme')) && !/en vote/.test(await text('.programme')), await text('.programme'));

/* --- 8. un jour par choix : un gagnant par jour ------------------------- */

// Ajouté seulement ici : ouvert et 🎯, il serait « en vote » au programme plus haut.
await page.evaluate((poll) => {
  const prefs = JSON.parse(localStorage.getItem('marque-points:prefs:v1'));
  prefs.organiser = { ...prefs.organiser, [poll.id]: 'd'.repeat(32) };
  localStorage.setItem('marque-points:prefs:v1', JSON.stringify(prefs));
  const all = JSON.parse(localStorage.getItem('marque-points:polls:v1'));
  localStorage.setItem('marque-points:polls:v1', JSON.stringify([...all, { ...poll, owned: true }]));
}, sorties);
// A load of its own, not a jump within the page: a jump looks for the poll in
// what the page already holds, asks the database, hears of nothing, and
// leaves for the list — sometimes before a reload could come.
await page.goto(`${B}?n=sorties#/poll/${sorties.id}`);
await page.waitForSelector('#add-choice');
check('pas de jour à choisir pour chaque choix', (await page.locator('#add-choice [data-choice-day]').count()) === 0
  && (await page.locator('#add-choice #new-choice-at').count()) === 0);
await page.click('#poll-change-day');
await page.waitForSelector('dialog[open] [data-poll-day]');
check('l’organisateur fixe le jour du sondage', (await page.locator('dialog[open] [data-poll-day]').count()) === 4);
await page.click(`dialog[open] [data-poll-day="${d2}"]`);
await page.waitForSelector('#add-choice #new-choice-at');
const ajoute = async (quoi) => {
  await page.fill('#new-choice', quoi);
  await page.press('#new-choice', 'Enter');
  await page.waitForFunction((q) => [...document.querySelectorAll('.votes tbody th')].some((th) => th.textContent.includes(q)), quoi);
};
await ajoute('Kayak');
await ajoute('Rando');
await ajoute('Lac');
// Exception : un choix mis à un autre jour, à la main.
const lacId = (await byTitle('Que faire là-bas ?')).options[2].id;
await page.click(`[data-option="${lacId}"]`);
await page.waitForSelector('dialog[open] [data-choice-day]');
await page.click(`dialog[open] [data-choice-day="${d3}"]`);
await page.click('dialog[open] #choice-save');
await page.waitForFunction(() => document.querySelectorAll('.votes tr.votes__day').length === 2);
const grille = await text('.votes tbody');
check('la grille range les choix par jour', (await page.locator('.votes tr.votes__day').count()) === 2 && /Kayak.*Rando.*Lac/.test(grille), grille);
let sondage = await byTitle('Que faire là-bas ?');
check('chaque choix garde son jour', sondage.options.map((o) => o.day).join() === [d2, d2, d3].join(), JSON.stringify(sondage.options));
const votant = sondage.people[0];
const [choixKayak, , choixLac] = sondage.options;
await page.click(`[data-me="${votant.id}"]`);
await page.waitForTimeout(150);
await page.click(`[data-vote="${votant.id}|${choixKayak.id}"]`);
await page.click(`[data-vote="${votant.id}|${choixLac.id}"]`);
await page.waitForSelector('.votes__leader');
check('un gagnant par jour', (await page.locator('.votes tr.votes__leader').count()) === 2);
await page.click(`[data-option="${choixLac.id}"]`);
await page.waitForSelector('dialog[open] [data-choice-day]');
check('l’organisateur change le jour d’un choix', (await page.locator(`dialog[open] [data-choice-day="${d3}"].chip--on`).count()) === 1);
await page.click('dialog[open] #choice-cancel');
await page.click('#poll-close');
await page.waitForFunction((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).filter((p) => p.from?.doc === id).length === 2, sorties.id);
const faits = (await polls()).filter((p) => p.from?.doc === sorties.id);
const kayakFait = faits.find((p) => p.title === 'Kayak');
const lacFait = faits.find((p) => p.title === 'Lac');
check('clos : chaque gagnant au programme, à son jour', kayakFait?.date === d2 && lacFait?.date === d3 && lacFait.parent === annecy.id,
  JSON.stringify([kayakFait?.date, lacFait?.date]));

/* --- Activités à part entière ------------------------------------------- */

await page.evaluate((one) => {
  const all = JSON.parse(localStorage.getItem('marque-points:polls:v1'));
  localStorage.setItem('marque-points:polls:v1', JSON.stringify([...all, one]));
}, { ...ancien, owned: true });
await page.goto(`${B}#/poll/${ancien.id}`);
await page.reload();
await page.waitForSelector('[data-flow-split]');
check('le sondage qui tenait lieu d’activité propose de la séparer', (await text('[data-flow-split]')).includes('Raclette'));
await page.click('[data-flow-split]');
await page.waitForFunction((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).some((p) => p.from?.doc === id), ancien.id);
const separee = (await polls()).find((p) => p.from?.doc === ancien.id);
const ancienApres = (await polls()).find((p) => p.id === ancien.id);
check('séparée : l’activité « Raclette » à part, à son jour, sous l’événement',
  separee?.title === 'Raclette' && separee.date === d2 && separee.at === '20:00' && separee.parent === annecy.id, JSON.stringify(separee));
check('séparée : le sondage reste un sondage, sans jour', ancienApres.date === null && Boolean(ancienApres.closedAt));
await page.waitForSelector('#poll-share');
check('on arrive sur l’activité, qui se partage comme une activité', (await text('#poll-share')) === 'Partager l’activité');

await page.goto(`${B}#/poll/${soir.id}`);
await page.waitForSelector('[data-me]');
await page.click(`[data-me="${soir.people[0].id}"]`);
await page.waitForTimeout(150);
await page.click(`[data-vote="${soir.people[0].id}|${soir.options[0].id}"]`);
await page.waitForTimeout(150);
await more();
await page.fill('#poll-day', d3);
await page.fill('#poll-hour', '19:30');
await page.click('#poll-date-save');
await page.waitForFunction((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).some((p) => p.from?.doc === id), soir.id);
const fondue = (await polls()).find((p) => p.from?.doc === soir.id);
const soirApres = (await polls()).find((p) => p.id === soir.id);
check('dater à la main un sondage sous un événement fait l’activité « Fondue » à part',
  fondue?.title === 'Fondue' && fondue.date === d3 && fondue.at === '19:30' && fondue.parent === annecy.id, JSON.stringify(fondue));
check('le sondage daté à la main reste un sondage, clos, sans jour', soirApres.date === null && Boolean(soirApres.closedAt));

await page.goto(`${B}#/poll/${karaokeQuand.id}`);
await page.waitForSelector('[data-retain]');
await page.click('[data-retain]');
await page.waitForFunction((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).some((p) => p.from?.doc === id), karaokeQuand.id);
const karaoke = (await polls()).find((p) => p.from?.doc === karaokeQuand.id);
const karaokeApres = (await polls()).find((p) => p.id === karaokeQuand.id);
check('retenir le jour d’un sondage sous un événement fait l’activité à part, nommée d’après la question',
  /karaoké/i.test(karaoke?.title || '') && karaoke.date === d3 && karaoke.at === '21:00' && karaoke.parent === annecy.id, JSON.stringify(karaoke));
check('le sondage retenu est clos, sans jour', karaokeApres.date === null && Boolean(karaokeApres.closedAt));

check('aucune erreur', errors.length === 0, errors.join(' | '));
await browser.close();
const bad = results.filter((r) => !r.ok);
for (const r of bad) console.log('ÉCHEC:', r.n, r.d);
console.log(`${results.length} vérifications | ${results.length - bad.length} ok | ${bad.length} échecs`);
