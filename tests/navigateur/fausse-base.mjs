/**
 * A stand-in for the hosted database: the same functions, the same answers,
 * including the refusals — mirrors docs/DEPLOIEMENT.md.
 *
 *   node tests/navigateur/fausse-base.mjs              port 8123, la base à jour
 *   OLD=1 PORT=8124 node tests/navigateur/fausse-base.mjs   une base d'avant les groupes
 *   REPLACE=1 …                                          une base d'avant la fonte des votes
 *
 * Lancée par lancer.sh, une neuve pour chaque suite : elle garde tout en mémoire.
 */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

/**
 * Supabase Realtime, the little the app uses: a WebSocket speaking Phoenix
 * (JSON, 1.0.0), public channels, and an empty « changed » broadcast on each
 * write — on the document's channel, and on its group's when the group lists
 * it — as the trigger marque_points_live does. NOLIVE=1 leaves it out, like a
 * database where Realtime is off.
 */
const live = new Set(); // sockets: { write(message), topics: Set }
const channelOf = (groupId) => createHash('sha256').update(`canal|${groupId}`).digest('hex').slice(0, 32);
function announce(topic) {
  for (const socket of live) {
    if (socket.topics.has(topic)) {
      socket.write({ topic: `realtime:${topic}`, event: 'broadcast', payload: { type: 'broadcast', event: 'changed', payload: {} }, ref: null });
    }
  }
}
function announceRow(id, row) {
  // After the answer has left, as Realtime speaks after the commit.
  setTimeout(() => {
    announce(`doc-${id}`);
    if (row?.group && row.listed !== false && !row.code) announce(`group-${channelOf(row.group)}`);
  }, 30);
}
class AnnouncingRows extends Map {
  set(id, row) {
    super.set(id, row);
    announceRow(id, row);
    return this;
  }
  delete(id) {
    const row = this.get(id);
    const gone = super.delete(id);
    if (gone) announceRow(id, row);
    return gone;
  }
}

const rows = new AnnouncingRows(); // id → { data, code, tries, group }
const INVITES = new Map(); // code → { group, at }
const MISSES = new Map(); // nom de groupe → essais ratés
const CALENDARS = new Map();
const GONE = new Set(); // marque_points_gone : ce qui a été supprimé ne revient pas
const KEY = 'test-anon-key';
// La clé fondatrice d'un groupe fait entrer ; celles distribuées ensuite non.
const GROUPS = new Map([
  ['la-cle-famille', { id: 'grp_famille', name: 'Mifa' }],
  ['la-cle-copains', { id: 'grp_copains', name: 'Copains du mardi' }],
]);
const ADMITS = new Set(['la-cle-famille', 'la-cle-copains']);
const KEYS = [
  { id: 'key_famille', group: 'grp_famille', label: 'première clé', admits: true, key: 'la-cle-famille', at: Date.now() - 86400000 },
  { id: 'key_copains', group: 'grp_copains', label: 'première clé', admits: true, key: 'la-cle-copains', at: Date.now() - 86400000 },
];
const REQUESTS = []; // { id, group, name, label, ticket, state, at }
const PERSONS = []; // { id, group, name, token }
// Les comptes (Supabase Auth) : un code par adresse, un jeton par connexion.
const CODES = new Map(); // e-mail → code à six chiffres
const USERS = new Map(); // e-mail → id du compte
const ACCOUNTS = new Map(); // id du compte → prénom
const OWNED = new Map(); // `${compte}|${doc}` → secret d'organisateur
const CUT = new Map(); // `${compte}|${groupe}` → quand une clé du compte y a été coupée
const REQUIRED = new Set(); // groupes qui exigent un compte
// Les prénoms fixés d'un groupe : id du groupe → liste.
const PEOPLE = new Map();
// Le classement des jeux : `${groupe}|${jeu}|${difficulté}` → [{ name, score, at }].
const ARCADE = new Map();
const REVOKED = new Set(); // comptes déconnectés partout : leur jeton de renouvellement ne sert plus
const PUSH = []; // marque_points_push : { endpoint, group, lang, app, tz, remind }
const NOTIFIED = []; // ce que la fonction « notifier » a reçu
// Une clé publique VAPID quelconque, de la bonne forme (un point P-256 brut).
const VAPID_PUBLIC = 'BA3xkPq8MXN8qJ3wk_0BrivFfuUnIdGzFWzitn3FfhXJyS5nAgjhs3xLrV-TvwrlAz6OYo_vwuqCGf6w7SIYtlw';
const port = Number(process.env.PORT) || 8123;
const old = process.env.OLD === '1';
// La fonction « notifier » : en place ('ok'), absente ('absent' : NONOTIFIER=1,
// une base d'avant) ou sans les tables de la base ('database') — une suite en
// change par /__notifier?mode=….
let notifierMode = old || process.env.NONOTIFIER === '1' ? 'absent' : 'ok';

const server = createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST,OPTIONS',
    });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  const raise = (message) => send(400, { code: 'P0001', message });
  // Comme Supabase pour une fonction qui n'existe pas : un 404 sans en-têtes
  // CORS, préflight compris. La page n'en lit rien : le navigateur dit
  // seulement que la requête a échoué, comme sans réseau.
  if (req.url === '/functions/v1/notifier' && notifierMode === 'absent') {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }));
    return;
  }
  if (req.method === 'OPTIONS') return send(204);
  // Pour les tests : ce que la fonction « notifier » a reçu, et les abonnements ;
  // ?mode=… la met en place, l'enlève ou lui retire la base.
  if (req.url.startsWith('/__notifier')) {
    notifierMode = new URL(req.url, 'http://x').searchParams.get('mode') || notifierMode;
    return send(200, { calls: NOTIFIED, subscriptions: PUSH });
  }
  // Pour les tests : le code que l'e-mail aurait porté.
  if (req.url.startsWith('/__code?')) {
    return send(200, { code: CODES.get(new URL(req.url, 'http://x').searchParams.get('email')) ?? null });
  }
  if (req.headers.apikey !== KEY) return send(401, { message: 'Invalid API key' });

  let body = '';
  for await (const chunk of req) body += chunk;
  const at = body ? JSON.parse(body) : {};
  const fn = req.url.split('/').pop();

  // La fonction « notifier », réduite à ce qu'elle reçoit : chiffrer et envoyer
  // est l'affaire de tests/notifier.test.js et tests/webpush.test.js.
  if (req.url === '/functions/v1/notifier') {
    // Ce que répond la vraie quand la base lui refuse ses fonctions.
    if (notifierMode === 'database') return send(502, { status: 'error', message: 'database unreachable' });
    NOTIFIED.push(at);
    if (at.action === 'key') return send(200, { status: 'ok', key: VAPID_PUBLIC });
    return send(200, { status: 'ok', sent: 0 });
  }

  if (req.url.startsWith('/auth/v1/')) {
    if (old) return send(404, { message: 'not found' });
    const session = (id, email) => ({
      access_token: `tok-${id}-${Math.random().toString(36).slice(2, 8)}`, refresh_token: `ref-${id}`,
      expires_in: 3600, user: { id, email },
    });
    if (req.url.startsWith('/auth/v1/otp')) {
      const email = String(at.email ?? '').trim().toLowerCase();
      if (!/@/.test(email)) return send(400, { msg: 'invalid email' });
      CODES.set(email, String(Math.floor(100000 + Math.random() * 900000)));
      return send(200, {});
    }
    if (req.url.startsWith('/auth/v1/verify')) {
      const email = String(at.email ?? '').trim().toLowerCase();
      if (!CODES.get(email) || CODES.get(email) !== String(at.token)) return send(403, { msg: 'Token has expired or is invalid' });
      CODES.delete(email);
      if (!USERS.has(email)) USERS.set(email, `00000000-0000-4000-8000-${String(USERS.size + 1).padStart(12, '0')}`);
      REVOKED.delete(USERS.get(email));
      return send(200, session(USERS.get(email), email));
    }
    if (req.url.startsWith('/auth/v1/logout')) {
      const id = /^Bearer tok-([0-9a-f-]{36})-/.exec(String(req.headers.authorization ?? ''))?.[1];
      if (id && req.url.includes('scope=global')) REVOKED.add(id);
      return send(204);
    }
    if (req.url.startsWith('/auth/v1/token')) {
      const id = String(at.refresh_token ?? '').replace(/^ref-/, '');
      if (REVOKED.has(id)) return send(400, { msg: 'Invalid Refresh Token: Refresh Token Revoked' });
      const email = [...USERS].find(([, uid]) => uid === id)?.[0];
      if (!email) return send(400, { msg: 'Invalid Refresh Token' });
      return send(200, session(id, email));
    }
    return send(404, { message: 'not found' });
  }

  if (fn.startsWith('marque_points_account_')) {
    if (old) return send(404, { code: 'PGRST202', message: `Could not find the function public.${fn}` });
    const bearer = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
    const user = /^tok-([0-9a-f-]{36})-/.exec(bearer)?.[1];
    if (!user) return raise('connexion requise');
    if (fn === 'marque_points_account_link') {
      const row = KEYS.find((one) => one.key === at.p_key);
      if (!row) return send(200, { status: 'unknown' });
      row.user = user;
      if ((CUT.get(`${user}|${row.group}`) ?? Infinity) < row.at) CUT.delete(`${user}|${row.group}`);
      if (String(at.p_name ?? '').trim()) ACCOUNTS.set(user, String(at.p_name).trim().slice(0, 40));
      return send(200, { status: 'ok', id: row.group });
    }
    if (fn === 'marque_points_account_owner_put') {
      const held = rows.get(at.p_id);
      if (!held || !held.owner || held.owner !== at.p_secret) return send(200, { status: 'unknown' });
      OWNED.set(`${user}|${at.p_id}`, at.p_secret);
      return send(200, { status: 'ok' });
    }
    if (fn === 'marque_points_account_restore') {
      const have = new Set(Array.isArray(at.p_have) ? at.p_have : []);
      const mine = KEYS.filter((one) => one.user === user && !have.has(one.group) && !CUT.has(`${user}|${one.group}`));
      const groups = [];
      for (const groupId of new Set(mine.map((one) => one.group))) {
        const group = [...GROUPS.values()].find((g) => g.id === groupId);
        const admits = mine.some((one) => one.group === groupId && one.admits);
        const key = `cle-compte-${Math.random().toString(36).slice(2, 10)}`;
        GROUPS.set(key, group);
        if (admits) ADMITS.add(key);
        KEYS.push({
          id: `key_${Math.random().toString(36).slice(2, 10)}`, group: groupId,
          label: [ACCOUNTS.get(user), String(at.p_label ?? '')].filter(Boolean).join(' · ').slice(0, 80),
          admits, key, user, at: Date.now(),
        });
        groups.push({ id: groupId, name: group?.name ?? '', key, admits });
      }
      const owners = {};
      for (const [pair, secret] of OWNED) {
        const [who, doc] = pair.split('|');
        if (who === user && rows.has(doc)) owners[doc] = secret;
      }
      return send(200, { status: 'ok', name: ACCOUNTS.get(user) ?? '', groups, owners });
    }
    if (fn === 'marque_points_account_delete') {
      for (const one of KEYS) if (one.user === user) one.user = null;
      for (const pair of [...OWNED.keys()]) if (pair.startsWith(`${user}|`)) OWNED.delete(pair);
      for (const pair of [...CUT.keys()]) if (pair.startsWith(`${user}|`)) CUT.delete(pair);
      ACCOUNTS.delete(user);
      for (const [email, id] of [...USERS]) if (id === user) USERS.delete(email);
      return send(200, { status: 'ok' });
    }
    if (fn === 'marque_points_account_leave') {
      const row = KEYS.find((one) => one.key === at.p_key);
      if (!row) return send(200, { status: 'unknown' });
      for (const one of KEYS) if (one.group === row.group && one.user === user) one.user = null;
      return send(200, { status: 'ok' });
    }
  }
  const lot = (id) => { const row = rows.get(id); return row?.code ? row : null; };
  // Une clé qui n'est à aucun compte, dans un groupe qui en exige un : fermée.
  const closed = (key) => {
    const group = GROUPS.get(key);
    return Boolean(group && REQUIRED.has(group.id) && !KEYS.find((one) => one.key === key)?.user);
  };

  if (fn === 'marque_points_get') {
    const row = rows.get(at.p_id);
    return send(200, row && !row.code ? row.data : null); // a lot is invisible here
  }
  if (fn === 'marque_points_put') {
    if (lot(at.p_id)) return send(204); // never overwrites a lot
    const held = rows.get(at.p_id);
    if (!held) {
      if (process.env.REPLACE !== '1' && GONE.has(at.p_id)) return raise('document supprime');
      // Starting to share takes a group key; contributing takes none.
      const group = GROUPS.get(at.p_key);
      if (!group || closed(at.p_key)) return raise('cle de groupe invalide');
      // « Lien seulement » : fixé à la première écriture, comme dans le SQL.
      rows.set(at.p_id, {
        data: at.p_data, code: null, tries: 0, group: group.id, listed: !at.p_data?.linkOnly,
        // L'organisateur, comme dans le SQL : fixé à la première écriture.
        owner: typeof at.p_owner === 'string' && at.p_owner.length >= 16 ? at.p_owner : null,
      });
      return send(204);
    }
    // Une personne abîmée n'entre pas, comme dans le SQL.
    const isPerson = (person) => typeof person?.id === 'string' && typeof person?.name === 'string';
    // Les votes fondus case par case, comme marque_points_merge_votes.
    const mergeVotes = (stored = {}, incoming = {}) => {
      const out = { ...stored };
      for (const [key, vote] of Object.entries(incoming || {})) {
        const was = out[key];
        if (!vote || typeof vote !== 'object') continue; // pas une case, comme dans le SQL
        if (!was || (vote?.at || 0) >= (was?.at || 0)) out[key] = vote;
      }
      return out;
    };
    // Les choix d'une autre copie qui manquent, à la suite, sauf les supprimés,
    // comme marque_points_add_options.
    const addOptions = (kept, more, removed = {}) => {
      const base = Array.isArray(kept) ? kept : [];
      const known = new Set(base.map((option) => option.id));
      return [...base, ...(Array.isArray(more) ? more : []).filter((option) =>
        typeof option?.id === 'string' && typeof option?.text === 'string' && !known.has(option.id) && !(option.id in (removed || {})))];
    };
    if (!held.owner || at.p_owner === held.owner) {
      let data = at.p_data;
      if (data && 'unlock' in data) { data = { ...data }; delete data.unlock; }
      // REPLACE=1 : la base d'avant, qui remplace — pour vérifier que l'app seule suffit.
      if (process.env.REPLACE !== '1' && held.data?.kind === 'poll' && data?.kind === 'poll') {
        data = {
          ...data,
          votes: mergeVotes(held.data.votes, data.votes),
          // Les réactions et les mots, comme les votes.
          reacts: mergeVotes(held.data.reacts, data.reacts),
          comments: mergeVotes(held.data.comments, data.comments),
          options: addOptions(data.options, held.data.options, { ...held.data.removed, ...data.removed }),
          people: (data.peopleAt || 0) >= (held.data.peopleAt || 0) ? (data.people || []) : (held.data.people || []),
          peopleAt: Math.max(held.data.peopleAt || 0, data.peopleAt || 0),
          updatedAt: Math.max(held.data.updatedAt || 0, data.updatedAt || 0),
        };
      }
      rows.set(at.p_id, { ...held, data });
      return send(204);
    }
    // Quelqu'un d'autre que l'organisateur : ses votes, et les personnes et les choix qu'il ajoute.
    if (held.data?.kind !== 'poll') return send(204);
    if (held.data.closedAt) {
      // Clos : plus de votes ; les réactions et les mots, toujours.
      rows.set(at.p_id, {
        ...held,
        data: {
          ...held.data,
          reacts: mergeVotes(held.data.reacts, at.p_data?.reacts),
          comments: mergeVotes(held.data.comments, at.p_data?.comments),
          // Et du monde en plus à un événement, sans retirer personne.
          people: [...(held.data.people || []), ...(held.data.fixed && Array.isArray(at.p_data?.people) ? at.p_data.people : [])
            .filter((person) => isPerson(person) && !(held.data.people || []).some((old) => old.id === person.id))],
          peopleAt: held.data.fixed ? Math.max(held.data.peopleAt || 0, at.p_data?.peopleAt || 0) : held.data.peopleAt,
          updatedAt: Math.max(held.data.updatedAt || 0, at.p_data?.updatedAt || 0),
        },
      });
      return send(204);
    }
    const known = new Set((held.data.people || []).map((person) => person.id));
    // Ses propres choix, qu'il retire en en montrant le secret.
    const unlock = at.p_data?.unlock || {};
    const drop = {};
    for (const option of held.data.options || []) {
      const secret = unlock[option.id];
      if (typeof secret === 'string' && typeof option.by === 'string'
          && createHash('sha256').update(secret).digest('hex') === option.by) drop[option.id] = Date.now();
    }
    const removed = { ...held.data.removed, ...drop };
    const votes = mergeVotes(held.data.votes, at.p_data?.votes);
    for (const key of Object.keys(votes)) if (drop[key.split('|')[1]]) delete votes[key];
    rows.set(at.p_id, {
      ...held,
      data: {
        ...held.data,
        votes,
        reacts: mergeVotes(held.data.reacts, at.p_data?.reacts),
        comments: mergeVotes(held.data.comments, at.p_data?.comments),
        removed,
        people: [...(held.data.people || []), ...(at.p_data?.people || []).filter((person) => isPerson(person) && !known.has(person.id))],
        options: addOptions((held.data.options || []).filter((option) => !drop[option.id]), at.p_data?.options, removed),
        peopleAt: Math.max(held.data.peopleAt || 0, at.p_data?.peopleAt || 0),
        updatedAt: Math.max(held.data.updatedAt || 0, at.p_data?.updatedAt || 0),
      },
    });
    return send(204);
  }
  if (fn === 'marque_points_delete') {
    const held = rows.get(at.p_id);
    if (!held || held.code) return send(204);
    if (GROUPS.get(at.p_key)?.id !== held.group || closed(at.p_key)) return raise('cle de groupe invalide');
    if (held.owner && at.p_owner !== held.owner) return raise("reserve a l'organisateur");
    rows.delete(at.p_id);
    GONE.add(at.p_id);
    return send(204);
  }

  if (old) return send(404, { code: 'PGRST202', message: `Could not find the function public.${fn}` });

  if (fn === 'marque_points_group_of') {
    const group = GROUPS.get(at.p_key);
    return send(200, group ? {
      ...group, admits: ADMITS.has(at.p_key), accounts: REQUIRED.has(group.id),
      linked: Boolean(KEYS.find((one) => one.key === at.p_key)?.user), channel: channelOf(group.id),
      people: PEOPLE.get(group.id) ?? [], who: PERSONS.find((one) => one.id === KEYS.find((key) => key.key === at.p_key)?.person)?.name ?? null,
    } : null);
  }
  if (fn === 'marque_points_push_subscribe') {
    const group = GROUPS.get(at.p_key);
    if (!group) return send(200, { status: 'unknown' });
    if (closed(at.p_key)) return send(200, { status: 'account' });
    // Comme la base : les services d'envoi des navigateurs, et rien d'autre.
    if (!/^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)\/\S+$/
      .test(String(at.p_endpoint ?? ''))) return raise('abonnement invalide');
    const held = PUSH.find((one) => one.endpoint === at.p_endpoint && one.group === group.id);
    const kept = PUSH.filter((one) => one !== held);
    PUSH.length = 0;
    PUSH.push(...kept, {
      endpoint: at.p_endpoint, group: group.id, lang: at.p_lang, app: at.p_app, tz: at.p_tz ?? 'Europe/Paris',
      remind: at.p_remind ?? held?.remind ?? 'eve hour',
    });
    return send(200, { status: 'ok' });
  }
  if (fn === 'marque_points_push_unsubscribe') {
    const kept = PUSH.filter((one) => one.endpoint !== at.p_endpoint);
    PUSH.length = 0;
    PUSH.push(...kept);
    return send(204);
  }
  if (fn === 'marque_points_set_accounts') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key)) return raise('cette cle ne fait pas entrer');
    const bearer = /^Bearer tok-([0-9a-f-]{36})-/.exec(String(req.headers.authorization ?? ''))?.[1];
    if (at.p_on && (!bearer || KEYS.find((one) => one.key === at.p_key)?.user !== bearer)) return send(200, { status: 'account' });
    if (at.p_on) REQUIRED.add(group.id);
    else REQUIRED.delete(group.id);
    return send(200, { status: 'ok' });
  }
  if (fn === 'marque_points_arcade_top' || fn === 'marque_points_arcade_score') {
    const group = GROUPS.get(at.p_key);
    const top = () => [...(ARCADE.get(`${group.id}|${at.p_game}|${at.p_mode}`) ?? [])]
      .sort((a, b) => b.score - a.score || a.at - b.at).slice(0, 10);
    if (fn === 'marque_points_arcade_top') return send(200, group && !closed(at.p_key) ? top() : []);
    if (!group || closed(at.p_key)) return send(200, { status: 'key' });
    // Comme la base : jeu, difficulté, prénom et score vérifiés ; le meilleur par prénom.
    let name = String(at.p_name ?? '').trim().slice(0, 24);
    if (!['glouton', 'snake'].includes(at.p_game) || !['easy', 'normal', 'hard'].includes(at.p_mode)
        || !name || !(at.p_score > 0) || at.p_score > 1e7) return send(200, { status: 'invalid' });
    const people = PEOPLE.get(group.id) ?? [];
    if (people.length) {
      name = people.find((one) => one.toLowerCase() === name.toLowerCase());
      if (!name) return send(200, { status: 'name' });
    }
    const list = ARCADE.get(`${group.id}|${at.p_game}|${at.p_mode}`) ?? [];
    const mine = list.find((one) => one.name.toLowerCase() === name.toLowerCase());
    if (!mine) list.push({ name, score: at.p_score, at: Date.now() });
    else if (mine.score < at.p_score) Object.assign(mine, { name, score: at.p_score, at: Date.now() });
    ARCADE.set(`${group.id}|${at.p_game}|${at.p_mode}`, list);
    return send(200, { status: 'ok', top: top() });
  }
  if (fn === 'marque_points_set_people') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key) || closed(at.p_key)) return raise('cette cle ne fait pas entrer');
    if (!Array.isArray(at.p_people)) return send(200, { status: 'invalid' });
    // Comme la base : nettoyés, une fois chacun, dans l'ordre donné, 60 au plus.
    const seen = new Set();
    const people = [];
    for (const given of at.p_people) {
      const name = String(given ?? '').trim().slice(0, 24);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      people.push(name);
    }
    PEOPLE.set(group.id, people.slice(0, 60));
    setTimeout(() => announce(`group-${channelOf(group.id)}`), 30);
    return send(200, { status: 'ok', people: PEOPLE.get(group.id) });
  }
  if (fn === 'marque_points_invite') {
    const group = GROUPS.get(at.p_key);
    if (!group || closed(at.p_key)) return raise('cle de groupe invalide');
    const code = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
    const uses = Math.max(1, Math.min(at.p_uses ?? 1, 200));
    INVITES.set(code, { group, at: Date.now(), uses });
    return send(200, { code, name: group.name, minutes: at.p_minutes ?? 30, uses });
  }
  if (fn === 'marque_points_ask') {
    // Comme la base : un code inconnu ne se compte nulle part ; un vrai code
    // donné avec un autre nom se compte sur son groupe.
    const invite = INVITES.get(String(at.p_code ?? ''));
    if (!invite) return send(200, { status: 'unknown' });
    const name = invite.group.name.toLowerCase();
    const misses = MISSES.get(name) ?? 0;
    if (misses >= 20) return send(200, { status: 'busy' });
    if (String(at.p_name ?? '').trim().toLowerCase() !== name) {
      MISSES.set(name, misses + 1);
      return send(200, { status: 'unknown' });
    }
    if (REQUESTS.filter((row) => row.group === invite.group.id && row.state === 'waiting').length >= 50) {
      return send(200, { status: 'busy' });
    }

    // Les prénoms du groupe sont fixés : qui frappe dit lequel il est, ou
    // reçoit la liste — sans rien consommer.
    const fixed = PEOPLE.get(invite.group.id) ?? [];
    let who = String(at.p_who ?? '').trim().slice(0, 24);
    if (fixed.length) {
      const listed = fixed.find((one) => one.toLowerCase() === who.toLowerCase());
      if (listed) who = listed;
      else if (!(at.p_new === true && who)) return send(200, { status: 'who', people: fixed });
    }

    invite.uses -= 1;
    if (invite.uses <= 0) INVITES.delete(String(at.p_code));
    MISSES.delete(name);

    const ticket = `jeton-${Math.random().toString(36).slice(2, 12)}`;
    setTimeout(() => announce(`group-${channelOf(invite.group.id)}`), 30);
    REQUESTS.push({
      id: `req_${Math.random().toString(36).slice(2, 10)}`,
      group: invite.group.id,
      name: who,
      label: String(at.p_label ?? '').trim().slice(0, 80),
      ticket,
      state: 'waiting',
      at: Date.now(),
    });
    return send(200, { status: 'waiting', ticket, id: invite.group.id, name: invite.group.name });
  }
  if (fn === 'marque_points_claim') {
    const held = REQUESTS.find((row) => row.ticket === at.p_ticket);
    if (!held) {
      const group = GROUPS.get(at.p_ticket);
      // La demande a pu être effacée : si le jeton ouvre le groupe, c'est un oui.
      if (group) return send(200, { status: 'ok', id: group.id, name: group.name });
      return send(200, { status: 'unknown' });
    }
    const group = [...GROUPS.values()].find((row) => row.id === held.group);
    if (held.state === 'waiting') return send(200, { status: 'waiting', name: group?.name ?? '' });
    if (held.state === 'refused') return send(200, { status: 'refused' });
    return send(200, { status: 'ok', id: held.group, name: group?.name ?? '' });
  }
  if (fn === 'marque_points_requests') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key)) return raise('cette cle ne fait pas entrer');
    return send(200, REQUESTS
      .filter((row) => row.group === group.id && row.state === 'waiting')
      .map((row) => ({ id: row.id, name: row.name, label: row.label, at: row.at })));
  }
  if (fn === 'marque_points_answer') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key)) return raise('cette cle ne fait pas entrer');
    const held = REQUESTS.find((row) => row.id === at.p_id && row.group === group.id && row.state === 'waiting');
    if (!held) return send(200, { status: 'unknown' });
    if (!at.p_accept) {
      held.state = 'refused';
      return send(200, { status: 'refused' });
    }
    held.state = 'ok';
    // Accepter fait entrer une personne ; l'appareil lui est rattaché.
    const person = { id: `per_${Math.random().toString(36).slice(2, 10)}`, group: group.id, name: held.name, token: null };
    PERSONS.push(person);
    // Un prénom entré « hors liste » rejoint la liste fixée du groupe.
    const fixed = PEOPLE.get(group.id) ?? [];
    if (fixed.length && held.name && !fixed.some((one) => one.toLowerCase() === held.name.toLowerCase())) {
      PEOPLE.set(group.id, [...fixed, held.name]);
    }
    // Le jeton devient la clé de cet appareil, sans rien faire circuler.
    GROUPS.set(held.ticket, group);
    KEYS.push({
      id: `key_${Math.random().toString(36).slice(2, 10)}`,
      group: group.id,
      label: [held.name, held.label].filter(Boolean).join(' · ').slice(0, 80),
      admits: false,
      key: held.ticket,
      person: person.id,
      at: Date.now(),
    });
    return send(200, { status: 'ok' });
  }
  if (fn === 'marque_points_group_keys') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key)) return raise('cette cle ne fait pas entrer');
    return send(200, KEYS
      .filter((row) => row.group === group.id)
      .map((row) => {
        const person = PERSONS.find((p) => p.id === row.person);
        return {
          id: row.id,
          label: row.label,
          admits: row.admits,
          mine: row.key === at.p_key,
          person: row.person ?? null,
          who: person?.name ?? null,
          link: Boolean(person?.token),
          account: Boolean(row.user),
          at: row.at,
        };
      }));
  }
  if (fn === 'marque_points_my_link') {
    const row = KEYS.find((k) => k.key === at.p_key);
    const person = row && PERSONS.find((p) => p.id === row.person);
    if (!person) return send(200, { status: 'none' });
    person.token = Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
    return send(200, { status: 'ok', token: person.token, name: person.name });
  }
  if (fn === 'marque_points_return') {
    const person = PERSONS.find((p) => p.token && p.token === at.p_token);
    if (!person) return send(200, { status: 'unknown' });
    const group = [...GROUPS.values()].find((g) => g.id === person.group);
    const key = `cle-retour-${Math.random().toString(36).slice(2, 10)}`;
    GROUPS.set(key, group);
    KEYS.push({
      id: `key_${Math.random().toString(36).slice(2, 10)}`,
      group: person.group,
      label: [person.name, String(at.p_label ?? '')].filter(Boolean).join(' · ').slice(0, 80),
      admits: false,
      key,
      person: person.id,
      at: Date.now(),
    });
    return send(200, { status: 'ok', key, who: person.name, id: person.group, name: group?.name ?? '' });
  }
  if (fn === 'marque_points_forget_link') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key)) return raise('cette cle ne fait pas entrer');
    const person = PERSONS.find((p) => p.id === at.p_person && p.group === group.id);
    if (!person) return send(200, { status: 'unknown' });
    person.token = null;
    return send(200, { status: 'ok' });
  }
  // L'agenda : un jeton par groupe, fabriqué à la demande et révocable.
  if (fn === 'marque_points_calendar') {
    const group = GROUPS.get(at.p_key);
    if (!group) return send(200, { status: 'unknown' });
    if (closed(at.p_key)) return send(200, { status: 'account' });
    if (!CALENDARS.has(group.id)) {
      CALENDARS.set(group.id, Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''));
    }
    return send(200, { status: 'ok', token: CALENDARS.get(group.id), name: group.name });
  }
  if (fn === 'marque_points_forget_calendar') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key) || closed(at.p_key)) return send(200, { status: 'unknown' });
    CALENDARS.delete(group.id);
    return send(200, { status: 'ok' });
  }
  if (fn === 'marque_points_set_admits') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key)) return raise('cette cle ne fait pas entrer');
    const row = KEYS.find((k) => k.id === at.p_id && k.group === group.id);
    if (!row) return send(200, { status: 'unknown' });
    const allow = Boolean(at.p_allow);
    if (row.admits === allow) return send(200, { status: 'ok' });
    if (!allow && KEYS.filter((k) => k.group === group.id && k.admits).length <= 1) {
      return send(200, { status: 'last' });
    }
    row.admits = allow;
    if (allow) ADMITS.add(row.key);
    else ADMITS.delete(row.key);
    return send(200, { status: 'ok' });
  }
  if (fn === 'marque_points_cut_key') {
    const group = GROUPS.get(at.p_key);
    if (!group || !ADMITS.has(at.p_key)) return raise('cette cle ne fait pas entrer');
    const index = KEYS.findIndex((row) => row.id === at.p_id && row.group === group.id);
    if (index < 0) return send(200, { status: 'unknown' });
    if (KEYS[index].admits && KEYS.filter((row) => row.group === group.id && row.admits).length <= 1) {
      return send(200, { status: 'last' });
    }
    const [cut] = KEYS.splice(index, 1);
    if (cut.user) CUT.set(`${cut.user}|${cut.group}`, Date.now());
    // Le dernier appareil d'une personne coupé, son lien de retour l'est aussi.
    const person = cut.person && !KEYS.some((row) => row.person === cut.person) && PERSONS.find((p) => p.id === cut.person);
    if (person) person.token = null;
    GROUPS.delete(cut.key);
    ADMITS.delete(cut.key);
    return send(200, { status: 'ok' });
  }
  if (fn === 'marque_points_group_docs') {
    const group = GROUPS.get(at.p_key);
    if (!group || closed(at.p_key)) return send(200, []);
    return send(200, [...rows.entries()]
      .filter(([, row]) => !row.code && row.group === group.id && row.listed !== false)
      .map(([id, row]) => ({ id, updatedAt: row.data?.updatedAt ?? null })));
  }

  if (fn === 'marque_points_put_set') {
    const group = GROUPS.get(at.p_key);
    if (!group || closed(at.p_key)) return raise('cle de groupe invalide');
    if (!/^[0-9]{6}$/.test(String(at.p_code ?? ''))) return raise('code invalide');
    if (rows.has(at.p_id)) return raise('duplicate key value violates unique constraint');
    rows.set(at.p_id, { data: at.p_data, code: at.p_code, tries: 0, group: group.id });
    return send(204);
  }
  if (fn === 'marque_points_open_set') {
    const row = lot(at.p_id);
    if (!row) return send(200, { status: 'unknown' });
    if (row.tries >= 10) return send(200, { status: 'locked' });
    if (row.code !== at.p_code) {
      row.tries += 1;
      return send(200, { status: 'wrong', left: 10 - row.tries });
    }
    row.tries = 0;
    return send(200, { status: 'ok', set: row.data });
  }
  if (fn === 'marque_points_forget_set') {
    const group = GROUPS.get(at.p_key);
    if (!group || closed(at.p_key)) return raise('cle de groupe invalide');
    const held = lot(at.p_id);
    if (!held || (held.group && held.group !== group.id)) return send(200, { status: 'unknown' });
    rows.delete(at.p_id);
    return send(200, { status: 'ok' });
  }

  return send(404, { code: 'PGRST202', message: 'function not found' });
});

/** The WebSocket by hand: the handshake, then unmasked text frames out and masked ones in. */
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  if (old || process.env.NOLIVE === '1' || url.pathname !== '/realtime/v1/websocket' || url.searchParams.get('apikey') !== KEY) {
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    return;
  }
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const client = {
    topics: new Set(),
    write(message) {
      const text = Buffer.from(JSON.stringify(message));
      const head = text.length < 126 ? Buffer.from([0x81, text.length])
        : Buffer.from([0x81, 126, text.length >> 8, text.length & 255]);
      socket.write(Buffer.concat([head, text]));
    },
  };
  live.add(client);
  let pending = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 2) {
      const opcode = pending[0] & 15;
      let length = pending[1] & 127;
      let offset = 2;
      if (length === 126) { length = pending.readUInt16BE(2); offset = 4; }
      if (pending.length < offset + 4 + length) return;
      const mask = pending.subarray(offset, offset + 4);
      const data = Buffer.from(pending.subarray(offset + 4, offset + 4 + length)).map((byte, i) => byte ^ mask[i % 4]);
      pending = pending.subarray(offset + 4 + length);
      if (opcode === 8) { socket.end(); return; }
      if (opcode !== 1) continue;
      let message = null;
      try { message = JSON.parse(data.toString()); } catch { continue; }
      const topic = String(message.topic ?? '').replace(/^realtime:/, '');
      if (message.event === 'phx_join') {
        client.topics.add(topic);
        client.write({ topic: message.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: message.ref });
      } else if (message.event === 'phx_leave') {
        client.topics.delete(topic);
      } else if (message.event === 'heartbeat') {
        client.write({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: message.ref });
      }
    }
  });
  const forget = () => live.delete(client);
  socket.on('close', forget);
  socket.on('error', forget);
});

server.listen(port, () => console.log(`fake database on ${port}${old ? ' (not updated)' : ''}`));
