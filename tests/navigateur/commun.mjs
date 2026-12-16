/**
 * Ce que toutes les suites partagent : où est l'app, la fausse base, le
 * navigateur, et le bilan que lit lancer.sh (« N vérifications | … échecs »).
 * Pas une suite : lancer.sh le saute.
 */
import { chromium } from 'playwright';

/** L'app en un seul fichier, bâtie par tools/bundle.js et servie par tools/serve.js. */
export const APP = 'http://localhost:8099/dist/marque-points.html';

/** La fausse base (fausse-base.mjs), telle que src/config.js l'attend. */
export const CONFIG = JSON.stringify({ url: 'http://127.0.0.1:8123', key: 'test-anon-key' });

export const results = [];
export const check = (n, ok, d = '') => results.push({ n, ok, d });

/** Le Chromium de l'environnement, pas celui que Playwright téléchargerait. */
export const launch = () => chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });

/** Les échecs, puis la ligne de bilan ; un code de sortie non nul au moindre échec. */
export function report() {
  const bad = results.filter((r) => !r.ok);
  for (const r of bad) console.log(`ÉCHEC: ${r.n} → ${r.d}`);
  console.log(`${results.length} vérifications | ${results.length - bad.length} ok | ${bad.length} échecs`);
  if (bad.length) process.exitCode = 1;
}
