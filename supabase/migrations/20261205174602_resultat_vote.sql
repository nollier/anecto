-- Email du résultat d'un vote, une fois par lecteur et par campagne.
--
-- Envoyé à la main (fonction `resultat-vote`, déclenchée via pg_net) après la
-- clôture. La ligne n'est écrite qu'après un envoi réussi : relancer la
-- fonction ne sert que ceux qui n'ont pas encore reçu l'email.

create table if not exists public.annonces_resultat (
  campagne_id uuid not null references public.campagnes_vote (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  envoye_at timestamptz not null default now(),
  primary key (campagne_id, user_id)
);

alter table public.annonces_resultat enable row level security;
-- Aucune policy : service_role uniquement.

-- Les lecteurs à prévenir du résultat de la dernière campagne close.
create or replace function public.resultats_vote_a_envoyer(p_limit int)
returns table (campagne_id uuid, user_id uuid, destination text)
language sql
stable
security definer
set search_path = public, auth
as $$
  with c as (
    select id from public.campagnes_vote
    where fin <= now()
    order by fin desc
    limit 1
  )
  select c.id, p.id, u.email
  from c
  join public.profiles p on true
  join auth.users u on u.id = p.id
  where u.email is not null
    and p.annonces_email
    and not exists (
      select 1 from public.annonces_resultat a
      where a.campagne_id = c.id and a.user_id = p.id
    )
  order by p.created_at
  limit p_limit;
$$;

revoke execute on function public.resultats_vote_a_envoyer(int) from public, anon, authenticated;
grant execute on function public.resultats_vote_a_envoyer(int) to service_role;
grant execute on function public.resultats_campagne(uuid) to service_role;
