/**
 * L'agenda en calendrier : Liste, Jour, 3 jours, Semaine, Mois, Par personne.
 * Le choix reste sur l'appareil ; ‹ › changent de période ; un jour touché dans
 * le mois montre ce qu'il contient ; un événement s'ouvre d'un toucher ; rien
 * ne déborde sur un petit téléphone, et deux événements à la même heure se
 * partagent la largeur sans se recouvrir.
 *
 * CAPTURES=<dossier> : y enregistre une image de chaque vue.
 */
import { createEvent } from '../../src/polls.js';
import { APP, check, launch, report } from './commun.mjs';

const pad = (n) => String(n).padStart(2, '0');
const dayIn = (days) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const inGroup = { groupId: 'grp_famille', shared: true };
const event = (name, names, date, at = null, until = null) => ({ ...createEvent({ name, names, date, at, until }), ...inGroup });

const concert = event('Concert', ['Gui', 'Alice'], dayIn(0), '20:00');
const verre = event('Un verre', ['Bob'], dayIn(0), '20:30');
const brunch = event('Brunch', ['Alice', 'Bob'], dayIn(1), '11:00');
const ski = event('Week-end ski', ['Gui', 'Alice', 'Bob'], dayIn(2), null, dayIn(4));
const seul = event('Rendez-vous', [], dayIn(1), '09:15');

const seed = {
  'marque-points:prefs:v1': { me: 'Gui', groups: [{ id: 'grp_famille', name: 'Mifa', key: 'la-cle-famille', admits: true }] },
  'marque-points:lists:v1': [],
  'marque-points:polls:v1': [concert, verre, brunch, ski, seul],
  'marque-points:games:v1': [],
  'marque-points:spends:v1': [],
  'marque-points:remote:v1': { url: 'http://127.0.0.1:8123', key: 'test-anon-key' },
};

const shots = process.env.CAPTURES || '';
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 390, height: 1100 }, locale: 'fr-FR', deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message)));
await page.addInitScript((data) => {
  for (const [key, value] of Object.entries(data)) {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }
}, seed);
await page.goto(APP);
await page.waitForSelector('.app-bar');
await page.click('[data-tab="agenda"]');
await page.waitForSelector('[data-agenda-mode]');

const labels = await page.locator('[data-agenda-mode]').allTextContents();
check('six vues', labels.map((l) => l.trim()).join('|') === 'Liste|Jour|3 jours|Semaine|Mois|Par personne', labels.join('|'));
check('la liste par défaut', (await page.getAttribute('[data-agenda-mode="list"]', 'aria-pressed')) === 'true');

const shoot = async (name) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const overlaps = () => page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.cal-block')].map((node) => node.getBoundingClientRect());
  return boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
});

/* ---- le mois ------------------------------------------------------------- */
await page.click('[data-agenda-mode="month"]');
await page.waitForSelector('.cal-month');
check('le mois : le jour d’aujourd’hui marqué', (await page.locator('.cal-month__day--today').count()) === 1);
check('le mois : le concert dans sa case', /Concert/.test(await page.textContent('.cal-month__day--today')));
await page.click(`[data-cal-pick="${dayIn(3)}"]`);
check('un jour touché : le ski y est', /Week-end ski/.test(await page.textContent('.cal-dayList')));
check('et de quoi y ajouter', (await page.locator(`.cal-dayList [data-goto="#/agenda/new?jour=${dayIn(3)}"]`).count()) === 1);
await shoot('mois');
const title = await page.textContent('.cal__title');
await page.click('[data-cal-step="1"]');
check('› : le mois suivant', (await page.textContent('.cal__title')) !== title);
await page.click('[data-cal-today]');
check('Aujourd’hui : retour', (await page.textContent('.cal__title')) === title);

/* ---- le choix reste ------------------------------------------------------ */
await page.reload();
await page.waitForSelector('.app-bar');
await page.click('[data-tab="agenda"]');
check('le choix de la vue reste', (await page.locator('.cal-month').count()) === 1);

/* ---- jour, 3 jours, semaine ---------------------------------------------- */
await page.click('[data-agenda-mode="day"]');
await page.waitForSelector('.cal-grid');
check('le jour : concert et verre à leur heure', (await page.locator('.cal-block').count()) === 2);
check('le jour : côte à côte sans se recouvrir', !(await overlaps()));
await shoot('jour');
await page.click('[data-agenda-mode="three"]');
check('3 jours : trois colonnes', (await page.locator('.cal-grid__head').count()) === 3);
check('3 jours : le ski en journée', /Week-end ski/.test(await page.textContent('.cal-grid')));
await shoot('trois-jours');
await page.click('[data-agenda-mode="week"]');
check('la semaine : sept colonnes', (await page.locator('.cal-grid__head').count()) === 7);
check('la semaine : rien ne se recouvre', !(await overlaps()));
await shoot('semaine');

/* ---- par personne -------------------------------------------------------- */
await page.click('[data-agenda-mode="people"]');
await page.waitForSelector('.cal-people');
const names = (await page.locator('.cal-people__name').allTextContents()).map((n) => n.trim());
check('par personne : une colonne chacun, et « Sans nom »', ['Gui', 'Alice', 'Bob', 'Sans nom'].every((n) => names.includes(n)), names.join('|'));
await shoot('par-personne');
await page.click(`.cal-people [data-goto="#/poll/${brunch.id}"] >> nth=0`);
await page.waitForFunction((id) => location.hash === `#/poll/${id}`, brunch.id);
check('un événement s’ouvre d’un toucher', true);

/* ---- petit téléphone ----------------------------------------------------- */
await page.setViewportSize({ width: 320, height: 800 });
for (const mode of ['day', 'three', 'week', 'month', 'people']) {
  await page.goto(`${APP}#/agenda`);
  await page.waitForSelector('[data-agenda-mode]');
  await page.click(`[data-agenda-mode="${mode}"]`);
  check(`320 px, ${mode} : rien ne déborde`, !(await overflow()));
}

check('aucune erreur', errors.length === 0, errors.join(' | '));
await browser.close();
report();
