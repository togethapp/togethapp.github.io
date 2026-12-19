/**
 * Un événement dont le jour n'est pas encore connu : « Proposer des dates » sur
 * le formulaire de l'agenda, deux créneaux ou plus, un sondage qui attend sous
 * « À décider », ses créneaux hachurés dans la semaine, puis l'organisateur
 * retient le gagnant et l'événement prend sa place dans l'agenda.
 *
 * CAPTURES=<dossier> : y enregistre le formulaire et la semaine.
 */
import { APP, check, launch, report } from './commun.mjs';

const pad = (n) => String(n).padStart(2, '0');
const dayIn = (days) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const seed = {
  'marque-points:prefs:v1': { me: 'Gui' },
  'marque-points:lists:v1': [],
  'marque-points:polls:v1': [],
  'marque-points:games:v1': [],
  'marque-points:spends:v1': [],
};

const shots = process.env.CAPTURES || '';
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 390, height: 1000 }, locale: 'fr-FR', deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message)));
await page.addInitScript((data) => {
  for (const [key, value] of Object.entries(data)) {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }
}, seed);
const shoot = async (name) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};

await page.goto(`${APP}#/agenda/new?jour=${dayIn(1)}`);
await page.waitForSelector('#new-event');
check('jour fixé par défaut', (await page.getAttribute('[data-event-vote="0"]', 'aria-pressed')) === 'true');
await page.fill('#event-name', 'Raclette');
await page.fill('#event-hour', '19:30');
await page.click('[data-event-vote="1"]');
await page.waitForSelector('[data-slot-day="1"]');
check('deux créneaux pour commencer', (await page.locator('[data-slot-day]').count()) === 2);
check('le jour écrit devient le premier créneau', (await page.inputValue('[data-slot-day="0"]')) === dayIn(1) && (await page.inputValue('[data-slot-at="0"]')) === '19:30');
check('le nom reste', (await page.inputValue('#event-name')) === 'Raclette');
await page.fill('[data-slot-day="1"]', dayIn(2));
await page.click('#add-slot');
check('+ un autre créneau', (await page.locator('[data-slot-day]').count()) === 3);
await page.fill('[data-slot-day="2"]', dayIn(2));
await shoot('formulaire');
await page.click('[data-drop-slot="2"]');
check('× retire un créneau', (await page.locator('[data-slot-day]').count()) === 2);
check('le bouton dit ce qu’il fait', /Lancer le vote/.test(await page.textContent('#new-event button[type="submit"]')));
await page.click('#new-event button[type="submit"]');
await page.waitForFunction(() => /^#\/poll\//.test(location.hash));
const pollId = (await page.evaluate(() => location.hash)).split('/')[2];
const stored = await page.evaluate((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).find((p) => p.id === id), pollId);
check('un sondage à deux créneaux', stored && stored.options.length === 2 && !stored.date, JSON.stringify(stored?.options));
check('nommé comme l’événement', stored?.title === 'Raclette');

await page.goto(`${APP}#/agenda`);
await page.waitForSelector('[data-agenda-mode]');
check('sous « À décider »', /À décider[\s\S]*Raclette/.test(await page.textContent('#view')));
await page.click('[data-agenda-mode="week"]');
await page.waitForSelector('.cal-grid');
await page.click('[data-agenda-mode="three"]');
await page.waitForSelector('.cal-grid');
const maybes = page.locator('.cal-maybe');
check('les deux créneaux hachurés dans les 3 jours', (await maybes.count()) === 2, String(await maybes.count()));
check('dits « à voter »', /à voter/.test((await maybes.first().getAttribute('aria-label')) || ''));
await shoot('trois-jours');
await maybes.first().click();
await page.waitForFunction((id) => location.hash === `#/poll/${id}`, pollId);
check('un créneau ouvre son sondage', true);

// Gui coche le samedi soir et le retient.
await page.click(`[data-vote$="|${stored.options[0].id}"]:not([disabled])`);
await page.waitForSelector('[data-retain]');
await page.click('[data-retain]');
await page.waitForTimeout(300);
const kept = await page.evaluate((id) => JSON.parse(localStorage.getItem('marque-points:polls:v1')).find((p) => p.id === id), pollId);
check('retenu : le jour et l’heure du créneau', kept?.date === dayIn(1) && kept?.at === '19:30', JSON.stringify({ date: kept?.date, at: kept?.at }));

await page.goto(`${APP}#/agenda`);
await page.waitForSelector('[data-agenda-mode]');
check('plus de créneau hachuré une fois retenu', (await page.locator('.cal-maybe').count()) === 0);

await page.setViewportSize({ width: 320, height: 800 });
await page.goto(`${APP}#/agenda/new`);
await page.waitForSelector('#new-event');
await page.click('[data-event-vote="1"]');
await page.click('#add-slot');
check('320 px : rien ne déborde', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));

check('aucune erreur', errors.length === 0, errors.join(' | '));
await browser.close();
report();
