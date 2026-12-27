/** Audit : ce qui est fait sans réseau part tout seul au retour ; un document abîmé n'arrête pas l'app. */
import { APP, CONFIG, check, launch, report } from './commun.mjs';
const MIFA = { id: 'grp_famille', name: 'Mifa', key: 'la-cle-famille', admits: true };
const browser = await launch();
const errors = [];
const db = async (fn, body) => {
  const text = await (await fetch(`http://127.0.0.1:8123/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: 'test-anon-key', 'content-type': 'application/json' }, body: JSON.stringify(body),
  })).text();
  return text ? JSON.parse(text) : null;
};
const now = Date.now();
const item = (id, text) => ({ id, text, who: null, done: false, due: null, createdAt: now, updatedAt: now });
const LIST = {
  id: 'l_courses_0001', kind: 'list', name: 'Courses', createdAt: now, updatedAt: now, peopleAt: now, shared: true, groupId: 'grp_famille',
  archivedAt: null, template: false, removed: {}, people: [{ id: 'w1', name: 'Gui' }], items: [item('i1', 'Pain'), item('i2', 'Lait'), item('i3', 'Œufs')],
};
const GAME = {
  id: 'g_partie_0001', presetId: 'skyjo', name: 'Belote du soir', createdAt: now, updatedAt: now, finishedAt: null, shared: true, groupId: 'grp_famille',
  players: [{ id: 'p1', name: 'Gui' }, { id: 'p2', name: 'Léa' }], config: { direction: 'low', endMode: 'threshold', target: 100 }, rounds: [],
};
await db('marque_points_put', { p_id: LIST.id, p_data: LIST, p_key: MIFA.key });
await db('marque_points_put', { p_id: GAME.id, p_data: GAME, p_key: MIFA.key });
const stored = async () => (await db('marque_points_get', { p_id: LIST.id })).items;
const ticked = async () => (await stored()).filter((one) => one.done).map((one) => one.text).sort().join(', ');

const ctx = await browser.newContext({ viewport: { width: 390, height: 1100 }, locale: 'fr-FR' });
await ctx.addInitScript(([c, p]) => {
  try {
    localStorage.setItem('marque-points:remote:v1', c);
    if (!localStorage.getItem('marque-points:prefs:v1')) localStorage.setItem('marque-points:prefs:v1', JSON.stringify(p));
  } catch {}
}, [CONFIG, { me: 'Gui', groups: [MIFA] }]);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${APP}#/list/${LIST.id}`);
await page.waitForSelector('[data-tick="i1"]');
await page.waitForTimeout(500);

// --- coupé : une ligne cochée, puis le réseau revient, sans rien toucher d'autre
await ctx.setOffline(true);
await page.locator('[data-tick="i1"]').check();
await page.waitForTimeout(600);
check('hors ligne, la coche reste ici', (await ticked()) === '');
await ctx.setOffline(false);
await page.waitForTimeout(1500);
check('au retour du réseau, elle part toute seule', (await ticked()) === 'Pain', await ticked());

// --- coupé, app fermée ; quelqu'un d'autre écrit entre-temps ; on rouvre
await ctx.setOffline(true);
await page.locator('[data-tick="i2"]').check();
await page.waitForTimeout(400);
await page.goto('about:blank');
const other = await db('marque_points_get', { p_id: LIST.id });
const later = Date.now() + 5000;
await db('marque_points_put', { p_id: LIST.id, p_data: { ...other, updatedAt: later, items: [...other.items, { ...item('i4', 'Beurre'), updatedAt: later }] }, p_key: null });
await ctx.setOffline(false);
await page.goto(`${APP}#/`);
await page.waitForSelector('.app-bar');
await page.waitForTimeout(2500);
check('rouverte, l’app envoie ce qui attendait', (await ticked()) === 'Lait, Pain', await ticked());
check('sans effacer ce qu’un autre a ajouté', (await stored()).length === 4);
check('plus rien n’attend', (await page.evaluate(() => localStorage.getItem('marque-points:unsent:v1'))) === '[]');

// --- deux coches de suite, la première requête traînant plus que la seconde
await page.evaluate((id) => { location.hash = `#/list/${id}`; }, LIST.id);
await page.waitForSelector('[data-tick="i3"]');
let slow = true;
await page.route('**/rpc/marque_points_put', async (route) => {
  if (slow) { slow = false; await new Promise((resolve) => setTimeout(resolve, 1200)); }
  await route.continue();
});
await page.locator('[data-tick="i3"]').check();
await page.waitForTimeout(150);
await page.locator('[data-tick="i4"]').check();
await page.waitForTimeout(3000);
check('deux coches de suite arrivent toutes les deux', (await ticked()) === 'Beurre, Lait, Pain, Œufs', await ticked());
await page.unroute('**/rpc/marque_points_put');

// --- supprimer une partie depuis sa page, hors ligne : dit, et pas fait à moitié
await page.evaluate((id) => { location.hash = `#/game/${id}`; }, GAME.id);
await page.waitForSelector('#delete-game', { state: 'attached' });
await ctx.setOffline(true);
await page.evaluate(() => document.querySelectorAll('.actions__more').forEach((d) => { d.open = true; }));
await page.click('#delete-game');
await page.locator('dialog[open] button', { hasText: 'Supprimer' }).first().click();
await page.waitForTimeout(600);
check('hors ligne, une partie n’est pas supprimée à moitié',
  (await page.locator('.banner', { hasText: 'Pas supprimé' }).count()) > 0
  && (await page.evaluate(() => localStorage.getItem('marque-points:games:v1'))).includes('Belote du soir'));
await ctx.setOffline(false);
await page.waitForTimeout(500);
if (await page.locator('#delete-game').count()) {
  await page.evaluate(() => document.querySelectorAll('.actions__more').forEach((d) => { d.open = true; }));
  await page.click('#delete-game');
  await page.locator('dialog[open] button', { hasText: 'Supprimer' }).first().click();
  await page.waitForTimeout(800);
}
check('connecté, elle l’est partout', (await db('marque_points_get', { p_id: GAME.id })) === null
  && !(await page.evaluate(() => localStorage.getItem('marque-points:games:v1'))).includes('Belote du soir'));

// --- un document abîmé dans le groupe, déjà gardé sur le téléphone ou non
const broken = { ...LIST, id: 'l_abimee_0001', name: 'Abîmée', people: [null, { id: 'w1', name: 'Gui' }], updatedAt: Date.now() };
await db('marque_points_put', { p_id: broken.id, p_data: broken, p_key: MIFA.key });
await page.evaluate((one) => {
  const lists = JSON.parse(localStorage.getItem('marque-points:lists:v1'));
  localStorage.setItem('marque-points:lists:v1', JSON.stringify([...lists, { ...one, id: 'l_abimee_0002' }]));
}, broken);
await page.goto('about:blank');
await page.goto(`${APP}#/lists`);
await page.waitForTimeout(2000);
check('un document abîmé n’empêche pas l’app de s’ouvrir', (await page.locator('.game-card', { hasText: 'Courses' }).count()) === 1
  && (await page.locator('#broken-reload').count()) === 0);

check('aucune erreur dans la page', errors.length === 0, errors.join(' | '));
await browser.close();
report();
