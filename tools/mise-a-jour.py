"""
Génère supabase/mise-a-jour.sql à partir du guide (docs/DEPLOIEMENT.md, étape 2 bis).

    python3 tools/mise-a-jour.py            écrit le fichier
    python3 tools/mise-a-jour.py --coller   l'écrit, et affiche la version à coller

Le fichier ne porte que ce qu'une base déjà en place doit recevoir : à chaque
changement du SQL du guide qui demande une mise à jour, ajoutez ici la fonction,
la table ou la colonne concernée, relancez, et tests/migration.test.js vérifie
que les deux disent la même chose.

Pour la donner à coller dans Supabase : voir CLAUDE.md (le SQL se donne dans la
conversation, en un seul bloc, sans commentaires).
"""
from pathlib import Path
import re
root = Path(__file__).resolve().parent.parent
guide = (root / 'docs/DEPLOIEMENT.md').read_text()
bis = re.findall(r'^```sql\n(.*?)^```', guide, flags=re.S | re.M)[1]
def function(name):
    m = re.search(r'(create or replace function public\.' + name + r'\(.*?\n\$\$;\n)', bis, flags=re.S); assert m, name; return m.group(1)
def grant(name):
    m = re.search(r'(grant execute on function public\.' + name + r'\([^)]*\) to [^;]*;)', bis); assert m, name; return m.group(1)
def revoke(name):
    m = re.search(r'(revoke all on function public\.' + name + r'\([^)]*\) from [^;]*;)', bis); assert m, name; return m.group(1)
def table(name):
    m = re.search(r"(create table if not exists public\." + name + r" \(.*?\n\);\nalter table public\." + name + r" enable row level security;\n)", bis, flags=re.S); assert m, name; return m.group(1)
def accounts_column():
    m = re.search(r"(alter table public\.marque_points_group_key\n  add column if not exists user_id uuid;\ncreate index if not exists marque_points_group_key_user[^;]*;\n)", bis); assert m; return m.group(1)
def accounts_required_column():
    m = re.search(r"(alter table public\.marque_points_group\n  add column if not exists accounts_required[^;]*;\n)", bis); assert m; return m.group(1)
def people_column():
    m = re.search(r"(alter table public\.marque_points_group\n  add column if not exists people[^;]*;\n)", bis); assert m; return m.group(1)
def trigger(name):
    m = re.search(r"(drop trigger if exists " + name + r" on [^;]*;\ncreate trigger " + name + r"\n[^;]*;\n)", bis); assert m, name; return m.group(1)
def channel_column():
    m = re.search(r"(alter table public\.marque_points_group\n  add column if not exists channel[^;]*;\n)", bis); assert m; return m.group(1)
def live_triggers():
    m = re.search(r"(drop trigger if exists marque_points_live on public\.marque_points_games;\n.*?for each row execute function public\.marque_points_live\(\);\n\ndrop trigger if exists marque_points_live on public\.marque_points_request;\n.*?for each row execute function public\.marque_points_live\(\);\n)", bis, flags=re.S); assert m; return m.group(1)
def push_tz_column():
    m = re.search(r"(alter table public\.marque_points_push\n  add column if not exists tz[^;]*;\n)", bis); assert m; return m.group(1)
def push_remind_column():
    m = re.search(r"(alter table public\.marque_points_push\n  add column if not exists remind[^;]*;\n)", bis); assert m; return m.group(1)
def arcade_index():
    m = re.search(r"(create unique index if not exists marque_points_arcade_name\n[^;]*;\n)", bis); assert m; return m.group(1)
def alter(column):
    m = re.search(r"(alter table public\.marque_points_games\n  add column if not exists " + column + r"[^;]*;\n)", bis); assert m, column; return m.group(1)
out = "\n".join([
"""-- Mise à jour d'une base déjà en place — à passer une fois, en entier.
--
-- Supabase → SQL Editor → New query → collez tout ce fichier → Run.
-- Réponse attendue : « Success. No rows returned ».
--
-- Sans danger à repasser : rien ici n'efface de données, et tout ce qui
-- existe déjà est remplacé en place. Ce que ça apporte :
--
--   1. les invitations valent deux jours au lieu d'un ;
--   2. « Lien seulement » : un document que seuls ceux qui ont le lien voient,
--      absent des onglets et de l'agenda du groupe ;
--   3. l'organisateur : qui crée un sondage garde seul la main sur la date,
--      la clôture, la question, les choix et la suppression ; les autres
--      votent, et s'ajoutent eux-mêmes ;
--   4. un sondage se fond case par case au lieu d'être remplacé : une copie
--      en retard n'efface plus les votes arrivés entre-temps ;
--   5. ce qui est supprimé ne revient plus : un téléphone qui gardait un
--      sondage supprimé ne peut plus le recréer, ni le ranger dans un autre
--      groupe ; et un sondage clos ne prend plus de votes ;
--   6. les comptes, facultatifs : se connecter par e-mail retrouve ses
--      groupes et ses droits d'organisateur sur tout nouvel appareil ; et
--      chacun peut supprimer son compte et son adresse ;
--   7. un groupe peut exiger un compte : sans compte, un appareil n'y voit
--      plus ce qui est partagé, n'y partage plus et n'y invite plus ;
--   8. qui répond à un sondage par un lien peut y ajouter des choix, et
--      retirer ceux qu'il a ajoutés ;
--   9. l'agenda d'un groupe ne se tait plus parce qu'un autre agenda frappe à
--      une adresse coupée ; un groupe qui exige un compte ferme aussi son
--      agenda, la suppression et les lots aux clés sans compte ; seule une clé
--      qui fait entrer coupe l'agenda ; un lot ne se retire qu'avec une clé de
--      son groupe ; un sondage ne grossit plus sans fin sous les envois des
--      visiteurs ;
--  10. les changements arrivent aussitôt : la base annonce chaque écriture
--      sur Supabase Realtime (une annonce vide, sur un canal secret par
--      groupe), au lieu que l'app redemande toutes les quelques secondes ;
--  11. les notifications : un appareil qui les active est prévenu d'un
--      nouveau document dans ses groupes, d'une date retenue, et — s'il fait
--      entrer — de quelqu'un qui frappe (avec la fonction « notifier »).
--  12. couper le dernier appareil d'une personne — ou tout le groupe, avec le
--      bouton d'alarme — coupe aussi son lien de retour ; et taper des codes
--      au hasard ne bloque plus les liens de retour de tout le monde, ni ne
--      dit quels codes existent ;
--  13. le rappel de la veille : la veille d'un événement, entre 18 h et 23 h
--      à l'heure de chaque appareil, ce qui a lieu demain et ce qui reste à
--      faire (avec la fonction « notifier », appelée une fois l'heure) ;
--  14. les réactions et les mots : sur un sondage, un événement ou une
--      activité, ceux de chacun se fondent, comme les votes — et restent
--      permis sur ce qui est clos ;
--  15. un mot laissé sur un sondage, un événement ou une idée prévient le
--      groupe (avec la fonction « notifier »).
--  16. les prénoms d'un groupe : qui fait entrer en fixe la liste, chacun
--      dit lequel il est en entrant, et les listes, sondages et comptes du
--      groupe prennent leurs personnes dans cette liste.
--  17. le classement des jeux de l'app, par groupe : le meilleur score de
--      chaque prénom, par jeu et par difficulté.
--  18. le rappel une heure avant un événement qui a une heure, et le choix,
--      sur chaque appareil, des rappels qu'il veut (la veille, une heure avant).
--  19. deux votes arrivés au même instant sont gardés tous les deux ; ce
--      qu'un visiteur envoie de mal formé, ou daté du futur, est ignoré ; le
--      plafond d'essais d'un lot tient aussi contre des essais simultanés ; et
--      l'adresse de l'agenda ne donne plus aucun identifiant de document.
--
-- Généré depuis docs/DEPLOIEMENT.md, étape 2 bis ; un test vérifie que les
-- deux disent la même chose. Modifiez le guide, pas ce fichier seul.
""",
"-- 6 et 7. Les comptes, et les groupes qui en exigent un : les colonnes d'abord,\n-- que les fonctions ci-dessous lisent.\n" + accounts_column() + "\n" + accounts_required_column() + "\n-- 10. Le canal de chaque groupe, que la fonction suivante donne.\n" + channel_column()
+ "\n-- 16. Les prénoms du groupe.\n" + people_column(),
"-- 1. Deux jours pour une invitation.\n" + function('marque_points_invite'),
"-- 2. « Lien seulement », et 3. l'organisateur.\n" + alter('listed') + "\n" + alter('owner_hash'),
"-- 4. Les votes fondus case par case.\n" + function('marque_points_merge_votes'),
"-- 5. La trace de ce qui a été supprimé : des identifiants, rien du contenu.\n" + table('marque_points_gone'),
"""-- Les versions précédentes de l'écriture et de la suppression : remplacées
-- ci-dessous par des versions qui connaissent l'organisateur. Les laisser
-- ferait deux fonctions du même nom, entre lesquelles la base refuserait de
-- choisir. Ce sont des fonctions, pas des données : rien n'est perdu.
drop function if exists public.marque_points_put(text, jsonb, text);
drop function if exists public.marque_points_delete(text, text);
""",
"-- 8. Les choix qu'ajoutent les visiteurs.\n" + function('marque_points_add_options'),
function('marque_points_put'),
function('marque_points_delete'),
function('marque_points_group_docs'),
function('marque_points_agenda'),
"-- 9. L'agenda, et ce qu'un groupe qui exige un compte ferme aussi.\n" + function('marque_points_calendar'),
function('marque_points_forget_calendar'),
function('marque_points_put_set'),
function('marque_points_forget_set'),
function('marque_points_open_set'),
"-- Les mêmes droits qu'avant, sur les nouvelles versions, rien de plus ;\n-- et la fonte des votes n'est qu'un outil de l'écriture, pas une porte.\n" + "\n".join(
    [grant(n) for n in ['marque_points_invite', 'marque_points_put', 'marque_points_delete', 'marque_points_group_docs', 'marque_points_agenda',
                         'marque_points_calendar', 'marque_points_forget_calendar', 'marque_points_put_set', 'marque_points_forget_set']]
    + [revoke('marque_points_merge_votes'), revoke('marque_points_add_options')]) + "\n",
"-- 6. Les comptes : les secrets d'organisateur.\n"
+ table('marque_points_account') + "\n" + table('marque_points_account_owner')
+ "\n" + table('marque_points_account_cut'),
function('marque_points_account_cut_mark'),
trigger('marque_points_account_cut_mark'),
function('marque_points_account_link'),
function('marque_points_account_owner_put'),
function('marque_points_account_restore'),
function('marque_points_account_leave'),
function('marque_points_account_delete'),
"-- 7. Exiger un compte dans un groupe.\n" + function('marque_points_group_of'),
function('marque_points_group_keys'),
function('marque_points_set_accounts'),
function('marque_points_set_people'),
"-- 17. Le classement des jeux de l'app.\n" + table('marque_points_arcade') + arcade_index(),
function('marque_points_arcade_top'),
function('marque_points_arcade_score'),
"-- 10. Les changements annoncés aussitôt.\n" + function('marque_points_announce'),
function('marque_points_live'),
live_triggers(),
"-- 11. Les notifications.\n" + table('marque_points_push') + "create index if not exists marque_points_push_key on public.marque_points_push (key_id);\n\n"
+ table('marque_points_push_sent') + "\n" + table('marque_points_push_vapid'),
"-- 13. Le fuseau de chaque appareil, pour le rappel de la veille ; et l'abonnement\n-- qui le dit, à la place de celui d'avant, sans fuseau.\n" + push_tz_column()
+ "drop function if exists public.marque_points_push_subscribe(text, text, text, text, text, text);\n"
+ "-- 18. Les rappels que veut chaque appareil ; et l'abonnement qui le dit.\n" + push_remind_column()
+ "drop function if exists public.marque_points_push_subscribe(text, text, text, text, text, text, text);\n",
function('marque_points_push_subscribe'),
function('marque_points_push_unsubscribe'),
function('marque_points_push_vapid'),
function('marque_points_push_event'),
function('marque_points_push_knock'),
function('marque_points_push_reminders'),
function('marque_points_push_words'),
function('marque_points_push_gone'),
"-- Pour les comptes connectés seulement, pas pour la clé publique de la page.\n" + "\n".join(
    [revoke(n) for n in ['marque_points_account_link', 'marque_points_account_owner_put', 'marque_points_account_restore', 'marque_points_account_leave', 'marque_points_account_delete']]
    + [grant(n) for n in ['marque_points_account_link', 'marque_points_account_owner_put', 'marque_points_account_restore', 'marque_points_account_leave', 'marque_points_account_delete']]
    + [revoke('marque_points_account_cut_mark'), revoke('marque_points_announce'), revoke('marque_points_live')]
    + [grant(n) for n in ['marque_points_push_subscribe', 'marque_points_push_unsubscribe', 'marque_points_open_set']]
    + [revoke(n) for n in ['marque_points_push_vapid', 'marque_points_push_event', 'marque_points_push_knock', 'marque_points_push_reminders', 'marque_points_push_words', 'marque_points_push_gone']]
    + [grant(n) for n in ['marque_points_push_vapid', 'marque_points_push_event', 'marque_points_push_knock', 'marque_points_push_reminders', 'marque_points_push_words', 'marque_points_push_gone']]
    + [grant(n) for n in ['marque_points_group_of', 'marque_points_group_keys', 'marque_points_set_accounts', 'marque_points_set_people',
                          'marque_points_arcade_top', 'marque_points_arcade_score']]) + "\n",
"-- 12. Une personne sans plus aucun appareil perd son lien de retour ; les codes\n-- inconnus ne se comptent plus, et les retours n'ont plus de plafond.\n" + function('marque_points_person_out'),
trigger('marque_points_person_out'),
"drop function if exists public.marque_points_ask(text, text, text, text);\n" + function('marque_points_ask'),
function('marque_points_answer'),
function('marque_points_return'),
"\n".join([revoke('marque_points_person_out')] + [grant(n) for n in ['marque_points_ask', 'marque_points_return']]) + "\n",
])
(root / 'supabase/mise-a-jour.sql').write_text(out)
import sys
if '--coller' in sys.argv:
    # La version à coller dans Supabase : sans les commentaires, plus courte à
    # copier sur un téléphone ; les instructions sont exactement les mêmes.
    kept = [line for line in out.split('\n') if not re.match(r'^\s*--', line)]
    print(re.sub(r'\n{3,}', '\n\n', '\n'.join(kept)).strip())
else:
    print(len(out.splitlines()), 'lignes')
