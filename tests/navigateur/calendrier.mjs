/**
 * L'agenda en calendrier : Liste, Jour, 3 jours, Semaine, Mois.
 * Le choix reste sur l'appareil ; ‹ › changent de période ; un jour touché dans
 * le mois montre ce qu'il contient ; un événement s'ouvre d'un toucher ; rien
 * ne déborde sur un petit téléphone, et deux événements à la même heure se
 * partagent la largeur sans se recouvrir. Une catégorie colore l'événement ;
 * son organisateur le déplace en le faisant glisser (jour, heure, ou journée).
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

const concert = { ...event('Concert', ['Gui', 'Alice'], dayIn(0), '20:00'), category: 'party' };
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
check('cinq vues', labels.map((l) => l.trim()).join('|') === 'Liste|Jour|3 jours|Semaine|Mois', labels.join('|'));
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

/* ---- un événement s'ouvre ---------------------------------------------- */
// Le dimanche, demain est dans la semaine suivante.
if (new Date().getDay() === 0) await page.click('[data-cal-step="1"]');
await page.click(`.cal-grid [data-goto="#/poll/${seul.id}"]`);
await page.waitForFunction((id) => location.hash === `#/poll/${id}`, seul.id);
check('un événement s’ouvre d’un toucher', true);

/* ---- couleurs ------------------------------------------------------------ */
await page.goto(`${APP}#/agenda`);
await page.waitForSelector('[data-agenda-mode]');
await page.click('[data-agenda-mode="day"]');
if (await page.isEnabled('[data-cal-today]')) await page.click('[data-cal-today]');
await page.waitForSelector('.cal-grid');
const colours = await page.evaluate((id) => {
  const fond = (node) => getComputedStyle(node).backgroundColor;
  return { fete: fond(document.querySelector(`.cal-block[data-cal-drag="${id}"]`)), autre: fond(document.querySelector('.cal-block:not([data-cat])')) };
}, concert.id);
check('une fête a sa couleur, pas celle des autres', colours.fete === 'rgb(176, 48, 111)' && colours.autre !== colours.fete, JSON.stringify(colours));
check('l’astuce pour déplacer est dite', /maintenez-le/.test(await page.textContent('.cal')));

/* ---- glisser-déposer ------------------------------------------------------ */
const stored = (id) => page.evaluate((one) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).find((p) => p.id === one), id);
async function drag(selector, dx, dy) {
  const box = await page.locator(selector).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + 6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i += 1) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
  await page.mouse.up();
  await page.waitForTimeout(150);
}
// Le brunch, demain à 11 h : deux heures plus bas, il passe à 13 h.
await page.click('[data-cal-step="1"]');
await page.waitForSelector(`.cal-block[data-cal-drag="${brunch.id}"]`);
const hour = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.cal-grid')).getPropertyValue('--cal-hour')));
await drag(`.cal-block[data-cal-drag="${brunch.id}"]`, 0, 2 * hour);
check('glissé plus bas : l’heure change', (await stored(brunch.id)).at === '13:00', JSON.stringify(await stored(brunch.id)));
check('glisser n’ouvre pas l’événement', (await page.evaluate(() => location.hash)) === '#/agenda');
check('un mot dit où il est allé', /Brunch/.test(await page.textContent('.banner').catch(() => '')));
// Dans 3 jours : une colonne à droite, il passe au lendemain, à la même heure.
await page.click('[data-agenda-mode="three"]');
await page.click('[data-cal-today]').catch(() => {});
await page.waitForSelector(`.cal-block[data-cal-drag="${brunch.id}"]`);
const width = (await page.locator('.cal-grid__col').first().boundingBox()).width;
await drag(`.cal-block[data-cal-drag="${brunch.id}"]`, width, 0);
const moved = await stored(brunch.id);
check('glissé à droite : le jour suivant, même heure', moved.date === dayIn(2) && moved.at === '13:00', JSON.stringify(moved));
// Le concert, dans la bande « Journée » : il perd son heure.
const strip = await page.locator(`[data-cal-allday="${dayIn(0)}"]`).boundingBox();
const block = await page.locator(`.cal-block[data-cal-drag="${concert.id}"]`).boundingBox();
await drag(`.cal-block[data-cal-drag="${concert.id}"]`, 0, strip.y + strip.height / 2 - (block.y + 6));
const allDay = await stored(concert.id);
check('posé dans « Journée » : plus d’heure', allDay.date === dayIn(0) && allDay.at === null, JSON.stringify(allDay));
// Le week-end de ski, pris sur son deuxième jour et posé un jour plus loin : tout suit.
await drag(`[data-cal-allday="${dayIn(2)}"] [data-cal-drag="${ski.id}"]`, -width * 2, 0);
const skiMoved = await stored(ski.id);
check('un séjour glissé garde sa durée', skiMoved.date === dayIn(0) && skiMoved.until === dayIn(2), JSON.stringify(skiMoved));
check('la couleur suit le déplacement', (await stored(concert.id)).category === 'party');
// Un simple toucher l'ouvre toujours.
await page.click(`.cal-block[data-cal-drag="${brunch.id}"]`);
await page.waitForFunction((id) => location.hash === `#/poll/${id}`, brunch.id);
check('un toucher ouvre encore', true);

/* ---- choisir une catégorie ----------------------------------------------- */
await page.waitForSelector('[data-event-cat]', { timeout: 3000 }).catch(() => {});
check('la page de l’événement propose les catégories', (await page.locator('[data-event-cat]').count()) === 7, (await page.textContent('#view')).slice(0, 300));
await page.click('[data-event-cat="meal"]');
check('un toucher la garde', (await stored(brunch.id)).category === 'meal');
await page.click('[data-event-cat="meal"]');
check('un second toucher la retire', (await stored(brunch.id)).category === null);
await page.goto(`${APP}#/agenda/new?jour=${dayIn(5)}`);
await page.waitForSelector('#new-event');
await page.fill('#event-name', 'Tennis');
await page.click('[data-new-cat="sport"]');
check('le formulaire garde le nom en changeant de catégorie', (await page.inputValue('#event-name')) === 'Tennis');
await page.click('#new-event [type="submit"]');
await page.waitForFunction(() => /^#\/poll\//.test(location.hash));
const tennis = await page.evaluate(() => JSON.parse(localStorage.getItem('marque-points:polls:v1')).find((p) => p.title === 'Tennis'));
check('un nouvel événement naît avec sa catégorie', tennis?.category === 'sport', JSON.stringify(tennis?.category));
await page.click('[data-tab="agenda"]');
await page.click('[data-agenda-mode="list"]');
check('la liste montre la catégorie', /Sport/.test(await page.textContent('.cat-tag[data-cat="sport"]').catch(() => '')));
await shoot('couleurs');

/* ---- petit téléphone ----------------------------------------------------- */
await page.setViewportSize({ width: 320, height: 800 });
for (const mode of ['day', 'three', 'week', 'month']) {
  await page.goto(`${APP}#/agenda`);
  await page.waitForSelector('[data-agenda-mode]');
  await page.click(`[data-agenda-mode="${mode}"]`);
  check(`320 px, ${mode} : rien ne déborde`, !(await overflow()));
}

/* ---- au doigt ------------------------------------------------------------ */
// Un doigt qui glisse tout de suite fait défiler la page ; tenu un instant, il
// prend l'événement.
{
  const touchContext = await browser.newContext({ viewport: { width: 390, height: 700 }, locale: 'fr-FR', hasTouch: true, isMobile: true });
  const phone = await touchContext.newPage();
  phone.on('pageerror', (e) => errors.push(String(e.message)));
  await phone.addInitScript((data) => {
    for (const [key, value] of Object.entries(data)) {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
    }
  }, { ...seed, 'marque-points:prefs:v1': { ...seed['marque-points:prefs:v1'], agendaMode: 'day' } });
  await phone.goto(`${APP}#/agenda`);
  await phone.waitForSelector(`.cal-block[data-cal-drag="${verre.id}"]`);
  // The page may be drawn again as it settles: scroll once it has.
  await phone.waitForTimeout(600);
  await phone.evaluate((id) => document.querySelector(`.cal-block[data-cal-drag="${id}"]`).scrollIntoView({ block: 'center' }), verre.id);
  await phone.waitForTimeout(100);
  const cdp = await touchContext.newCDPSession(phone);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const verreAt = () => phone.evaluate((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).find((p) => p.id === id).at, verre.id);
  const slide = async (wait, dy) => {
    const box = await phone.locator(`.cal-block[data-cal-drag="${verre.id}"]`).boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + 8;
    await touch('touchStart', x, y);
    await phone.waitForTimeout(wait);
    for (let i = 1; i <= 6; i += 1) {
      await touch('touchMove', x, y + (dy * i) / 6);
      await phone.waitForTimeout(16);
    }
    await touch('touchEnd');
    await phone.waitForTimeout(300);
  };
  const before = await phone.evaluate(() => scrollY);
  await slide(0, 120);
  check('au doigt, glisser tout de suite fait défiler', (await phone.evaluate(() => scrollY)) < before && (await verreAt()) === '20:30');
  await slide(450, 48);
  check('au doigt, tenu puis glissé : une heure plus tard', (await verreAt()) === '21:30', await verreAt());
  check('au doigt, pas de menu ni de page ouverte', (await phone.locator('dialog[open]').count()) === 0 && (await phone.evaluate(() => location.hash)) === '#/agenda');
  await touchContext.close();
}

check('aucune erreur', errors.length === 0, errors.join(' | '));
await browser.close();
report();
