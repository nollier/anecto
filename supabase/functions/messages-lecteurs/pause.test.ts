// Quand un refus met un lecteur en pause, et les sept envois qui la respectent,
// contre Postgres (PGlite) et la vraie migration.

import { before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const MIGRATION = readFileSync(
  new URL('../../migrations/20261229165614_emails_refuses.sql', import.meta.url), 'utf8',
);
const ID = '123e4567-e89b-12d3-a456-426614174000';
const CAMPAGNE = '323e4567-e89b-12d3-a456-426614174000';
const ADRESSE = 'Lecteur@exemple.fr';

const STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create table public.profiles (
    id uuid primary key, city text, city_place_id text, timezone text, villes_voisines boolean,
    notification_hour time not null default '21:00', expo_push_token text,
    created_at timestamptz not null default now(), relance_retard_at timestamptz,
    email_quotidien boolean not null default true,
    annonces_email boolean not null default true, relances_email boolean not null default true
  );
  create table public.anecdotes (id uuid primary key, city text, city_place_id text, status text);
  create table public.user_anecdote_history (
    user_id uuid not null, anecdote_id uuid, sent_at timestamptz not null, sent_on date,
    read_at timestamptz, ville2 boolean not null default false
  );
  create table public.editions_email (user_id uuid, jour date, anecdote_id uuid, envoye_at timestamptz default now());
  create table public.journal_relances (user_id uuid, type text, envoye_le timestamptz, meta jsonb);
  create table public.villes_voisines (place_id text, voisin_place_id text);
  create table public.campagnes_vote (id uuid primary key, annonce_at timestamptz, debut timestamptz, fin timestamptz);
  create table public.votes (campagne_id uuid, user_id uuid);
  create table public.annonces_vote (campagne_id uuid, user_id uuid, canal text);
  create table public.annonces_resultat (campagne_id uuid, user_id uuid);
  create table public.annonces_nouveautes (campagne text, user_id uuid);
  create function public.peut_relancer(user_id uuid, maintenant timestamptz) returns boolean
    language sql as 'select true';
`;

let db: PGlite;

before(async () => {
  db = await PGlite.create();
  await db.exec(STUB);
  await db.exec(MIGRATION);
});

// Un lecteur à qui les sept emails sont dus : six anecdotes non lues, inscrit
// il y a dix jours, un vote ouvert et un vote fini.
beforeEach(async () => {
  await db.exec(`
    truncate auth.users, public.profiles, public.user_anecdote_history, public.campagnes_vote cascade;
    insert into auth.users values ('${ID}', '${ADRESSE}');
    insert into public.profiles (id, city, timezone, notification_hour, expo_push_token, created_at)
      values ('${ID}', 'Lyon', 'Europe/Paris', (now() at time zone 'Europe/Paris')::time, 'jeton',
              now() - interval '10 days');
    insert into public.user_anecdote_history (user_id, sent_at, sent_on)
      select '${ID}', now() - make_interval(days => n), (now() at time zone 'Europe/Paris')::date - n
        from generate_series(1, 6) n;
    insert into public.campagnes_vote values
      ('${CAMPAGNE}', null, now() - interval '1 day', now() + interval '1 day'),
      (gen_random_uuid(), null, now() - interval '9 days', now() - interval '2 days');
  `);
});

let numero = 0;
async function refuse(motif: string, recul = 0, adresse = ADRESSE, cle = `1-${++numero}`): Promise<boolean> {
  const r = await db.query<{ ok: boolean }>(
    `select public.noter_email_refuse($1, $2, $3, '5.0.0', 'diagnostic',
       date_trunc('day', now()) + interval '11 hours' - make_interval(days => $4::int)) as ok`,
    [cle, adresse, motif, recul],
  );
  return r.rows[0].ok;
}

async function enPause(adresse = ADRESSE): Promise<boolean> {
  return (await db.query<{ p: boolean }>('select public.email_en_pause($1, $2) as p', [ID, adresse])).rows[0].p;
}

const ENVOIS = {
  quotidien: 'select 1 from public.editions_a_envoyer(15)',
  relance: 'select 1 from public.relances_a_envoyer(10)',
  inactif: 'select 1 from public.inactifs_a_relancer(10) where email is not null',
  annonce: "select 1 from public.annonces_vote_a_envoyer('email', 10)",
  rappel: 'select 1 from public.rappels_vote_email_a_envoyer(10)',
  resultat: 'select 1 from public.resultats_vote_a_envoyer(10)',
  nouveautes: "select 1 from public.nouveautes_a_envoyer('test', 10)",
};

async function dus(): Promise<string[]> {
  const noms: string[] = [];
  for (const [nom, sql] of Object.entries(ENVOIS)) {
    if ((await db.query(sql)).rows.length) noms.push(nom);
  }
  return noms;
}

test('adresse inexistante : les sept emails s’arrêtent, les notifications continuent', async () => {
  assert.deepEqual(await dus(), Object.keys(ENVOIS));
  assert.equal(await refuse('inexistante'), true);
  assert.deepEqual(await dus(), []);
  assert.equal((await db.query('select 1 from public.inactifs_a_relancer(10) where expo_push_token is not null')).rows.length, 1);
  assert.equal((await db.query("select 1 from public.annonces_vote_a_envoyer('push', 10)")).rows.length, 1);
  await db.exec('delete from public.emails_refuses');
  assert.deepEqual(await dus(), Object.keys(ENVOIS), 'lever la pause rend tout');
});

test('refus pour spam : pause au troisième jour, pas au troisième email', async () => {
  await refuse('reputation', 1);
  await refuse('reputation', 1);
  await refuse('reputation', 1);
  assert.equal(await enPause(), false);
  await refuse('reputation', 2);
  assert.equal(await enPause(), false);
  await refuse('autre', 0);
  assert.equal(await enPause(), true);
});

test('des refus espacés ne s’additionnent pas ; une pause ancienne tient', async () => {
  await refuse('reputation', 40);
  await refuse('reputation', 20);
  await refuse('reputation', 0);
  assert.equal(await enPause(), false);
  await db.exec('delete from public.emails_refuses');
  for (const recul of [100, 101, 102]) await refuse('reputation', recul);
  assert.equal(await enPause(), true);
});

test('le même retour relevé deux fois compte une fois', async () => {
  for (const recul of [0, 1, 2]) await refuse('reputation', recul, ADRESSE, 'meme');
  assert.equal((await db.query('select 1 from public.emails_refuses')).rows.length, 1);
  assert.equal(await enPause(), false);
});

test('nouvelle adresse : plus de pause', async () => {
  await refuse('inexistante');
  assert.equal(await enPause('nouvelle@exemple.fr'), false);
});

test('adresse qui n’est pas celle d’un lecteur : rien n’est gardé', async () => {
  assert.equal(await refuse('inexistante', 0, 'inconnu@exemple.fr'), false);
  assert.equal((await db.query('select 1 from public.emails_refuses')).rows.length, 0);
});

test('compte supprimé : ses refus aussi ; rien n’est ouvert à l’app', async () => {
  await refuse('inexistante');
  await db.exec('delete from auth.users');
  assert.equal((await db.query('select 1 from public.emails_refuses')).rows.length, 0);
  const r = await db.query(`
    select has_table_privilege('authenticated', 'public.emails_refuses', 'select') as t,
           has_function_privilege('authenticated', 'public.email_en_pause(uuid, text)', 'execute') as p,
           has_function_privilege('anon', 'public.noter_email_refuse(text, text, text, text, text, timestamptz)', 'execute') as n`);
  assert.deepEqual(r.rows[0], { t: false, p: false, n: false });
});
