-- Schéma minimal pour exercer le réassort sans la base entière.
-- Rôles Supabase, tables lues par les fonctions SQL, et un net.http_post
-- factice qui enregistre l'appel au lieu de l'envoyer.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end
$roles$;

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  city text not null,
  city_place_id text,
  created_at timestamptz not null default now(),
  villes_voisines boolean not null default true
);

create table public.anecdotes (
  id uuid primary key default gen_random_uuid(),
  city text not null default '',
  title text not null default 'titre',
  body text not null default 'corps',
  status text not null default 'draft',
  city_place_id text,
  created_at timestamptz not null default now(),
  a_relire boolean not null default false,
  verdict text,
  confidence text,
  qualite_ok boolean,
  corrections int not null default 0
);

create table public.user_anecdote_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  anecdote_id uuid not null,
  read_at timestamptz
);

create table public.lots_generation (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  mode text not null default 'generation',
  city text,
  city_place_id text,
  demandees int not null default 0,
  creees int not null default 0,
  publiables int not null default 0,
  sautees jsonb not null default '[]'::jsonb,
  erreur text,
  planifications int not null default 0
);

create table public.sujets_anecdote (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  lot_id uuid,
  city text,
  city_place_id text,
  statut text not null default 'a_rediger',
  anecdote_id uuid
);

create table public.corrections_anecdote (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  anecdote_id uuid,
  issue text,
  motif text
);

create table public.villes_voisines (
  place_id text not null,
  voisin_place_id text not null,
  voisin_ville text not null,
  rang int not null
);

create or replace function public.lecteur_actif(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
           select 1 from public.user_anecdote_history h
            where h.user_id = p_user and h.read_at > now() - interval '14 days'
         )
      or exists (
           select 1 from public.profiles p
            where p.id = p_user and p.created_at > now() - interval '14 days'
         );
$$;

create or replace function public.ville_epuisee(p_place_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with derniers as (
    select l.creees, l.created_at
      from public.lots_generation l
     where l.city_place_id = p_place_id
       and l.mode = 'generation'
     order by l.created_at desc
     limit 3
  )
  select count(*) = 3
         and bool_and(d.creees = 0)
         and max(d.created_at) > now() - interval '7 days'
    from derniers d;
$$;

create or replace function public.est_publiable(p_verdict text, p_confiance text, p_qualite_ok boolean)
returns boolean
language sql
immutable
as $$
  select coalesce(p_verdict = 'confirme' and p_confiance = 'haute' and p_qualite_ok, false);
$$;

create schema if not exists net;

create table net.appels (
  id bigint generated always as identity primary key,
  url text,
  headers jsonb,
  body jsonb,
  timeout_milliseconds int
);

create or replace function net.http_post(
  url text,
  body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{}'::jsonb,
  timeout_milliseconds integer default 5000
)
returns bigint
language plpgsql
as $$
declare
  v_id bigint;
begin
  insert into net.appels (url, headers, body, timeout_milliseconds)
  values (url, headers, body, timeout_milliseconds)
  returning id into v_id;
  return v_id;
end;
$$;

create schema if not exists vault;

create table vault.decrypted_secrets (
  name text primary key,
  decrypted_secret text
);

insert into vault.decrypted_secrets (name, decrypted_secret) values
  ('anecto_functions_url', 'https://example.test/functions/v1'),
  ('anecto_admin_secret', 'secret-test');
