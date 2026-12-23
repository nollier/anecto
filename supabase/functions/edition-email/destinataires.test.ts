// À qui part l'email du jour, contre Postgres (PGlite) et la vraie migration.

import { before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION = readFileSync(
  path.resolve(ICI, '../../migrations/20261223110000_edition_email.sql'), 'utf8',
);
const ID = '123e4567-e89b-12d3-a456-426614174000';
const ANECDOTE = '223e4567-e89b-12d3-a456-426614174000';

const STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create table public.profiles (
    id uuid primary key, city text, city_place_id text, timezone text,
    notification_hour time not null default '21:00', expo_push_token text
  );
  create table public.anecdotes (id uuid primary key);
  create table public.user_anecdote_history (
    user_id uuid not null, sent_at timestamptz not null, sent_on date, read_at timestamptz,
    ville2 boolean not null default false
  );
  create table public.evenements (
    type text not null check (type in ('demande_notif_affichee', 'quiz_partage'))
  );
  insert into public.evenements values ('quiz_partage');
  create schema cron;
  create table cron.job (jobname text primary key, schedule text, command text);
  create function cron.schedule(n text, s text, c text) returns bigint language sql
    as $$ insert into cron.job values (n, s, c); select 1::bigint $$;
  create function cron.unschedule(n text) returns boolean language sql
    as $$ delete from cron.job where jobname = n; select true $$;
`;

let db: PGlite;

before(async () => {
  db = await PGlite.create();
  await db.exec(STUB);
  await db.exec(MIGRATION);
});

// Un lecteur à qui l'email est dû maintenant. Chaque test retire une condition.
beforeEach(async () => {
  await db.exec(`
    truncate auth.users, public.profiles, public.anecdotes, public.user_anecdote_history cascade;
    insert into auth.users values ('${ID}', 'lecteur@exemple.fr');
    insert into public.anecdotes values ('${ANECDOTE}');
    insert into public.profiles (id, city, timezone, notification_hour, email_quotidien)
      values ('${ID}', 'Lyon', 'Europe/Paris', (now() at time zone 'Europe/Paris')::time, true);
  `);
});

async function dus(): Promise<number> {
  return (await db.query('select * from public.editions_a_envoyer(15)')).rows.length;
}

/** Une anecdote servie il y a `recul` jours, lue ou non. */
async function servie(recul: number, lue: boolean, ville2 = false) {
  await db.query(
    `insert into public.user_anecdote_history
     select $1, now() - make_interval(days => $2::int),
            (now() at time zone 'Europe/Paris')::date - $2::int,
            case when $3::boolean then now() - make_interval(days => $2::int) end, $4`,
    [ID, recul, lue, ville2],
  );
}

test('part à l’heure choisie, avec l’adresse et le jour local', async () => {
  const r = await db.query<{ user_id: string; email: string; ok: boolean }>(
    `select user_id, email, jour = (now() at time zone 'Europe/Paris')::date as ok
       from public.editions_a_envoyer(15)`,
  );
  assert.deepEqual(r.rows, [{ user_id: ID, email: 'lecteur@exemple.fr', ok: true }]);
});

test('jamais sans accord, et personne n’est inscrit d’office', async () => {
  await db.exec('update public.profiles set email_quotidien = default');
  assert.equal(await dus(), 0);
});

test('jamais en plus d’une notification', async () => {
  await db.exec("update public.profiles set expo_push_token = 'ExponentPushToken[x]'");
  assert.equal(await dus(), 0);
});

test('pas à une autre heure', async () => {
  await db.exec("update public.profiles set notification_hour = notification_hour + interval '3 hours'");
  assert.equal(await dus(), 0);
});

test('pas deux fois le même jour', async () => {
  await db.query(
    `insert into public.editions_email (user_id, jour, anecdote_id)
     values ($1, (now() at time zone 'Europe/Paris')::date, $2)`,
    [ID, ANECDOTE],
  );
  assert.equal(await dus(), 0);
});

test('pas si l’anecdote du jour est déjà lue ; celle de la deuxième ville ne compte pas', async () => {
  await servie(0, true, true);
  assert.equal(await dus(), 1);
  await servie(0, true);
  assert.equal(await dus(), 0);
});

test('s’arrête après sept anecdotes jamais ouvertes, reprend dès une lecture', async () => {
  await servie(8, true);
  for (let recul = 7; recul >= 2; recul--) await servie(recul, false);
  assert.equal(await dus(), 1);
  await servie(1, false);
  assert.equal(await dus(), 0);
  await db.exec("update public.user_anecdote_history set read_at = now() where sent_on = (now() at time zone 'Europe/Paris')::date - 1");
  assert.equal(await dus(), 1);
});

test('la liste des mesures accepte les nouveaux types et refuse les inconnus', async () => {
  await db.exec("insert into public.evenements values ('demande_notif_email'), ('permission_notif_retiree')");
  await assert.rejects(db.exec("insert into public.evenements values ('coquille')"));
});

test('rien n’est ouvert à l’app, et la migration se rejoue sans doubler le cron', async () => {
  const r = await db.query<{ f: boolean; t: boolean }>(`
    select has_function_privilege('authenticated', 'public.editions_a_envoyer(int)', 'execute') as f,
           has_table_privilege('authenticated', 'public.editions_email', 'select') as t`);
  assert.deepEqual(r.rows[0], { f: false, t: false });
  await db.exec(MIGRATION);
  assert.equal((await db.query("select 1 from cron.job where jobname = 'anecto-editions-email'")).rows.length, 1);
});
