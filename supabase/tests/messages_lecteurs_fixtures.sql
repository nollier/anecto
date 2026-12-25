-- Stubs minimaux de Supabase pour exercer la file des messages hors plateforme.
-- Les rôles sont communs à toutes les bases : un autre test peut les créer au
-- même instant.
do $$
declare v_role text;
begin
  foreach v_role in array array['anon', 'authenticated', 'service_role'] loop
    begin
      execute format('create role %I', v_role);
    exception when duplicate_object or unique_violation then null;
    end;
  end loop;
end $$;
create schema auth; create schema vault; create schema extensions; create schema net;
create table auth.users (id uuid primary key, email text);
create table vault.decrypted_secrets (name text, decrypted_secret text);
create table public.anecdotes (id uuid primary key, city text, title text);
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  anecdote_id uuid references public.anecdotes(id),
  type text, comment text, created_at timestamptz, reponse_envoyee_at timestamptz
);
create table public.idees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  categorie text, texte text, cree_at timestamptz
);
-- net.http_post enregistre la requête au lieu de l'envoyer.
create table net.envois (id bigserial primary key, url text, body jsonb);
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int)
returns bigint language sql as $$
  insert into net.envois (url, body) values (url, body) returning id;
$$;
-- Créée par 20260817124500_alerte_retours.sql, avec ces droits.
create function public.declencher_alerte_retours() returns bigint language sql as 'select 0::bigint';
revoke execute on function public.declencher_alerte_retours() from public, anon, authenticated;
