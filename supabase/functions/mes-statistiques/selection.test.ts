// Quelle histoire est servie : choix de la veille, anniversaire, hasard.

import { before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { anecdote, connecter, creerBase, dateIlYA, lecteur, migration, NOUVELLES, servie, uid } from './base.ts';

const VITAL = 'dc4ed862-a990-4cf6-ac97-26172e0454cb';
const JULLIAN = '12d3537e-f75f-4121-ab3a-846e9b82404f';
let db: PGlite;

before(async () => {
  db = await creerBase(`
    insert into public.anecdotes (id, city, title, hook, body) values
      ('${VITAL}', 'Bordeaux', 'L''hôpital', 'Au cœur de Bordeaux', 'Fondé le 24 décembre 1390.'),
      ('${JULLIAN}', 'Bordeaux', 'Le tombeau', 'Rue Judaïque', 'La date a disparu du texte.'),
      (gen_random_uuid(), 'Amiens', 'Le train', 'Le jeudi 13 août 1925, un express déraille', '');
  `);
});

beforeEach(async () => {
  await db.exec("delete from auth.users; delete from public.anecdotes where city = 'Lyon'");
});

type Servie = { title: string; anniversaire: number | null } | null;
async function duJour(): Promise<Servie> {
  return (await db.query<{ a: Servie }>('select public.get_daily_anecdote() as a')).rows[0].a;
}
interface Choix {
  jour: string;
  choisie: string | null;
  propositions: { id: string; texte: string; quiz: boolean; anniversaire: number | null }[];
}
async function demain(): Promise<Choix | null> {
  return (await db.query<{ c: Choix | null }>('select public.proposer_demain() as c')).rows[0].c;
}
async function choisir(jour: string, id: string): Promise<boolean> {
  return (await db.query<{ ok: boolean }>('select public.choisir_demain($1, $2) as ok', [jour, id])).rows[0].ok;
}
/** Le lendemain arrive : tout ce qui est daté recule d'un jour. */
async function passerUnJour() {
  await db.exec(`
    update public.user_anecdote_history set sent_on = sent_on - 1, sent_at = sent_at - interval '1 day';
    update public.choix_demain set jour = jour - 1;
  `);
}

test('la date vient de l’accroche, sinon de la relecture, et seulement si le texte la porte', async () => {
  const r = await db.query<{ title: string; date_evenement: string | null }>(
    "select title, date_evenement from public.anecdotes where city <> 'Lyon' order by title",
  );
  assert.deepEqual(r.rows, [
    { title: "L'hôpital", date_evenement: '1390-12-24' },
    { title: 'Le tombeau', date_evenement: null },
    { title: 'Le train', date_evenement: '1925-08-13' },
  ]);
});

test('accroches : un jour précis, jamais une borne ni une période', async () => {
  const cas: [string | null, string | null][] = [
    ['Le 1er janvier 1801, la maison ouvre', '1801-01-01'],
    ['Dans la nuit du 5 février 1943, une dénonciation', '1943-02-05'],
    ['Au soir, le 8 novembre 397, le corps fait halte', '0397-11-08'],
    ['Depuis le 3 mai 1920, la statue veille', null],
    ['Du 3 au 5 mars 1900, la foire bat son plein', null],
    ['Avant le 3 mai 1920, rien', null],
    ['Le 24 mai, la foule attend', null],
    ['En 1864, la gare livre un buffet', null],
    ['Le 12 mars 19000, coquille', null],
    [null, null],
  ];
  for (const [accroche, attendu] of cas) {
    const r = await db.query<{ d: string | null }>('select public.date_dans_accroche($1) as d', [accroche]);
    assert.equal(r.rows[0].d, attendu, String(accroche));
  }
});

test('changer l’accroche change la date tirée, pas la date relue', async () => {
  const lire = async (id: string) =>
    (await db.query<{ d: string | null }>('select date_evenement as d from public.anecdotes where id = $1', [id])).rows[0].d;
  const auto = await anecdote(db, 'A', { hook: 'Le 3 mai 1850, un pont' });
  assert.equal(await lire(auto), '1850-05-03');
  await db.query("update public.anecdotes set hook = 'Le 4 mai 1850, un pont' where id = $1", [auto]);
  assert.equal(await lire(auto), '1850-05-04');

  const relue = await anecdote(db, 'B', { hook: 'Un pont', date_evenement: '1850-06-07' });
  await db.query("update public.anecdotes set hook = 'Le 4 mai 1850, un pont' where id = $1", [relue]);
  assert.equal(await lire(relue), '1850-06-07');
});

test('l’anniversaire du jour passe devant des histoires moins servies', async () => {
  await lecteur(db, 1);
  for (let i = 0; i < 6; i++) await anecdote(db, `autre ${i}`);
  await anecdote(db, 'anniversaire', { reuse_count: 99, date_evenement: await dateIlYA(db, 120) });
  const a = await duJour();
  assert.equal(a?.title, 'anniversaire');
  assert.equal(a?.anniversaire, 120);
});

test('moins de 50 ans : ni priorité, ni mention', async () => {
  await lecteur(db, 1);
  await anecdote(db, 'récente', { reuse_count: 5, date_evenement: await dateIlYA(db, 49) });
  await anecdote(db, 'autre');
  assert.equal((await duJour())?.title, 'autre');
});

test('un anniversaire proche est gardé pour son jour, mais servi s’il ne reste que lui', async () => {
  await lecteur(db, 1);
  await anecdote(db, 'dans dix jours', { date_evenement: await dateIlYA(db, 100, 10) });
  await anecdote(db, 'autre', { reuse_count: 50 });
  assert.equal((await duJour())?.title, 'autre');
  await passerUnJour();
  const a = await duJour();
  assert.equal(a?.title, 'dans dix jours');
  assert.equal(a?.anniversaire, null);
});

test('un monument vu récemment passe toujours après, même un jour d’anniversaire', async () => {
  const u = await lecteur(db, 1);
  await servie(db, u, await anecdote(db, 'déjà', { monument: 'pont' }), 3);
  await anecdote(db, 'même pont', { monument: 'pont', date_evenement: await dateIlYA(db, 100) });
  await anecdote(db, 'autre');
  assert.equal((await duJour())?.title, 'autre');
});

test('le choix de la veille est servi le lendemain, devant un anniversaire', async () => {
  await lecteur(db, 1);
  await anecdote(db, 'première');
  await duJour();
  for (let i = 0; i < 5; i++) await anecdote(db, `autre ${i}`);
  const c = await demain();
  assert.equal(c?.propositions.length, 2);
  assert.equal(c?.choisie, null);
  assert.deepEqual(await demain(), c, 'rouvrir montre la même paire');

  const [un, deux] = c!.propositions;
  assert.equal(await choisir(c!.jour, un.id), true);
  assert.equal(await choisir(c!.jour, deux.id), true, 'on peut changer d’avis');
  assert.equal((await demain())?.choisie, deux.id);

  await anecdote(db, 'anniversaire', { date_evenement: await dateIlYA(db, 100) });
  await passerUnJour();
  assert.equal((await duJour())?.title, deux.texte);
});

test('sans choix, le lendemain suit la règle habituelle', async () => {
  await lecteur(db, 1);
  await anecdote(db, 'a', { reuse_count: 9 });
  await anecdote(db, 'b', { reuse_count: 9 });
  await demain();
  await anecdote(db, 'moins servie');
  await passerUnJour();
  assert.equal((await duJour())?.title, 'moins servie');
});

test('l’anniversaire de demain fait partie des propositions, daté pour demain', async () => {
  await lecteur(db, 1);
  for (let i = 0; i < 6; i++) await anecdote(db, `autre ${i}`);
  await anecdote(db, 'demain', { reuse_count: 9, date_evenement: await dateIlYA(db, 80, 1) });
  const premiere = (await demain())!.propositions[0];
  assert.equal(premiere.texte, 'demain');
  assert.ok(premiere.anniversaire === 80);
});

test('une histoire à question montre sa question, jamais son titre', async () => {
  await lecteur(db, 1);
  await anecdote(db, 'La réponse est dans ce titre', { quiz_affirmation: 'Le pont a brûlé.', quiz_reponse: true });
  await anecdote(db, 'autre');
  const textes = (await demain())!.propositions.map((p) => [p.texte, p.quiz]).sort();
  assert.deepEqual(textes, [['Le pont a brûlé.', true], ['autre', false]]);
});

test('deux lieux différents, et rien à proposer s’il n’en reste qu’un', async () => {
  await lecteur(db, 1);
  await anecdote(db, 'pont 1', { monument: 'pont' });
  await anecdote(db, 'pont 2', { monument: 'pont' });
  assert.equal(await demain(), null);
  await anecdote(db, 'place');
  assert.ok((await demain())!.propositions.some((p) => p.texte === 'place'));
});

test('changer de ville annule la paire et le choix', async () => {
  const u = await lecteur(db, 1);
  await anecdote(db, 'a');
  await anecdote(db, 'b');
  const c = (await demain())!;
  await choisir(c.jour, c.propositions[0].id);
  await db.query("update public.profiles set city = 'Amiens', city_place_id = null where id = $1", [u]);
  assert.equal(await demain(), null);
  await passerUnJour();
  assert.equal((await duJour())?.title, 'Le train');
});

test('on ne choisit ni hors des propositions, ni pour un jour passé, ni pour un autre', async () => {
  await lecteur(db, 1);
  await anecdote(db, 'a');
  await anecdote(db, 'b');
  const c = (await demain())!;
  const hors = await anecdote(db, 'hors');
  assert.equal(await choisir(c.jour, hors), false);

  await lecteur(db, 2);
  assert.equal(await choisir(c.jour, c.propositions[0].id), false);

  await connecter(db, uid(1));
  await passerUnJour();
  await passerUnJour();
  const r = await db.query<{ jour: string }>('select jour::text from public.choix_demain where user_id = $1', [uid(1)]);
  assert.equal(await choisir(r.rows[0].jour, c.propositions[0].id), false);
});

test('la deuxième ville profite aussi des anniversaires', async () => {
  const u = await lecteur(db, 1, { ville2: 'Nice', ville2_place_id: 'nice' });
  await anecdote(db, 'ordinaire', { city: 'Nice', city_place_id: 'nice' });
  await anecdote(db, 'fête', { city: 'Nice', city_place_id: 'nice', reuse_count: 9, date_evenement: await dateIlYA(db, 60) });
  const r = await db.query<{ title: string }>('select title from public.get_anecdote_ville2_for($1)', [u]);
  assert.equal(r.rows[0].title, 'fête');
  await db.exec("delete from public.user_anecdote_history; delete from public.anecdotes where city = 'Nice'");
});

/** Le choix de demain dans la deuxième ville, Nice. */
async function demainVille2(): Promise<Choix | null> {
  return (await db.query<{ c: Choix | null }>('select public.proposer_demain_ville2() as c')).rows[0].c;
}
async function choisirVille2(jour: string, id: string): Promise<boolean> {
  return (await db.query<{ ok: boolean }>('select public.choisir_demain_ville2($1, $2) as ok', [jour, id])).rows[0].ok;
}
async function duJourVille2(): Promise<string | null> {
  const r = await db.query<{ a: Servie }>('select public.get_anecdote_ville2() as a');
  return r.rows[0].a?.title ?? null;
}
const NICE = { city: 'Nice', city_place_id: 'nice' };
async function deuxVilles(): Promise<string> {
  await db.exec("delete from public.anecdotes where city = 'Nice'");
  const u = await lecteur(db, 1, { ville2: 'Nice', ville2_place_id: 'nice' });
  for (let i = 0; i < 5; i++) await anecdote(db, `Lyon ${i}`);
  for (let i = 0; i < 5; i++) await anecdote(db, `Nice ${i}`, NICE);
  return u;
}

test('deuxième ville : le choix est servi le lendemain, sans toucher à celui de la ville principale', async () => {
  const u = await deuxVilles();
  await duJour();
  await duJourVille2();
  const principale = (await demain())!;
  const seconde = (await demainVille2())!;
  assert.ok(principale.propositions.every((p) => p.texte.startsWith('Lyon')));
  assert.ok(seconde.propositions.every((p) => p.texte.startsWith('Nice')));
  assert.deepEqual(await demainVille2(), seconde, 'rouvrir montre la même paire');

  assert.equal(await choisir(principale.jour, principale.propositions[1].id), true);
  assert.equal(await choisirVille2(seconde.jour, seconde.propositions[0].id), true);
  assert.equal(await choisirVille2(seconde.jour, seconde.propositions[1].id), true, 'on peut changer d’avis');
  assert.equal((await demainVille2())?.choisie, seconde.propositions[1].id);
  assert.equal(await choisir(seconde.jour, seconde.propositions[1].id), false, 'chaque ville a son choix');
  assert.equal(await choisirVille2(principale.jour, principale.propositions[1].id), false);

  await anecdote(db, 'fête', { ...NICE, date_evenement: await dateIlYA(db, 100, 1) });
  await passerUnJour();
  await db.exec('update public.choix_demain_ville2 set jour = jour - 1');
  // L'envoi du soir lit le choix de la ville principale : toujours une ligne.
  await db.query("update public.profiles set expo_push_token = 'x', notification_hour = (now() at time zone 'Europe/Paris')::time where id = $1", [u]);
  const envoi = await db.query('select * from public.profiles_a_notifier(15)');
  assert.equal(envoi.rows.length, 1);
  assert.ok(JSON.stringify(envoi.rows[0]).includes(principale.propositions[1].id));

  assert.equal(await duJourVille2(), seconde.propositions[1].texte);
  assert.equal((await duJour())?.title, principale.propositions[1].texte);
});

test('deuxième ville : sans choix, retirée, changée ou épuisée, rien ne bloque', async () => {
  const u = await deuxVilles();
  const c = (await demainVille2())!;
  await choisirVille2(c.jour, c.propositions[0].id);

  await db.query("update public.anecdotes set status = 'rejected' where id = $1", [c.propositions[0].id]);
  const autre = (await demainVille2())!;
  assert.equal(autre.choisie, null, 'une histoire retirée annule la paire');
  assert.ok(!autre.propositions.some((p) => p.id === c.propositions[0].id));

  await db.query("update public.profiles set ville2 = 'Menton', ville2_place_id = 'menton' where id = $1", [u]);
  assert.equal(await demainVille2(), null, 'plus de paire de l’ancienne ville');
  await db.query('update public.profiles set ville2 = null, ville2_place_id = null where id = $1', [u]);
  assert.equal(await demainVille2(), null);
  assert.equal(await duJourVille2(), null);

  await db.query("update public.profiles set ville2 = 'Nice', ville2_place_id = 'nice' where id = $1", [u]);
  assert.ok(await duJourVille2(), 'sans choix, la règle habituelle');

  await lecteur(db, 2);
  assert.equal(await demainVille2(), null, 'pas de deuxième ville, pas de choix');
  assert.equal(await choisirVille2(autre.jour, autre.propositions[0].id), false);
  await connecter(db, null);
  await assert.rejects(demainVille2(), /Non authentifié/);
  await assert.rejects(choisirVille2(autre.jour, autre.propositions[0].id), /Non authentifié/);
});

test('rien n’est ouvert au-delà des fonctions prévues, et tout se rejoue', async () => {
  const r = await db.query<Record<string, boolean>>(`
    select has_function_privilege('authenticated', 'public.proposer_demain()', 'execute') as proposer,
           has_function_privilege('anon', 'public.proposer_demain()', 'execute') as anonyme,
           has_function_privilege('authenticated', 'public.get_daily_anecdote_for(uuid)', 'execute') as interne_existante,
           has_function_privilege('authenticated', 'public.rang_anniversaire(text, date)', 'execute') as interne,
           has_table_privilege('authenticated', 'public.choix_demain', 'select') as table_ouverte,
           has_function_privilege('authenticated', 'public.proposer_demain_ville2()', 'execute') as proposer_ville2,
           has_function_privilege('authenticated', 'public.choisir_demain_ville2(date, uuid)', 'execute') as choisir_ville2,
           has_function_privilege('anon', 'public.proposer_demain_ville2()', 'execute')
             or has_function_privilege('anon', 'public.choisir_demain_ville2(date, uuid)', 'execute') as anonyme_ville2,
           has_table_privilege('authenticated', 'public.choix_demain_ville2', 'select')
             or has_table_privilege('anon', 'public.choix_demain_ville2', 'select') as table_ville2_ouverte`);
  const { interne_existante: _, ...droits } = r.rows[0];
  assert.deepEqual(droits, {
    proposer: true, anonyme: false, interne: false, table_ouverte: false,
    proposer_ville2: true, choisir_ville2: true, anonyme_ville2: false, table_ville2_ouverte: false,
  });
  for (const nom of NOUVELLES) await db.exec(migration(nom));
});
