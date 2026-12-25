// Une base Postgres (PGlite) prête pour les tests des migrations du
// 23 décembre : le strict nécessaire des tables, puis les vraies migrations.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');
export const migration = (nom: string) => readFileSync(path.join(MIGRATIONS, nom), 'utf8');

/** Une seule fonction tirée d'une migration trop large pour être rejouée. */
function fonction(nomMigration: string, nom: string): string {
  const m = new RegExp(`create or replace function public\\.${nom}\\([\\s\\S]*?as (\\$\\w*\\$)[\\s\\S]*?\\1;`).exec(
    migration(nomMigration),
  );
  if (!m) throw new Error(`${nom} introuvable dans ${nomMigration}`);
  return m[0];
}

const TABLES = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    city text, city_place_id text, timezone text default 'Europe/Paris',
    ville2 text, ville2_place_id text, villes_voisines boolean, annonces_email boolean not null default true,
    notification_hour time not null default '21:00', expo_push_token text,
    created_at timestamptz not null default now()
  );
  create table public.anecdotes (
    id uuid primary key default gen_random_uuid(),
    city text, city_place_id text, title text, hook text, body text default '',
    status text default 'validated', reuse_count int not null default 0, monument text,
    quiz_affirmation text, quiz_reponse boolean
  );
  create table public.user_anecdote_history (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    anecdote_id uuid not null references public.anecdotes (id),
    sent_at timestamptz not null default now(), sent_on date, read_at timestamptz,
    ville2 boolean not null default false, unique (user_id, anecdote_id)
  );
  create table public.villes_voisines (place_id text, voisin_place_id text, rang int);
  create table public.anecdote_images (
    anecdote_id uuid, url text, largeur int, hauteur int, auteur text, licence text, url_source text,
    texte_alternatif text, statut text, legende text, type_vue text, apercu_pour uuid
  );
  create table public.quiz_reponses (
    user_id uuid, anecdote_id uuid, reponse boolean, juste boolean,
    repondu_at timestamptz not null default now(), primary key (user_id, anecdote_id)
  );
  create table public.feedback (user_id uuid, anecdote_id uuid, type text, created_at timestamptz default now());
  create table public.evenements (type text not null, constraint evenements_type_check check (type <> ''));
  create table public.notifications_quotidiennes (user_id uuid, jour date);
  create table public.rappels_push (user_id uuid, jour date);
`;

export async function creerBase(avantMigrations = ''): Promise<PGlite> {
  const db = await PGlite.create();
  await db.exec(TABLES);
  await db.exec(fonction('20261119191756_monument_pas_trop_tot.sql', 'monument_recent'));
  await db.exec(fonction('20261116100000_rappel_du_soir_et_mesure.sql', 'heure_rappel_soir'));
  await db.exec(fonction('20261116100000_rappel_du_soir_et_mesure.sql', 'heure_rappel_matin'));
  await db.exec(migration('20261223093120_joker_de_serie.sql'));
  await db.exec(avantMigrations);
  for (const nom of NOUVELLES) await db.exec(migration(nom));
  await db.exec(fonction('20261221100000_deuxieme_ville.sql', 'get_anecdote_ville2'));
  return db;
}

export const NOUVELLES = [
  '20261223134849_anniversaires_et_choix_demain.sql',
  '20261223134943_notifications_joker_et_choix.sql',
  '20261223134945_bilan_et_score_des_lecteurs.sql',
  '20261223134946_annonce_nouveautes.sql',
  '20261223220054_choix_demain_deuxieme_ville.sql',
];

export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Un lecteur de Lyon, connecté. */
export async function lecteur(db: PGlite, n: number, plus: Record<string, unknown> = {}): Promise<string> {
  const id = uid(n);
  await db.query('insert into auth.users values ($1, $2)', [id, `l${n}@exemple.fr`]);
  const champs = { city: 'Lyon', city_place_id: 'lyon', ...plus };
  const noms = Object.keys(champs);
  await db.query(
    `insert into public.profiles (id, ${noms.join(', ')}) values ($1, ${noms.map((_, i) => `$${i + 2}`).join(', ')})`,
    [id, ...Object.values(champs)],
  );
  await connecter(db, id);
  return id;
}

export async function connecter(db: PGlite, id: string | null) {
  await db.query("select set_config('test.uid', $1, false)", [id ?? '']);
}

export async function anecdote(db: PGlite, titre: string, plus: Record<string, unknown> = {}): Promise<string> {
  const champs = { city: 'Lyon', city_place_id: 'lyon', title: titre, ...plus };
  const noms = Object.keys(champs);
  const r = await db.query<{ id: string }>(
    `insert into public.anecdotes (${noms.join(', ')}) values (${noms.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    Object.values(champs),
  );
  return r.rows[0].id;
}

/** Une date AAAA-MM-JJ à `decalage` jours d'aujourd'hui à Paris, `ans` ans plus tôt. */
export async function dateIlYA(db: PGlite, ans: number, decalage = 0): Promise<string> {
  const r = await db.query<{ d: string }>(
    `select lpad((extract(year from j)::int - $1::int)::text, 4, '0') || to_char(j, '-MM-DD') as d
       from (select (now() at time zone 'Europe/Paris')::date + $2::int as j) x`,
    [ans, decalage],
  );
  return r.rows[0].d;
}

/** Une anecdote servie il y a `recul` jours, et lue le jour même si `lue`. */
export async function servie(db: PGlite, user: string, id: string, recul: number, lue = true) {
  await db.query(
    `insert into public.user_anecdote_history (user_id, anecdote_id, sent_at, sent_on, read_at)
     select $1, $2, j::timestamptz, j, case when $4::boolean then (j + time '00:00:01') at time zone 'Europe/Paris' end
       from (select (now() at time zone 'Europe/Paris')::date - $3::int as j) x`,
    [user, id, recul, lue],
  );
}
