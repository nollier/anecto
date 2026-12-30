// « Autour de moi » et l'invitation à mettre à jour, contre Postgres (PGlite)
// et les vraies migrations.

import { before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { anecdote, connecter, creerBase, lecteur, migration } from '../mes-statistiques/base.ts';

let db: PGlite;

before(async () => {
  db = await creerBase();
  await db.exec(`
    grant usage on schema public, auth to authenticated, service_role;
    alter table public.anecdotes
      add column source_url text, add column sources jsonb, add column validated_at timestamptz;
    create table public.villes_geo (place_id text primary key, ville text, lat double precision, lng double precision);
    insert into public.villes_geo values ('lyon', 'Lyon', 45.764, 4.836);
    create schema cron;
    create table cron.job (jobname text, schedule text, command text);
    create function cron.schedule(n text, s text, c text) returns bigint language sql
      as $$ insert into cron.job values (n, s, c); select 1::bigint $$;
    create function cron.unschedule(n text) returns boolean language sql
      as $$ delete from cron.job where jobname = n; select true $$;
    create schema vault;
    create table vault.decrypted_secrets (name text, decrypted_secret text);
    create schema net;
    create table net.appels (url text);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint
      language sql as $$ insert into net.appels values (url); select 1::bigint $$;
  `);
  // Rejouables : une seconde application ne doit rien casser.
  for (let i = 0; i < 2; i++) {
    await db.exec(migration('20270102090000_invitation_mise_a_jour.sql'));
    await db.exec(migration('20270102090100_autour_de_moi.sql'));
  }
});

beforeEach(async () => {
  await db.exec('reset role; delete from auth.users; delete from public.anecdotes; truncate net.appels, public.versions_app');
});

async function situee(id: string, nom = 'Halles', lat = 45.763, lng = 4.85) {
  await db.query(
    `insert into public.lieux_anecdotes (anecdote_id, lat, lng, nom, origine) values ($1, $2, $3, $4, 'wikipedia')`,
    [id, lat, lng, nom],
  );
}
type Ligne = { id: string; lieu: string; titre: string; accroche: string; photo: { url: string } | null; lue: boolean };
const lieux = async () => (await db.query<{ l: Ligne[] }>('select public.lieux_autour() as l')).rows[0].l;
const lire = async (id: string) =>
  (await db.query<{ a: { title: string; image: unknown } | null }>('select public.lire_anecdote_autour($1) as a', [id])).rows[0].a;
const duJour = async () =>
  (await db.query<{ a: { title: string } | null }>('select public.get_daily_anecdote() as a')).rows[0].a?.title;
const compte = async (table: string) => (await db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n;

test('la liste ne montre que les anecdotes validées et situées', async () => {
  await lecteur(db, 1);
  const oui = await anecdote(db, 'oui');
  await situee(oui);
  await situee(await anecdote(db, 'retirée', { status: 'rejected' }));
  const sans = await anecdote(db, 'sans point');
  await db.query("insert into public.lieux_anecdotes (anecdote_id, motif) values ($1, 'Article sans position')", [sans]);
  await anecdote(db, 'pas cherchée');
  assert.deepEqual((await lieux()).map((l) => [l.id, l.titre, l.lieu, l.lue]), [[oui, 'oui', 'Halles', false]]);
});

test('la photo accompagne le lieu une fois publiée, jamais avant ni en aperçu d’un autre', async () => {
  await lecteur(db, 1);
  const id = await anecdote(db, 'proche', { hook: 'Une phrase' });
  await situee(id);
  await db.query("insert into public.anecdote_images (anecdote_id, url, statut) values ($1, 'u', 'a_verifier')", [id]);
  assert.deepEqual((await lieux()).map((l) => [l.accroche, l.photo]), [['Une phrase', null]]);
  await db.exec("update public.anecdote_images set statut = 'publiee', apercu_pour = gen_random_uuid()");
  assert.equal((await lieux())[0].photo, null);
  await db.exec('update public.anecdote_images set apercu_pour = null');
  assert.equal((await lieux())[0].photo?.url, 'u');
  await db.exec('truncate public.anecdote_images');
});

test('plus de 1 000 lieux arrivent tous', async () => {
  await lecteur(db, 1);
  await db.exec(`
    with a as (insert into public.anecdotes (city, title) select 'Lyon', 'n' || n from generate_series(1, 1200) n returning id)
    insert into public.lieux_anecdotes (anecdote_id, lat, lng, nom, origine) select id, 45.7, 4.8, 'Lieu', 'wikipedia' from a;
  `);
  assert.equal((await lieux()).length, 1200);
});

test('ouvrir une histoire la marque lue, sans toucher à la série ni à l’historique', async () => {
  await lecteur(db, 1);
  const id = await anecdote(db, 'proche');
  await situee(id);
  assert.equal((await lire(id))?.title, 'proche');
  await lire(id);
  assert.equal((await lieux())[0].lue, true);
  assert.equal(await compte('public.lectures_autour'), 1);
  assert.equal(await compte('public.user_anecdote_history'), 0);
  // Chacun ses lectures.
  await lecteur(db, 2);
  assert.equal((await lieux())[0].lue, false);
});

test('une histoire non située ou retirée ne s’ouvre pas par là', async () => {
  await lecteur(db, 1);
  assert.equal(await lire(await anecdote(db, 'sans lieu')), null);
  const retiree = await anecdote(db, 'retirée', { status: 'rejected' });
  await situee(retiree);
  assert.equal(await lire(retiree), null);
  assert.equal(await compte('public.lectures_autour'), 0);
});

test('l’histoire du jour évite celles lues en se promenant, puis les sert s’il ne reste qu’elles', async () => {
  await lecteur(db, 1);
  const lue = await anecdote(db, 'déjà lue autour');
  await situee(lue);
  await lire(lue);
  await anecdote(db, 'neuve', { reuse_count: 99 });
  assert.equal(await duJour(), 'neuve');
  await db.exec("update public.user_anecdote_history set sent_on = sent_on - 1, sent_at = sent_at - interval '1 day'");
  assert.equal(await duJour(), 'déjà lue autour');
});

test('sans compte, rien ; un compte ne lit ni n’écrit les tables', async () => {
  await connecter(db, null);
  await assert.rejects(db.query('select public.lieux_autour()'), /Non authentifié/);
  await assert.rejects(db.query('select public.lire_anecdote_autour(gen_random_uuid())'), /Non authentifié/);
  await lecteur(db, 1);
  await db.exec('set role anon');
  await assert.rejects(db.query('select public.lieux_autour()'), /permission denied/);
  await db.exec('set role authenticated');
  await db.query('select public.lieux_autour()');
  for (const t of ['lieux_anecdotes', 'lectures_autour']) {
    await assert.rejects(db.query(`select * from public.${t}`), /permission denied/);
  }
  await assert.rejects(db.query('select * from public.anecdotes_a_situer(1)'), /permission denied/);
  await db.exec('reset role');
});

test('supprimer un compte efface ses lectures', async () => {
  const u = await lecteur(db, 1);
  const id = await anecdote(db, 'proche');
  await situee(id);
  await lire(id);
  await db.query('delete from auth.users where id = $1', [u]);
  assert.equal(await compte('public.lectures_autour'), 0);
});

test('le cron n’appelle la fonction que s’il reste une anecdote à situer', async () => {
  await db.exec("delete from vault.decrypted_secrets; insert into vault.decrypted_secrets values ('anecto_functions_url', 'http://f'), ('anecto_admin_secret', 's')");
  await db.query('select public.situer_anecdotes()');
  assert.equal(await compte('net.appels'), 0);
  const id = await anecdote(db, 'neuve');
  await db.query('select public.situer_anecdotes()');
  assert.equal(await compte('net.appels'), 1);
  const r = await db.query<{ ville: string; lat: number }>('select * from public.anecdotes_a_situer(10)');
  assert.deepEqual(r.rows.map((x) => [x.ville, x.lat]), [['Lyon', 45.764]]);
  await situee(id);
  await db.query('select public.situer_anecdotes()');
  assert.equal(await compte('net.appels'), 1);
  assert.equal(await compte("cron.job where jobname = 'anecto-situer-anecdotes'"), 1);
});

test('changer la source fait rechercher le lieu, sauf s’il a été posé à la main', async () => {
  const id = await anecdote(db, 'a', { source_url: 'x' });
  await situee(id);
  await db.query("update public.anecdotes set title = 'b', reuse_count = 3 where id = $1", [id]);
  assert.equal(await compte('public.lieux_anecdotes'), 1);
  await db.query("update public.anecdotes set source_url = 'y' where id = $1", [id]);
  assert.equal(await compte('public.lieux_anecdotes'), 0);
  await situee(id);
  await db.query("update public.lieux_anecdotes set origine = 'main' where anecdote_id = $1", [id]);
  await db.query("update public.anecdotes set source_url = 'z' where id = $1", [id]);
  assert.equal(await compte('public.lieux_anecdotes'), 1);
});

test('un lieu est complet, ou dit pourquoi il manque', async () => {
  const id = await anecdote(db, 'a');
  await assert.rejects(db.query('insert into public.lieux_anecdotes (anecdote_id) values ($1)', [id]), /lieux_anecdotes_complet/);
  await assert.rejects(
    db.query("insert into public.lieux_anecdotes (anecdote_id, lat, nom, origine) values ($1, 45, 'x', 'main')", [id]),
    /lieux_anecdotes_complet/,
  );
});

test('un compte lit la version disponible, mais ne la change pas', async () => {
  await db.exec("insert into public.versions_app (plateforme, version) values ('ios', '1.3.0')");
  await assert.rejects(db.exec("insert into public.versions_app (plateforme, version) values ('android', 'v2')"), /check/);
  await db.exec('set role authenticated');
  const r = await db.query<{ version: string }>("select version from public.versions_app where plateforme = 'ios'");
  assert.equal(r.rows[0].version, '1.3.0');
  await assert.rejects(db.exec("update public.versions_app set version = '9.0.0'"), /permission denied/);
  await db.exec('reset role');
});

test('les nouvelles mesures sont acceptées, avec les anciennes', async () => {
  for (const type of ['bilan_partage', 'maj_ouverte', 'autour_lue', 'autour_balade_finie']) {
    await db.query('insert into public.evenements (type) values ($1)', [type]);
  }
  await assert.rejects(db.query("insert into public.evenements (type) values ('inconnu')"), /check/);
});
