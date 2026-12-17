-- Stubs minimaux de Supabase pour exercer le push admin hors plateforme.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema auth; create schema vault; create schema extensions; create schema net;
create table auth.users (id uuid primary key, email text);
create table vault.decrypted_secrets (name text, decrypted_secret text);
create table public.profiles (
  id uuid primary key references auth.users(id),
  city text not null,
  expo_push_token text
);
-- net.http_post enregistre la requête au lieu de l'envoyer.
create table net.envois (id bigserial primary key, url text, body jsonb);
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int)
returns bigint language sql as $$
  insert into net.envois (url, body) values (url, body) returning id;
$$;
