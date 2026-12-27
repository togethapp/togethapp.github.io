# Together — ce qu'une nouvelle session doit savoir

Lu au début de chaque session. Court exprès : relu à chaque réponse, chaque
ligne coûte. Le détail est dans README.md (l'app) et docs/DEPLOIEMENT.md (la
base).

## Avec qui l'on travaille

- **Répondre en français**, court et direct. L'utilisateur n'est pas développeur :
  pour ce qu'il doit faire, donner les gestes exacts (« Aperçu → Données → … »).
- Il fusionne lui-même les PR, vite. **Ouvrir une PR après chaque push.** Si la
  PR de la branche a déjà été fusionnée, repartir de `origin/main` (même nom de
  branche) et ouvrir une nouvelle PR.
- **Le SQL à passer dans Supabase se donne dans la conversation, en un seul
  bloc** ```sql prêt à copier, obtenu par `python3 tools/mise-a-jour.py
  --coller` (sans commentaires). Avec : « SQL Editor → New query → coller → Run
  → attendu : Success. No rows returned ». Pas d'encadré dans l'app pour ça : il
  a été essayé et retiré.
- Si une fonction change (`supabase/functions/agenda/index.ts` ou
  `…/notifier/index.ts`), le dire : elle se recolle dans Supabase → Edge
  Functions (JWT désactivé).
- Sobriété : sessions courtes, une par chantier ; ne pas relire en entier
  `src/app.js` ni les `src/view-*.js` (≈ 1 000 à 3 000 lignes chacun) —
  chercher avec grep et lire des extraits.

## Le projet

App web installable (PWA), sans dépendance ni framework : modules ES dans
`src/`, un seul fichier livré dans `dist/`, publiée sur GitHub Pages par
`.github/workflows/pages.yml` à chaque fusion sur main, à
https://togethapp.github.io/ (organisation `togethapp`, dépôt
`togethapp.github.io`). L'ancienne adresse, `wjrnj9zy72-design.github.io/Code`,
est un relais (dépôt `wjrnj9zy72-design.github.io`, copie dans `relais/`) qui
renvoie les anciens liens et emporte les données du téléphone (`src/move.js`). Base partagée
facultative : Supabase (supabase.com), appelée uniquement par des fonctions
RPC `security definer` ; la table n'est jamais exposée.

- `src/app.js` : rendu, démarrage ; `routes.js` (adresses, `navigate`),
  `format.js`, `view-bits.js` (morceaux communs), `view-share.js` (`ask`,
  dialogues, export), `watch.js` (relèves) ; `src/view-*.js` : un écran chacun
  (accueil, entrée dans un groupe, personnes, sondages, listes, comptes, idées,
  parties, groupes, recherche), qui rappellent
  `app.js` depuis leurs fonctions seulement ; textes dans `src/lang-fr.js` et
  `src/lang-en.js` (ajouter les deux ; pluriel : `{count|ligne|lignes}`),
  `t()` dans `src/i18n.js` ; `src/remote.js` : appels à la base ; `src/send.js` : envois (dans l'ordre, repris au retour du réseau) ; `polls.js`,
  `lists.js`, `spends.js`, `ideas.js`, `search.js`, `reacts.js`, `news.js` (« Quoi de neuf »), `fil.js` (page d'un groupe : trois chiffres et fil, dessiné par `view-fil.js`), `model.js` (parties), `arcade.js` (jeux joués dans l'app, `#/arcade/<id>`) : la logique pure, testée.
- `tools/bundle.js` construit `dist/marque-points.html` (fichier unique, non versionné, pour les tests navigateur), l'app en ligne
  (`dist/app.js`, une langue par fichier `dist/lang-*.js`, et `dist/holo.js`,
  `dist/arcade.js`, `dist/games.js` (feuilles de score) chargés à l'ouverture
  via `src/later.js`, liste `PARTS` ; une partie ne s'importe que par `import()`) et
  les deux fonctions (`supabase/functions/agenda/index.ts`, `…/notifier/index.ts`),
  et tamponne `sw.js`/`index.html`. `index.html` charge `dist/`, pas `src/` :
  rebâtir pour voir un changement. Liste explicite `MODULES` : un nouveau
  module s'y ajoute (pas dans `SHELL` de `sw.js`, qui garde les fichiers de `dist/`). Pas d'import renommé (`as`), pas deux
  noms identiques au niveau supérieur de deux modules (tout finit dans une portée).
- Rappels (la veille, une heure avant) : `supabase/rappels.sql` (pg_cron, toutes les 5 min, passé à la main)
  → `notifier` → `marque_points_push_reminders` ; en secours `.github/workflows/rappels.yml` →
  `tools/rappels.js` (GitHub ne le lance que toutes les 5 à 7 h).
- Site en ligne : `.github/workflows/site.yml` (toutes les heures) ouvre le
  site et ses fichiers essentiels, rouge s'il ne répond pas ; lu par l'agent
  programmé du matin (tâche Claude, hors dépôt).
- Contrôle des rappels : `.github/workflows/controle-rappels.yml` →
  `tools/controle-rappels.sh` lit dans la base (secret `SUPABASE_DB_URL`) ce que
  pg_cron a fait, rouge si c'est en panne ; lu par le même agent.
- Sauvegarde nocturne : `.github/workflows/sauvegarde.yml` → `tools/sauvegarde.sh`
  (pg_dump chiffré, artefact 90 jours ; secrets `SUPABASE_DB_URL`,
  `BACKUP_PASSPHRASE` ; DEPLOIEMENT.md étape 12).
- Le schéma SQL vit dans `docs/DEPLOIEMENT.md` : bloc ```sql n°1 = étape 2,
  n°2 = étape 2 bis. `supabase/mise-a-jour.sql` en est extrait par
  `tools/mise-a-jour.py` (y ajouter ce qui change) ; `tests/migration.test.js`
  vérifie qu'ils concordent et que la mise à jour n'efface aucune donnée.

## Avant chaque commit

1. `node tools/bundle.js` — sinon les tests « committed build is up to date » échouent.
2. `npm test` (node --test, ~400 tests, quelques secondes).
3. Si l'écran change : `tests/navigateur/lancer.sh audit <suites>` (Playwright
   contre une fausse base, `tests/navigateur/fausse-base.mjs`, à tenir à jour
   avec le SQL). `audit` vérifie les règles communes à tous les écrans (voir
   README → Tests) ; un nouvel écran s'ajoute à ses routes. Toutes : ~15 min.
4. Si le SQL change : `tests/sql/verifier.sh` (base neuve) et
   `tests/sql/verifier.sh --depuis <commit d'avant>` (mise à jour d'une base
   existante, passée deux fois). Il faut PostgreSQL (`apt-get install -y postgresql`).

Messages de commit et commentaires de code en anglais ; textes de l'app et
guide en français.

## Décisions déjà prises (ne pas rediscuter sans qu'on le demande)

- **Comptes facultatifs** (depuis septembre 2026 ; étape 1 d'un passage en
  trois : facultatifs → proposés à l'invitation → obligatoires pour les membres).
  Un appareil entre toujours dans un groupe par nom + code à 6 chiffres
  (invitation valable 2 jours) et reçoit une clé, gardée sur l'appareil, jamais
  exportée. Connecté (e-mail + code, Supabase Auth, `src/view-account.js`), ses
  clés sont marquées au compte (`group_key.user_id`, jamais une clé en clair) et
  ses secrets d'organisateur gardés : un nouvel appareil reçoit une clé neuve par
  groupe. Les visiteurs d'un lien votent sans compte. Seules les clés qui « font
  entrer » gèrent le groupe. Étape 3 = interrupteur par groupe « Exiger un
  compte » (`accounts_required`), actionné par qui fait entrer, connecté.
- **Un prénom n'est pas un compte** : dans un sondage, on peut répondre pour
  n'importe quel prénom. Accepté (alourdirait tout) ; option légère si un jour
  besoin : « voir et annuler » (journal des modifications, l'organisateur annule).
- **Prénoms fixés par groupe** (novembre 2026) : qui fait entrer écrit la
  liste (`group.people`, `marque_points_set_people`) ; chacun y choisit qui il
  est, par groupe (`group.me`, `myNameIn`/`myNameFor`, pas `myName()` dans un
  élément de groupe) ; les formulaires du groupe se cochent
  (`rosterPickHtml`) ; l'existant hors liste se fusionne à la demande sur la
  page du groupe. Liste vide = prénoms libres, comme hors groupe.
- **Tout document appartient à un groupe** (choisi à la création), fixé à la
  première écriture ; « copier vers un groupe » crée une copie (nouvel id).
  **« Lien seulement »** : dans aucun onglet ni agenda de groupe, seulement par lien.
- **Organisateur d'un sondage** : secret aléatoire sur l'appareil créateur
  (`prefs.organiser`), empreinte dans la base (`owner_hash`). Lui seul règle
  date, clôture, question, choix (renommer, retirer), suppression ; les autres
  votent, s'ajoutent, ajoutent des choix (pas une fois la date retenue) et
  retirent les leurs (empreinte `by` sur le choix, secret `prefs.chooser`). Le secret voyage dans l'export et revient par l'import.
- **Sondages** : on coche seulement « dispo » (pas de non/peut-être), jauge
  horizontale ; votes fusionnés case par case (`{v, at}`), dans l'app et dans la
  base ; un sondage clos ne prend plus de votes. Visiteurs : vue seule
  (`#/poll/<id>/solo`), sans navigation.
- **Apparence** (octobre 2026) : style « hologramme » par défaut (« verre
  liquide » depuis novembre 2026 : verre flou pour barres et boutons, barre du
  bas flottante, plus de grille ni de capitales façon console ; fin de `styles.css`), nuit quel
  que soit le réglage du téléphone ; Réglages → Apparence (`view-look.js`) :
  styles Classique / Épuré / Astronomie / Saisons (suit le calendrier,
  `src/sky.js`) / Noël (imposé à tous jusqu'au 3 janvier 2027 inclus,
  `skyImposedLook`), huit couleurs (celle du style en fait partie, pas de
  pastille à part : elle doublait une couleur), un fond qui bouge (étoiles et
  lune du soir, aurore, saison, confettis ; immobile si le téléphone demande
  moins d'animations), nuit/clair, en attributs `data-look`, `data-accent`,
  `data-decor`, `data-season`, `data-theme` lus par les variables en tête de
  `styles.css` (contrastes ≥ 4,5:1 partout, fonds compris :
  `tests/contrast.test.js`).
  En tête de l'Accueil, « Ce qui vous attend » puis les événements (décembre
  2026) ; la vue d'ensemble 3D (`holo.js`, `view-holo.js`), sans personnes, en bas.
- **Ce qui est supprimé ne revient pas** : table `marque_points_gone` ; l'app
  retire sa copie quand la base répond « document supprime ».

## Pièges connus

- L'éditeur de Supabase tronque parfois un collage : le SQL se donne sans
  commentaires, et l'agenda annonce son nombre de lignes en tête.
- Dans PL/pgSQL, tester `FOUND` après `SELECT … INTO`, pas une variable.
- Safari peut effacer les données d'une app non ouverte depuis des semaines :
  d'où l'export (qui porte aussi les droits d'organisateur).
- Le navigateur intégré de Messenger n'installe pas l'app : ouvrir dans Safari/Chrome.
- Sans `viewport-fit=cover` dans la balise `viewport` (index.html), iOS ne
  remplit jamais `env(safe-area-inset-*)` : la barre du bas colle à la zone de
  la barre d'accueil au lieu de s'arrêter au-dessus (repéré sur iPhone 16 Pro Max).
- Les pages portent une Content-Security-Policy écrite par `tools/bundle.js`
  (scripts inline nommés par leur hash) : pas de `onclick="…"` ni de
  `javascript:`, le navigateur les bloquerait sans bruit.
- Un push arrivé juste après que la PR de la branche a été fusionnée ne rentre
  pas dans `main` (la PR est déjà fermée). Après un « c'est fusionné », vérifier
  `git log origin/main` avant de dire qu'un changement est en ligne.
