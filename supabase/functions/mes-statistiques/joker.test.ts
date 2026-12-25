// Le joker de série contre Postgres (PGlite), avec la vraie migration.

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const migration = (nom: string) =>
  readFileSync(path.resolve(ICI, '../../migrations', nom), 'utf8');

const STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.profiles (
    id uuid primary key, city text, city_place_id text, timezone text
  );
  create table public.anecdotes (
    id uuid primary key default gen_random_uuid(),
    city text, city_place_id text, status text default 'validated'
  );
  create table public.user_anecdote_history (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null, anecdote_id uuid not null,
    sent_at timestamptz default now(), sent_on date
  );
`;

let db: PGlite;

before(async () => {
  db = await PGlite.create();
  await db.exec(STUB);
  await db.exec(migration('20260904090000_serie_sur_lecture_reelle.sql'));
  // L'ancien calcul, gardé sous un autre nom pour la comparaison.
  await db.exec('alter function public.mes_statistiques() rename to anciennes_statistiques');
  await db.exec(migration('20261223093120_joker_de_serie.sql'));
});

interface Serie {
  serie: number;
  record: number;
  joker_disponible: boolean;
  joker_jour: string | null;
  joker_retour: string | null;
  joker_en_jeu: boolean;
}

/** Jours lus donnés par leur quantième de mars 2026. */
async function calculer(jours: number[], aujourdhui: number): Promise<Serie> {
  const date = (j: number) => `2026-03-${String(j).padStart(2, '0')}`;
  const r = await db.query<Serie>(
    `select serie, record, joker_disponible, joker_jour::text, joker_retour::text, joker_en_jeu
       from public.calculer_serie($1::date[], $2::date)`,
    [jours.map(date), date(aujourdhui)],
  );
  assert.equal(r.rows.length, 1);
  return r.rows[0];
}

test('sans trou, rien ne change', async () => {
  assert.deepEqual(await calculer([1, 2, 3], 3), {
    serie: 3, record: 3, joker_disponible: true, joker_jour: null, joker_retour: null, joker_en_jeu: false,
  });
});

test('aucune lecture : série à zéro, une seule ligne', async () => {
  const s = await calculer([], 10);
  assert.equal(s.serie, 0);
  assert.equal(s.record, 0);
  assert.equal(s.joker_en_jeu, false);
});

test('un jour manqué est pardonné, sans allonger la série', async () => {
  const s = await calculer([1, 2, 4, 5], 5);
  assert.equal(s.serie, 4);
  assert.equal(s.joker_jour, '2026-03-03');
  assert.equal(s.joker_disponible, false);
  assert.equal(s.joker_retour, '2026-03-10');
});

test('deux jours manqués de suite cassent la série', async () => {
  const s = await calculer([1, 2, 5], 5);
  assert.equal(s.serie, 1);
  assert.equal(s.record, 2);
  assert.equal(s.joker_jour, null);
  assert.equal(s.joker_disponible, true);
});

test('un second jour manqué dans les sept jours casse la série', async () => {
  // Manqués : le 3 (joker) et le 9, six jours après.
  const s = await calculer([1, 2, 4, 5, 6, 7, 8, 10], 10);
  assert.equal(s.serie, 1);
  assert.equal(s.record, 7);
  // Le joker recharge, mais n'a pas sauvé la série en cours.
  assert.equal(s.joker_jour, null);
  assert.equal(s.joker_disponible, true);
});

test('sept jours après, le joker sert de nouveau', async () => {
  // Manqués : le 3 et le 10.
  const s = await calculer([1, 2, 4, 5, 6, 7, 8, 9, 11], 11);
  assert.equal(s.serie, 9);
  assert.equal(s.joker_jour, '2026-03-10');
  assert.equal(s.joker_retour, '2026-03-17');
});

test('la date de retour est bien le premier jour couvert', async () => {
  const veille = await calculer([1, 2, 4, 5, 6, 7, 8], 8);
  assert.equal(veille.joker_retour, '2026-03-10');
  const lendemain = await calculer([1, 2, 4, 5, 6, 7, 8, 9], 9);
  assert.equal(lendemain.joker_disponible, true);
  assert.equal(lendemain.joker_retour, null);
});

test('hier manqué, pas encore lu aujourd’hui : la série tient jusqu’au soir', async () => {
  const s = await calculer([1, 2, 3], 5);
  assert.equal(s.serie, 3);
  assert.equal(s.joker_en_jeu, true);
  assert.equal((await calculer([1, 2, 3], 6)).serie, 0);
  // Joker déjà pris le 3 : plus rien ne sauve la série.
  const sansJoker = await calculer([1, 2, 4], 6);
  assert.equal(sansJoker.serie, 0);
  assert.equal(sansJoker.joker_en_jeu, false);
});

test('lu hier, pas encore aujourd’hui : vivante, comme avant', async () => {
  const s = await calculer([1, 2, 3], 4);
  assert.equal(s.serie, 3);
  assert.equal(s.joker_en_jeu, false);
});

test('mes_statistiques : jamais moins que l’ancien calcul, et le reste est identique', async () => {
  type Stats = Record<string, number | string | boolean | null>;
  let graine = 7;
  const hasard = () => (graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648;
  let rallongees = 0;

  for (let n = 0; n < 40; n++) {
    const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    await db.query(
      "insert into public.profiles values ($1, 'Lyon', 'lyon', 'Europe/Paris')", [id],
    );
    for (let recul = 40; recul >= 0; recul--) {
      const sort = hasard();
      // Lu le jour même, rattrapé le lendemain, ou jamais lu.
      const lecture = sort < 0.75 ? 0 : sort < 0.85 && recul > 0 ? 1 : null;
      await db.query(
        `with a as (insert into public.anecdotes (city, city_place_id) values ('Lyon', 'lyon') returning id),
              j as (select (now() at time zone 'Europe/Paris')::date - $2::int as jour)
         insert into public.user_anecdote_history (user_id, anecdote_id, sent_on, read_at)
         select $1, a.id, j.jour,
                case when $3::int is null then null
                     else ((j.jour + $3::int) + time '00:00:01') at time zone 'Europe/Paris' end
           from a, j`,
        [id, recul, lecture],
      );
    }
    await db.query("select set_config('test.uid', $1, false)", [id]);
    const avant = (await db.query<Stats>('select * from public.anciennes_statistiques()')).rows[0];
    const apres = (await db.query<Stats>('select * from public.mes_statistiques()')).rows[0];

    assert.ok(Number(apres.serie) >= Number(avant.serie), `série ${id}`);
    assert.ok(Number(apres.record) >= Number(avant.record), `record ${id}`);
    assert.ok(Number(apres.record) >= Number(apres.serie), `record ≥ série ${id}`);
    if (Number(apres.serie) > Number(avant.serie)) rallongees++;
    for (const cle of ['total_lues', 'ville', 'lues_ville', 'total_ville', 'non_lues', 'rattrapees']) {
      assert.equal(apres[cle], avant[cle], `${cle} ${id}`);
    }
  }
  assert.ok(rallongees > 0, 'le tirage doit contenir des séries sauvées');
});

test('le calcul interne n’est pas appelable depuis l’app', async () => {
  const r = await db.query<{ interne: boolean; publique: boolean; anonyme: boolean }>(`
    select has_function_privilege('authenticated', 'public.calculer_serie(date[], date)', 'execute') as interne,
           has_function_privilege('authenticated', 'public.mes_statistiques()', 'execute') as publique,
           has_function_privilege('anon', 'public.mes_statistiques()', 'execute') as anonyme`);
  assert.deepEqual(r.rows[0], { interne: false, publique: true, anonyme: false });
});
