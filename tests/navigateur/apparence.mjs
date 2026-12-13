/**
 * Réglages → Apparence : un style (Hologramme, Classique, Épuré, Astronomie,
 * Saisons, Noël), une couleur (celle du style, ou une des huit), un fond (celui du
 * style, étoiles, aurore, saison, confettis), nuit ou clair. Le choix
 * s'applique tout de suite, reste après un rechargement — avant même que
 * l'app ne démarre —, et le bouton rond du haut dit la même chose que les
 * réglages. Un téléphone qui demande moins d'animations a un fond immobile.
 *
 * SHOTS=<dossier> : y laisse des captures, pour regarder.
 */
import { chromium } from 'playwright';
import { createList, addItems } from '../../src/lists.js';
import { skySeason } from '../../src/sky.js';

const results = [];
const check = (n, ok, d = '') => results.push({ n, ok, d });
const SHOTS = process.env.SHOTS || '';
const B = 'http://localhost:8099/dist/marque-points.html';

const liste = addItems(createList({ name: 'Courses', names: ['Gui'] }), 'Pain\nLait');
const seed = {
  'marque-points:prefs:v1': { me: 'Gui' },
  'marque-points:lists:v1': [liste],
};

// Un jour où chacun choisit son style : Noël est imposé du 1er décembre 2026
// au 3 janvier 2027 inclus (vérifié à la fin, à ces dates-là).
const DAY = new Date(2027, 1, 10, 12);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const errors = [];
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
await context.clock.setFixedTime(DAY);
const page = await context.newPage();
page.on('pageerror', (e) => errors.push(String(e.message)));
await page.addInitScript((stored) => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  for (const [k, v] of Object.entries(stored)) localStorage.setItem(k, JSON.stringify(v));
}, seed);

const root = () => page.evaluate(() => ({ ...document.documentElement.dataset }));
const token = (name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const pressed = async (selector) => (await page.locator(selector).getAttribute('aria-pressed')) === 'true';
const settle = () => page.waitForTimeout(150);

await page.goto(`${B}#/settings/look`);
await page.waitForSelector('[data-pick-look]');
check('« Couleur et fond » replié tant que rien n’y est choisi', !(await page.locator('#look-more').evaluate((d) => d.open)));
await page.evaluate(() => { document.querySelector('#look-more').open = true; });

check('une section Apparence dans les réglages', /Apparence/.test(await page.locator('#view').textContent()));
check('six styles, huit couleurs, six fonds, deux thèmes',
  (await page.locator('[data-pick-look]').count()) === 6 && (await page.locator('[data-pick-accent]').count()) === 8
  && (await page.locator('[data-pick-decor]').count()) === 6 && (await page.locator('[data-pick-theme]').count()) === 2);
const dots = await page.locator('.tint__dot').evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).backgroundColor));
check('huit couleurs différentes : celle du style n’est pas montrée deux fois', new Set(dots).size === 8, dots.join(' '));
check('d’origine : hologramme, sa couleur, son fond, la nuit',
  await pressed('[data-pick-look="holo"]') && await pressed('[data-pick-accent=""]') && await pressed('[data-pick-decor=""]')
  && await pressed('[data-pick-theme="dark"]'));
check('et la couleur choisie est nommée', /Cyan — celle du style/.test(await page.locator('#look-colour-name').textContent()));
const line = await page.locator('.tint').evaluateAll((nodes) => new Set(nodes.map((n) => Math.round(n.getBoundingClientRect().top))).size);
check('les huit tiennent sur une ligne', line === 1, String(line));
const season = skySeason(DAY);
const { season: written, ...rest } = await root();
check('et rien d’écrit sur la page, que la saison du jour', JSON.stringify(rest) === '{}' && written === season, JSON.stringify(await root()));
const decorOf = () => page.locator('.decor').evaluate((n) => ({
  shown: getComputedStyle(n).display !== 'none',
  moving: getComputedStyle(n, '::before').animationName,
}));
check('et rien ne bouge derrière la page', !(await decorOf()).shown);
check('le fond de nuit de l’hologramme', (await token('--bg')) === '#050b16', await token('--bg'));
if (SHOTS) await page.screenshot({ path: `${SHOTS}/apparence-holo.png`, fullPage: true });

await page.click('[data-pick-look="classic"]');
await settle();
check('Classique s’applique tout de suite', (await root()).look === 'classic' && (await token('--bg')) === '#17150f', JSON.stringify(await root()));
check('le bouton dit qu’il est choisi', await pressed('[data-pick-look="classic"]'));
check('sa couleur à lui : l’ambre', (await token('--accent')) === '#f2b14d', await token('--accent'));
check('la vue 3D de l’Accueil prend la même lumière', (await token('--holo-hue')) === '#f2b14d', await token('--holo-hue'));
const titleCase = await page.locator('.section__head h2').first().evaluate((n) => getComputedStyle(n).textTransform);
check('ses titres ne sont plus en capitales', titleCase === 'none', titleCase);
const tick = await page.locator('.section__head h2').first().evaluate((n) => getComputedStyle(n, '::before').display);
check('ni précédés d’un trait de lumière', tick === 'none', tick);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/apparence-classique.png`, fullPage: true });

await page.click('[data-pick-accent="violet"]');
await settle();
check('une couleur choisie passe avant celle du style', (await root()).accent === 'violet' && (await token('--accent')) === '#b9a0ff', await token('--accent'));
const primary = await page.locator('.button--primary, .chip--on').first().evaluate((n) => getComputedStyle(n).borderColor);
check('et se voit sur la page', primary === 'rgb(185, 160, 255)', primary);

await page.click('[data-pick-theme="light"]');
await settle();
check('Clair : le papier du style classique', (await root()).theme === 'light' && (await token('--bg')) === '#f6f4ef', await token('--bg'));
check('la couleur en clair, assez foncée pour se lire', (await token('--accent')) === '#6a3fcf', await token('--accent'));
check('la vue 3D garde la nuance de nuit, son écran restant sombre', (await token('--holo-hue')) === '#b9a0ff', await token('--holo-hue'));
check('la barre du téléphone prend la couleur de la page',
  (await page.locator('meta[name="theme-color"]').getAttribute('content')) === '#f6f4ef');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/apparence-classique-clair-violet.png`, fullPage: true });

// Après un rechargement : déjà là avant que l'app ne démarre.
await page.goto(`${B}?n=2#/settings/look`, { waitUntil: 'commit' });
const early = await page.evaluate(() => new Promise((resolve) => {
  const read = () => ({ ...document.documentElement.dataset });
  if (document.readyState === 'loading') document.addEventListener('readystatechange', () => resolve(read()), { once: true });
  else resolve(read());
}));
check('après un rechargement, le choix est là d’emblée', early.look === 'classic' && early.accent === 'violet' && early.theme === 'light', JSON.stringify(early));
await page.waitForSelector('[data-pick-look]');
await page.evaluate(() => { document.querySelector('#look-more').open = true; });
check('et les réglages le disent', await pressed('[data-pick-look="classic"]') && await pressed('[data-pick-accent="violet"]') && await pressed('[data-pick-theme="light"]'));

// Nuit / clair n'est plus dans la barre du haut : un réglage, ici seulement.
check('pas de bouton nuit / clair dans la barre du haut', (await page.locator('.app-bar #theme-toggle').count()) === 0);
await page.click('[data-pick-theme="dark"]');
await settle();
check('les réglages repassent en nuit', (await root()).theme === 'dark' && (await token('--bg')) === '#17150f');

await page.click('[data-pick-look="calm"]');
await settle();
await page.click('[data-pick-accent=""]');
await settle();
check('Épuré, avec sa couleur à lui', (await root()).look === 'calm' && !(await root()).accent && (await token('--accent')) === '#7ab8ff',
  `${JSON.stringify(await root())} ${await token('--accent')}`);
if (SHOTS) {
  await page.goto(`${B}#/list/${liste.id}`);
  await page.waitForSelector('.lines');
  await page.screenshot({ path: `${SHOTS}/apparence-epure-liste.png` });
  await page.goto(`${B}#/settings/look`);
  await page.waitForSelector('[data-pick-look]');
  await page.evaluate(() => { document.querySelector('#look-more').open = true; });
}

await page.click('[data-pick-accent="red"]');
await settle();
check('le rouge, plus chaud que celui des erreurs', (await root()).accent === 'red' && (await token('--accent')) === '#ff6450'
  && (await token('--bad')) !== (await token('--accent')), await token('--accent'));
check('nommé tel quel, sans « celle du style »', (await page.locator('#look-colour-name').textContent()).trim() === 'Rouge');
await page.click('[data-pick-accent=""]');
await settle();

await page.click('[data-pick-look="holo"]');
await settle();
check('retour à l’hologramme : plus rien d’écrit pour le style', !(await root()).look && (await token('--bg')) === '#050b16');

// Astronomie : le ciel de nuit, ses étoiles qui scintillent, la lune du soir.
await page.click('[data-pick-look="astro"]');
await settle();
check('Astronomie s’applique, avec son ciel', (await root()).look === 'astro' && (await root()).decor === 'stars'
  && (await token('--bg')) === '#060817', JSON.stringify(await root()));
check('sa couleur à elle : le violet', (await token('--accent')) === '#b9a0ff', await token('--accent'));
check('des étoiles qui scintillent derrière la page', (await decorOf()).shown && (await decorOf()).moving === 'decor-twinkle',
  JSON.stringify(await decorOf()));
check('la lune y est, dans sa phase du soir',
  (await page.evaluate(() => document.documentElement.style.getPropertyValue('--moon'))).startsWith('url("data:image/svg+xml'));
const star = await page.locator('.section__head h2').first().evaluate((n) => getComputedStyle(n, '::before').clipPath);
check('ses titres suivent une petite étoile', /polygon/.test(star), star);
check('les réglages parlent de la lune', /lune/.test(await page.locator('#look-decor-about').textContent()));
if (SHOTS) await page.screenshot({ path: `${SHOTS}/apparence-astronomie.png`, fullPage: true });

// Saisons : les couleurs et le fond de la saison du jour.
const SEASON = {
  spring: ['#ff85dc', 'printemps'], summer: ['#f2b14d', 'été'], autumn: ['#ff8a3d', 'automne'], winter: ['#7ab8ff', 'hiver'],
}[season];
await page.click('[data-pick-look="seasons"]');
await settle();
check('Saisons suit le calendrier', (await root()).look === 'seasons' && (await root()).season === season
  && (await root()).decor === 'season', JSON.stringify(await root()));
check('avec la couleur de la saison', (await token('--accent')) === SEASON[0], await token('--accent'));
check('et la saison qui passe derrière la page', (await decorOf()).shown && (await decorOf()).moving !== 'none', JSON.stringify(await decorOf()));
check('les réglages disent laquelle', (await page.locator('#look-decor-about').textContent()).includes(SEASON[1]));
check('sa couleur est celle que montrent les réglages',
  /celle du style/.test(await page.locator('#look-colour-name').textContent()) && await pressed('[data-pick-accent=""]'));
if (SHOTS) await page.screenshot({ path: `${SHOTS}/apparence-saisons.png`, fullPage: true });

// Un fond choisi passe avant celui du style, et revient avant l'app.
await page.click('[data-pick-decor="confetti"]');
await settle();
check('des confettis plutôt que la saison', (await root()).decor === 'confetti' && /decor-fall/.test((await decorOf()).moving),
  JSON.stringify(await decorOf()));
await page.goto(`${B}?n=4#/settings/look`, { waitUntil: 'commit' });
const early2 = await page.evaluate(() => new Promise((resolve) => {
  const read = () => ({ ...document.documentElement.dataset });
  if (document.readyState === 'loading') document.addEventListener('readystatechange', () => resolve(read()), { once: true });
  else resolve(read());
}));
check('après un rechargement, le fond et la saison sont là d’emblée',
  early2.look === 'seasons' && early2.decor === 'confetti' && early2.season === season, JSON.stringify(early2));
await page.waitForSelector('[data-pick-decor]');
await page.click('[data-pick-decor=""]');
await settle();
check('« Celui du style » rend la saison', (await root()).decor === 'season');
await page.click('[data-pick-decor="aurora"]');
await settle();
check('l’aurore', (await root()).decor === 'aurora' && (await decorOf()).moving === 'decor-aurora-a', JSON.stringify(await decorOf()));
await page.click('[data-pick-decor=""]');
await settle();
await page.click('[data-pick-look="holo"]');
await settle();
check('l’hologramme garde sa grille, sans rien qui bouge', !(await root()).decor && !(await decorOf()).shown);

// Un téléphone qui demande moins d'animations : le ciel est là, immobile.
const still = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', reducedMotion: 'reduce' });
await still.clock.setFixedTime(DAY);
const quiet = await still.newPage();
await quiet.addInitScript(() => localStorage.setItem('marque-points:prefs:v1', JSON.stringify({ me: 'Gui', look: 'astro' })));
await quiet.goto(`${B}#/settings/look`);
await quiet.waitForSelector('[data-pick-look]');
await quiet.evaluate(() => { document.querySelector('#look-more').open = true; });
const sky = await quiet.locator('.decor').evaluate((n) => ({
  shown: getComputedStyle(n).display !== 'none',
  moving: getComputedStyle(n, '::before').animationName,
  meteor: getComputedStyle(n.querySelector('i')).opacity,
}));
check('moins d’animations : les étoiles sans scintiller, ni étoile filante', sky.shown && sky.moving === 'none' && sky.meteor === '0',
  JSON.stringify(sky));
await still.close();

// Un autre onglet de l'app change le style : celui-ci suit, sans rechargement.
const other = await context.newPage();
await other.goto(`${B}#/settings/look`);
await other.waitForSelector('[data-pick-look]');
await other.evaluate(() => { document.querySelector('#look-more').open = true; });
await other.click('[data-pick-look="classic"]');
await page.waitForTimeout(400);
check('un autre onglet change le style : celui-ci suit', (await root()).look === 'classic', JSON.stringify(await root()));
await other.click('[data-pick-look="holo"]');
await page.waitForTimeout(400);
await other.close();

// Rechargé en clair : la barre du téléphone a la bonne couleur dès l'en-tête.
await page.click('[data-pick-theme="light"]');
await settle();
await page.goto(`${B}?n=3#/settings/look`, { waitUntil: 'commit' });
const bar = await page.evaluate(() => new Promise((resolve) => {
  const read = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
  if (document.readyState === 'loading') document.addEventListener('readystatechange', () => resolve(read()), { once: true });
  else resolve(read());
}));
check('rechargé en clair, la barre du téléphone est claire d’emblée', bar === '#eaf1f8', bar);
await page.waitForSelector('[data-pick-theme]');
await page.click('[data-pick-theme="dark"]');
await settle();

// En anglais, les mêmes choix — la langue a sa propre page dans Réglages.
await page.evaluate(() => { location.hash = '#/settings/lang'; });
await page.click('[data-pick-lang="en"]');
await settle();
await page.evaluate(() => { location.hash = '#/settings/look'; });
await page.waitForSelector('[data-pick-look]');
check('en anglais', /Appearance/.test(await page.locator('#view').textContent()) && /Hologram/.test(await page.locator('#view').textContent())
  && /Astronomy/.test(await page.locator('#view').textContent()) && /Background/.test(await page.locator('#view').textContent()));

// Noël : un style comme les autres hors de sa période…
await page.evaluate(() => { location.hash = '#/settings/lang'; });
await page.click('[data-pick-lang="fr"]');
await settle();
await page.evaluate(() => { location.hash = '#/settings/look'; });
await page.waitForSelector('[data-pick-look="noel"]');
await page.click('[data-pick-look="noel"]');
await settle();
check('Noël se choisit, avec sa neige et son or', (await root()).look === 'noel' && (await root()).decor === 'noel'
  && (await token('--accent')) === '#f2b14d', JSON.stringify(await root()));
check('sa neige tombe', /decor-fall/.test((await decorOf()).moving), JSON.stringify(await decorOf()));
const garland = await page.locator('.app-bar').evaluate((n) => getComputedStyle(n, '::after').backgroundImage);
check('une guirlande sous la barre du haut', /svg/.test(garland));
const holly = await page.locator('.section__head h2').first().evaluate((n) => getComputedStyle(n, '::before').backgroundImage);
check('ses titres suivent un brin de houx', /svg/.test(holly));
await page.click('[data-pick-look="holo"]');
await settle();

// … et imposé à tous du 1er décembre 2026 au 3 janvier 2027 inclus, les
// choix gardés pour après ; nuit ou clair reste à chacun.
const mine = { me: 'Gui', look: 'astro', accent: 'green', decor: 'confetti', theme: 'light' };
for (const [when, imposed] of [[new Date(2026, 10, 30, 23, 59), false], [new Date(2026, 11, 24, 20), true],
  [new Date(2027, 0, 3, 23, 50), true], [new Date(2027, 0, 4, 0, 5), false]]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
  await ctx.clock.setFixedTime(when);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e.message)));
  await p.addInitScript((prefs) => localStorage.setItem('marque-points:prefs:v1', JSON.stringify(prefs)), mine);
  await p.goto(`${B}#/settings/look`);
  await p.waitForSelector('#view .section');
  const set = await p.evaluate(() => ({ ...document.documentElement.dataset }));
  const said = await p.locator('#look-imposed').count();
  const picks = await p.locator('[data-pick-look]').count();
  const day = when.toLocaleString('fr-FR');
  if (imposed) {
    check(`${day} : Noël pour tous, en clair comme choisi`, set.look === 'noel' && set.decor === 'noel' && !set.accent && set.theme === 'light',
      JSON.stringify(set));
    check(`${day} : les réglages le disent, sans styles à choisir`, said === 1 && picks === 0 && (await p.locator('[data-pick-theme]').count()) === 2);
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('marque-points:prefs:v1')));
    check(`${day} : les choix de chacun sont gardés`, kept.look === 'astro' && kept.accent === 'green' && kept.decor === 'confetti');
  } else {
    check(`${day} : chacun son style`, set.look === 'astro' && set.accent === 'green' && set.decor === 'confetti' && said === 0 && picks === 6,
      JSON.stringify(set));
  }
  await ctx.close();
}

check('aucune erreur de script', errors.length === 0, errors.join(' | '));
await browser.close();

const bad = results.filter((r) => !r.ok);
for (const r of bad) console.log('ÉCHEC:', r.n, r.d);
console.log(results.length, 'vérifications |', results.length - bad.length, 'ok |', bad.length, 'échecs');
