// Les règles de `public.peut_relancer` contre Postgres (PGlite), pas une
// réécriture en TypeScript. Le jour civil est celui de Europe/Paris.

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION = path.resolve(ICI, '../../migrations/20261130210000_journal_relances.sql');

const STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;

  create schema if not exists auth;
  create table auth.users (
    id uuid primary key,
    email text
  );

  create table public.profiles (
    id uuid primary key,
    city text,
    timezone text,
    expo_push_token text,
    relance_retard_at timestamptz
  );

  create table public.user_anecdote_history (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    sent_at timestamptz,
    read_at timestamptz
  );

  create table public.campagnes_vote (
    id uuid primary key,
    numero int not null unique,
    debut timestamptz not null,
    fin timestamptz not null
  );

  create table public.votes (
    user_id uuid not null,
    campagne_id uuid not null,
    primary key (user_id, campagne_id)
  );
`;

let db: PGlite;

before(async () => {
  db = await PGlite.create();
  await db.exec(STUB);
  await db.exec(readFileSync(MIGRATION, 'utf8'));
});

async function lecteur(id: string, tz: string | null = 'Europe/Paris', jeton: string | null = `tok-${id}`) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id.slice(0, 8)}@exemple.fr`]);
  await db.query(
    'insert into public.profiles (id, timezone, city, expo_push_token) values ($1, $2, $3, $4)',
    [id, tz, 'Lyon', jeton],
  );
}

async function lecture(id: string, quand: string) {
  await db.query(
    'insert into public.user_anecdote_history (user_id, sent_at, read_at) values ($1, $2, $2)',
    [id, quand],
  );
}

async function envoi(id: string, quand: string, canal = 'push', type = 'rappel_soir') {
  await db.query(
    'insert into public.journal_relances (user_id, canal, type, envoye_le) values ($1, $2, $3, $4)',
    [id, canal, type, quand],
  );
}

async function peut(id: string | null, quand: string): Promise<boolean> {
  const r = await db.query<{ peut_relancer: boolean }>(
    'select public.peut_relancer($1::uuid, $2::timestamptz)',
    [id, quand],
  );
  return r.rows[0].peut_relancer;
}

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const B = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const C = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
const D = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
const E = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
const F = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6';
const G = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7';
const H = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8';
const I = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9';

test('jour consécutif : un envoi hier bloque aujourd’hui', async () => {
  await lecteur(A);
  await lecture(A, '2026-10-01 10:00:00+01');
  await envoi(A, '2026-12-01 21:00:00+01');
  assert.equal(await peut(A, '2026-12-02 21:00:00+01'), false);
});

test('3e relance de la semaine : deux envois dans les 7 jours bloquent le suivant', async () => {
  await lecteur(B);
  await lecture(B, '2026-10-01 10:00:00+01');
  await envoi(B, '2026-12-02 21:00:00+01', 'push', 'rappel_soir');
  await envoi(B, '2026-12-05 21:00:00+01', 'mail', 'relance_retard');
  // Ni hier, ni le même jour : seule la fenêtre de 7 jours refuse.
  assert.equal(await peut(B, '2026-12-08 21:00:00+01'), false);
});

test('retour dans l’app aujourd’hui : aucune relance, même sans journal', async () => {
  await lecteur(C);
  await lecture(C, '2026-12-02 09:00:00+01');
  assert.equal(await peut(C, '2026-12-02 21:00:00+01'), false);
});

test('une lecture d’hier n’est pas une ouverture récente', async () => {
  await lecteur(H);
  await lecture(H, '2026-12-01 21:00:00+01');
  assert.equal(await peut(H, '2026-12-02 21:00:00+01'), true);
});

test('4e relance de la période : trois envois depuis la dernière lecture, hors fenêtre de 7 jours', async () => {
  await lecteur(D);
  await lecture(D, '2026-10-01 10:00:00+01');
  await envoi(D, '2026-11-20 21:00:00+01');
  await envoi(D, '2026-11-28 21:00:00+01');
  await envoi(D, '2026-12-06 21:00:00+01');
  assert.equal(await peut(D, '2026-12-20 21:00:00+01'), false);
});

test('le retour remet la période à zéro', async () => {
  await lecteur(E);
  await envoi(E, '2026-11-20 21:00:00+01');
  await envoi(E, '2026-11-25 21:00:00+01');
  await envoi(E, '2026-11-29 21:00:00+01');
  await lecture(E, '2026-12-01 09:00:00+01');
  assert.equal(await peut(E, '2026-12-03 21:00:00+01'), true);
});

test('un envoi il y a trois jours laisse passer le suivant', async () => {
  await lecteur(F);
  await lecture(F, '2026-10-01 10:00:00+01');
  await envoi(F, '2026-11-29 21:00:00+01');
  assert.equal(await peut(F, '2026-12-02 21:00:00+01'), true);
});

test('à exactement 7 jours, l’envoi sort de la fenêtre glissante', async () => {
  await lecteur(G);
  await lecture(G, '2026-10-01 10:00:00+01');
  await envoi(G, '2026-12-01 21:00:00+01');
  await envoi(G, '2026-12-04 21:00:00+01');
  assert.equal(await peut(G, '2026-12-08 21:00:00+01'), true);
});

test('minuit à Paris compte comme le jour suivant, pas comme UTC', async () => {
  await lecteur(I);
  await lecture(I, '2026-10-01 10:00:00+01');
  // 23:30 UTC le 1er = 00:30 le 2 à Paris. Le 2 au soir est le jour d’après.
  await envoi(I, '2026-12-01 23:30:00+00');
  assert.equal(await peut(I, '2026-12-02 21:00:00+01'), false);
});

test('fuseau illisible : on retombe sur Paris et on n’échoue pas', async () => {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10';
  await lecteur(id, 'PasUnFuseau');
  assert.equal(await peut(id, '2026-12-02 21:00:00+01'), true);
});

test('argument nul : refus', async () => {
  assert.equal(await peut(null, '2026-12-02 21:00:00+01'), false);
});

test('le journal est fermé au client : RLS sans policy, canal mail', async () => {
  const rls = await db.query<{ relrowsecurity: boolean }>(
    "select relrowsecurity from pg_class where relname = 'journal_relances'",
  );
  assert.equal(rls.rows[0].relrowsecurity, true);
  const policies = await db.query<{ n: number }>(
    "select count(*)::int as n from pg_policy where polrelid = 'public.journal_relances'::regclass",
  );
  assert.equal(policies.rows[0].n, 0);
  await assert.rejects(() =>
    db.query(
      "insert into public.journal_relances (user_id, canal, type, envoye_le) values ($1, 'email', 'relance_retard', now())",
      [A],
    ),
  );
});

test('relances_a_envoyer exige l’opt-in mail', async () => {
  const id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  await lecteur(id);
  await db.query('update auth.users set email = $2 where id = $1', [id, 'lecteur@exemple.fr']);
  await db.query(
    'insert into public.user_anecdote_history (user_id, sent_at, read_at) values ($1, $2, $2)',
    [id, '2026-10-01 10:00:00+01'],
  );
  for (let i = 0; i < 6; i++) {
    await db.query(
      'insert into public.user_anecdote_history (user_id, sent_at, read_at) values ($1, $2, null)',
      [id, `2026-11-0${i + 1} 12:00:00+01`],
    );
  }
  const oui = await db.query('select user_id from public.relances_a_envoyer(10) where user_id = $1', [id]);
  assert.equal(oui.rows.length, 1);
  await db.query('update public.profiles set relances_email = false where id = $1', [id]);
  const non = await db.query('select user_id from public.relances_a_envoyer(10) where user_id = $1', [id]);
  assert.equal(non.rows.length, 0);
});

test('rappel de vote : une personne, pas celles qui ont voté, lu aujourd’hui, ou après la clôture', async () => {
  const campagne = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  await db.query(
    `insert into public.campagnes_vote (id, numero, debut, fin)
     values ($1, 1, '2026-12-01 09:00:00+01', '2026-12-15 00:00:00+01')`,
    [campagne],
  );

  const eligible = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  const aVote = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
  const deja = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3';
  const revenu = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4';
  await lecteur(eligible);
  await lecteur(aVote);
  await lecteur(deja);
  await lecteur(revenu);
  await lecture(eligible, '2026-10-01 10:00:00+01');
  await lecture(aVote, '2026-10-01 10:00:00+01');
  await lecture(deja, '2026-10-01 10:00:00+01');
  await lecture(revenu, '2026-12-02 08:00:00+01');
  await db.query('insert into public.votes (user_id, campagne_id) values ($1, $2)', [aVote, campagne]);
  await envoi(deja, '2026-11-20 21:00:00+01', 'push', 'rappel_vote');

  const le2 = await db.query<{ user_id: string }>(
    'select user_id from public.destinataires_rappel_vote($1::timestamptz)',
    ['2026-12-02 09:00:00+01'],
  );
  const ids = le2.rows.map((r) => r.user_id);
  assert.equal(ids.includes(eligible), true);
  assert.equal(ids.includes(aVote), false);
  assert.equal(ids.includes(deja), false);
  assert.equal(ids.includes(revenu), false);
  // Relancé la veille : le vote du lendemain est aussi bloqué.
  assert.equal(ids.includes(A), false);

  const clos = await db.query(
    'select user_id from public.destinataires_rappel_vote($1::timestamptz)',
    ['2026-12-05 00:00:00+01'],
  );
  assert.equal(clos.rows.length, 0);
});
