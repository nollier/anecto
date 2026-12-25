-- Répondre aux lecteurs : une file commune aux retours, aux idées et aux
-- emails reçus sur la boîte d'Anecto.
--
-- Une tâche Claude la relève deux fois par jour, vérifie, écrit un brouillon ;
-- la fonction `messages-lecteurs` prévient Nico, et envoie la réponse après sa
-- confirmation. Les alertes immédiates de notify-feedback ne changent pas.

create table public.messages_lecteurs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('retour', 'idee', 'email')),
  source_id text not null,
  -- Un compte supprimé emporte ses messages.
  user_id uuid references auth.users (id) on delete cascade,
  expediteur text not null,
  sujet text,
  message text not null,
  recu_at timestamptz not null,
  statut text not null default 'nouveau' check (statut in
    ('nouveau', 'pret', 'notifie', 'envoi', 'envoye', 'ignore')),
  verification text,
  brouillon text,
  jeton uuid not null unique default gen_random_uuid(),
  cree_at timestamptz not null default now(),
  notifie_at timestamptz,
  envoye_at timestamptz,
  reponse_envoyee text,
  unique (source, source_id),
  check (statut <> 'pret' or coalesce(trim(brouillon), '') <> '')
);

create index messages_lecteurs_a_traiter_idx on public.messages_lecteurs (recu_at)
  where statut in ('nouveau', 'pret');
create index messages_lecteurs_user_idx on public.messages_lecteurs (user_id);

-- Adresses et messages privés : aucune politique, donc rien pour l'app.
alter table public.messages_lecteurs enable row level security;
revoke all on public.messages_lecteurs from public, anon, authenticated;
grant select, insert, update, delete on public.messages_lecteurs to service_role;

-- Les retours et idées pas encore dans la file. Rend le nombre ajouté.
create function public.relever_messages_app()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Mise en service : l'historique plus ancien n'est pas rouvert.
  v_debut constant timestamptz := '2026-12-24 00:00 Europe/Paris';
  v_nombre int;
begin
  -- Répondu entre-temps par le lien immédiat de notify-feedback.
  update messages_lecteurs m
     set statut = 'envoye', envoye_at = f.reponse_envoyee_at
    from feedback f
   where m.source = 'retour' and m.source_id = f.id::text
     and f.reponse_envoyee_at is not null
     and m.statut in ('nouveau', 'pret', 'notifie');

  insert into messages_lecteurs (source, source_id, user_id, expediteur, sujet, message, recu_at)
  select 'retour', f.id::text, f.user_id, u.email::text,
         case when a.id is not null then concat_ws(', ', a.city, a.title) end,
         f.comment, f.created_at
    from feedback f
    join auth.users u on u.id = f.user_id
    left join anecdotes a on a.id = f.anecdote_id
   where f.created_at >= v_debut
     and coalesce(trim(f.comment), '') <> ''
     and f.reponse_envoyee_at is null
     and coalesce(u.email, '') <> ''
  union all
  select 'idee', i.id::text, i.user_id, u.email::text, i.categorie, i.texte, i.cree_at
    from idees i
    join auth.users u on u.id = i.user_id
   where i.cree_at >= v_debut
     and coalesce(u.email, '') <> ''
  on conflict (source, source_id) do nothing;

  get diagnostics v_nombre = row_count;
  return v_nombre;
end;
$$;

-- Appelle la fonction Edge. La réponse se lit dans net._http_response.
create function public.declencher_messages_lecteurs(p_action text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
  v_email text;
  v_request_id bigint;
begin
  if p_action is null or p_action not in ('relever', 'prevenir') then
    raise exception 'Action inconnue : %', p_action;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  select decrypted_secret into v_email from vault.decrypted_secrets where name = 'anecto_admin_email';
  if v_url is null or v_secret is null or v_email is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret / anecto_admin_email absents de Vault';
  end if;

  select net.http_post(
           url := v_url || '/messages-lecteurs',
           headers := jsonb_build_object(
             'Content-Type', 'application/json',
             'x-anecto-admin-secret', v_secret
           ),
           body := jsonb_build_object('action', p_action, 'destinataire', v_email),
           timeout_milliseconds := 90000
         ) into v_request_id;
  return v_request_id;
end;
$$;

revoke execute on function public.relever_messages_app() from public, anon, authenticated;
revoke execute on function public.declencher_messages_lecteurs(text) from public, anon, authenticated;
grant execute on function public.relever_messages_app() to service_role;
