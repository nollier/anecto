// Bilan de l'année, score des lecteurs, série à sauver, destinataires.

import { before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { anecdote, connecter, creerBase, lecteur, servie, uid } from './base.ts';

let db: PGlite;
before(async () => {
  db = await creerBase();
});
beforeEach(async () => {
  await db.exec(`
    truncate auth.users, public.anecdotes, public.quiz_reponses, public.feedback, public.evenements,
             public.notifications_quotidiennes, public.rappels_push cascade;
  `);
});

async function lueLe(user: string, jour: string, ville = 'Lyon', luLe = jour) {
  const id = await anecdote(db, `${ville} ${jour}`, { city: ville });
  await db.query(
    `insert into public.user_anecdote_history (user_id, anecdote_id, sent_on, read_at)
     values ($1, $2, $3::date, ($4::date + time '00:30') at time zone 'Europe/Paris')`,
    [user, id, jour, luLe],
  );
  return id;
}

test('bilan : l’année du lecteur, dans son fuseau, avec le joker', async () => {
  const u = await lecteur(db, 1);
  await lueLe(u, '2025-12-31');
  // 00 h 30 le 1er janvier à Paris est encore 2025 en UTC : compté en 2026.
  for (const j of ['2026-01-01', '2026-01-02', '2026-01-04']) await lueLe(u, j);
  await lueLe(u, '2026-03-01', 'Nice', '2026-03-05');
  await db.query(
    `insert into public.quiz_reponses values
       ($1, gen_random_uuid(), true, true, '2026-05-01'), ($1, gen_random_uuid(), true, false, '2026-05-02'),
       ($1, gen_random_uuid(), true, true, '2025-05-01')`, [u]);
  await db.query(
    `insert into public.feedback values ($1, gen_random_uuid(), 'adore', '2026-05-01'),
       ($1, gen_random_uuid(), 'incomplete', '2026-05-01')`, [u]);

  const r = await db.query('select * from public.mon_bilan(2026)');
  assert.deepEqual(r.rows, [{
    annee: 2026, lues: 4, jours: 4, ville: 'Lyon', villes: 2, record: 3,
    quiz_repondus: 2, quiz_bonnes: 1, adorees: 1,
  }]);
});

test('bilan : rien lu donne une ligne à zéro, jamais les lectures d’un autre', async () => {
  await lueLe(await lecteur(db, 1), '2026-01-01');
  await lecteur(db, 2);
  const [b] = (await db.query<Record<string, unknown>>('select * from public.mon_bilan(2026)')).rows;
  assert.deepEqual([b.lues, b.ville, b.record], [0, null, 0]);
  await connecter(db, null);
  await assert.rejects(db.query('select * from public.mon_bilan(2026)'), /Non authentifié/);
});

test('score des lecteurs : après avoir répondu, et à partir de dix réponses', async () => {
  const q = await anecdote(db, 'q');
  const score = async () => (await db.query('select * from public.score_lecteurs_quiz($1)', [q])).rows;
  const repondre = (n: number, juste: boolean) =>
    db.query('insert into public.quiz_reponses values ($1, $2, true, $3)', [uid(n), q, juste]);

  for (let n = 1; n <= 9; n++) await repondre(n, n <= 4);
  await connecter(db, uid(1));
  assert.deepEqual(await score(), []);
  await repondre(10, false);
  assert.deepEqual(await score(), [{ reponses: 10, justes: 4 }]);
  await connecter(db, uid(99));
  assert.deepEqual(await score(), [], 'sans avoir répondu, le score soufflerait la réponse');
});

/** Lecteur à notifier maintenant, qui a lu il y a `reculs` jours. */
async function aNotifier(n: number, reculs: number[], heure = '0 hours') {
  const u = await lecteur(db, n, { expo_push_token: `jeton-${n}` });
  await db.query(
    `update public.profiles set notification_hour = ((now() at time zone 'Europe/Paris') - $2::interval)::time where id = $1`,
    [u, heure],
  );
  for (const recul of reculs) await servie(db, u, await anecdote(db, `${n}-${recul}`), recul);
  return u;
}

test('notification : la série à sauver, seulement quand le joker est en jeu', async () => {
  await aNotifier(1, [4, 3, 2]); // hier manqué
  await aNotifier(2, [3, 2, 1]); // rien de manqué
  await aNotifier(3, [2]); // une série d'un jour
  await aNotifier(4, [5, 4, 3]); // deux jours manqués
  await aNotifier(5, [6, 5, 3, 2]); // joker déjà pris il y a quatre jours
  const r = await db.query('select user_id, serie_a_sauver, choisie from public.profiles_a_notifier(15) order by user_id');
  assert.deepEqual(r.rows, [1, 2, 3, 4, 5].map((n) => ({
    user_id: uid(n), serie_a_sauver: n === 1 ? 3 : null, choisie: null,
  })));
});

test('notification : l’histoire choisie hier pour aujourd’hui', async () => {
  const u = await aNotifier(1, []);
  const [a, b] = [await anecdote(db, 'a'), await anecdote(db, 'b')];
  await db.query(
    `insert into public.choix_demain (user_id, jour, propositions, choisie)
     values ($1, (now() at time zone 'Europe/Paris')::date, array[$2, $3]::uuid[], $3)`, [u, a, b]);
  const r = await db.query<{ choisie: string }>('select choisie from public.profiles_a_notifier(15)');
  assert.equal(r.rows[0].choisie, b);
});

test('rappel : mêmes destinataires qu’avant, la série en plus', async () => {
  // Heure de rappel « maintenant » quelle que soit l'heure du test.
  await db.exec(`create or replace function public.heure_rappel_soir(p_notif time) returns time language sql
    as $$ select (now() at time zone 'Europe/Paris')::time $$;
    create or replace function public.heure_rappel_matin(p_notif time) returns time language sql as $$ select null::time $$;`);
  const enJeu = await aNotifier(1, [4, 3, 2]);
  const vivante = await aNotifier(2, [2, 1]);
  const lu = await aNotifier(3, [1, 0]);
  for (const u of [enJeu, vivante]) await servie(db, u, await anecdote(db, `jour ${u}`), 0, false);
  const r = await db.query('select user_id, serie_a_sauver from public.rappels_a_envoyer(15) order by user_id');
  assert.deepEqual(r.rows, [
    { user_id: enJeu, serie_a_sauver: 3 },
    { user_id: vivante, serie_a_sauver: null },
  ]);
  assert.ok(lu);
});

test('annonce : une fois par campagne, jamais à qui l’a refusée', async () => {
  const u = await lecteur(db, 1);
  await lecteur(db, 2, { annonces_email: false });
  const cibles = async (campagne: string) =>
    (await db.query<{ user_id: string; ville: string; lues: number }>(
      'select user_id, ville, lues from public.nouveautes_a_envoyer($1, 100)', [campagne])).rows;
  assert.deepEqual(await cibles('noel-2026'), [{ user_id: u, ville: 'Lyon', lues: 0 }]);
  await db.query("insert into public.annonces_nouveautes (campagne, user_id) values ('noel-2026', $1)", [u]);
  assert.deepEqual(await cibles('noel-2026'), []);
  assert.equal((await cibles('printemps-2027')).length, 1);
});

test('droits : le lecteur voit son bilan et le score, rien d’interne', async () => {
  const r = await db.query(`
    select has_function_privilege('authenticated', 'public.mon_bilan(int)', 'execute') as bilan,
           has_function_privilege('authenticated', 'public.score_lecteurs_quiz(uuid)', 'execute') as score,
           has_function_privilege('anon', 'public.mon_bilan(int)', 'execute') as anonyme,
           has_function_privilege('authenticated', 'public.serie_a_sauver(uuid, date)', 'execute') as serie,
           has_function_privilege('authenticated', 'public.profiles_a_notifier(int)', 'execute') as cibles,
           has_function_privilege('service_role', 'public.profiles_a_notifier(int)', 'execute') as service,
           has_function_privilege('authenticated', 'public.nouveautes_a_envoyer(text, int)', 'execute') as annonce`);
  assert.deepEqual(r.rows[0], {
    bilan: true, score: true, anonyme: false, serie: false, cibles: false, service: true, annonce: false,
  });
  await db.exec("insert into public.evenements values ('bilan_ouvert'), ('bilan_partage'), ('quiz_partage')");
  await assert.rejects(db.exec("insert into public.evenements values ('coquille')"));
});
