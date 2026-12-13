/**
 * Les années dans l'agenda : « 2027 » annoncé avant le premier événement de
 * l'an prochain, l'année écrite dans la date, et la frise qui s'ouvre par-dessus
 * la page, aujourd'hui marqué, chaque événement menant à sa page.
 */
import { chromium } from 'playwright';
import { createEvent } from '../../src/polls.js';

const results = [];
const check = (n, ok, d = '') => results.push({ n, ok, d });

const now = new Date();
const year = now.getFullYear();
const pad = (v) => String(v).padStart(2, '0');
const inDays = (n) => {
  const d = new Date(now.getTime() + n * 86400000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const seed = {
  'marque-points:prefs:v1': { me: 'Gui' },
  'marque-points:polls:v1': [
    createEvent({ name: 'Bientôt', names: ['Gui'], date: inDays(3) }),
    createEvent({ name: 'Voyage lointain', names: ['Gui'], date: `${year + 1}-07-14` }),
    createEvent({ name: 'Souvenir', names: ['Gui'], date: `${year - 1}-05-01` }),
  ],
  'marque-points:lists:v1': [],
  'marque-points:games:v1': [],
};

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const context = await browser.newContext({ viewport: { width: 430, height: 900 }, locale: 'fr-FR' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message)));
await page.addInitScript((data) => {
  for (const [key, value] of Object.entries(data)) {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }
}, seed);
await page.goto('http://localhost:8099/dist/marque-points.html#/agenda');
await page.waitForSelector('#open-timeline');

const marks = await page.locator('.year-mark').allTextContents();
check('l’an prochain est annoncé dans la liste', marks.includes(String(year + 1)), marks.join(','));
check('l’année d’un jour lointain est écrite', (await page.locator('.game-card', { hasText: 'Voyage lointain' }).textContent()).includes(String(year + 1)));
check('pas pour un jour de cette année',
  !(await page.locator('.game-card', { hasText: 'Bientôt' }).locator('.pill').textContent()).includes(String(year)) || inDays(3).startsWith(String(year + 1)));
if (process.env.CAPTURE) await page.screenshot({ path: `${process.env.CAPTURE}/agenda.png`, fullPage: true });

await page.click('#open-timeline');
await page.waitForSelector('dialog[open].dialog--timeline');
const years = await page.locator('.timeline__year').allTextContents();
check('la frise montre les trois années', years.map((y) => y.trim()).join(',') === `${year - 1},${year},${year + 1}`, years.join(','));
check('aujourd’hui y est marqué', (await page.locator('#timeline-today').count()) === 1);
check('le passé est distingué', (await page.locator('.timeline__event--past', { hasText: 'Souvenir' }).count()) === 1);
const box = await page.locator('dialog[open]').boundingBox();
check('la frise prend tout l’écran', box && box.height >= 890, JSON.stringify(box));
if (process.env.CAPTURE) await page.screenshot({ path: `${process.env.CAPTURE}/frise.png` });

await page.locator('.timeline__event button', { hasText: 'Voyage lointain' }).click();
await page.waitForFunction(() => location.hash.startsWith('#/poll/'));
check('un événement mène à sa page', (await page.locator('dialog[open]').count()) === 0);

check('aucune erreur de page', errors.length === 0, errors.join(' | '));
await browser.close();
const bad = results.filter((r) => !r.ok);
for (const r of bad) console.log(`ÉCHEC: ${r.n} → ${r.d}`);
console.log(results.length, 'vérifications |', results.length - bad.length, 'ok |', bad.length, 'échecs');
process.exit(bad.length ? 1 : 0);
