-- Rappel par email, le jour de la clôture, aux lecteurs qui n'ont pas voté.
--
-- Même table que l'annonce (`annonces_vote`), canal `rappel_email` : un seul
-- rappel par lecteur et par campagne, écrit après un envoi réussi. Pas de
-- ligne dans `journal_relances` : ce mail ne doit pas consommer les plafonds
-- du rappel du soir.

alter table public.annonces_vote drop constraint if exists annonces_vote_canal_check;
alter table public.annonces_vote
  add constraint annonces_vote_canal_check check (canal in ('push', 'email', 'rappel_email'));

create or replace function public.rappels_vote_email_a_envoyer(p_limit int)
returns table (campagne_id uuid, user_id uuid, destination text)
language sql
stable
security definer
set search_path = public, auth
as $$
  with c as (
    select id from public.campagnes_vote
    where now() >= debut and now() < fin
    limit 1
  )
  select c.id, p.id, u.email
  from c
  join public.profiles p on true
  join auth.users u on u.id = p.id
  where u.email is not null
    and p.annonces_email
    and not exists (
      select 1 from public.votes v where v.campagne_id = c.id and v.user_id = p.id
    )
    and not exists (
      select 1 from public.annonces_vote a
      where a.campagne_id = c.id and a.user_id = p.id and a.canal = 'rappel_email'
    )
  order by p.created_at
  limit p_limit;
$$;

revoke execute on function public.rappels_vote_email_a_envoyer(int) from public, anon, authenticated;
grant execute on function public.rappels_vote_email_a_envoyer(int) to service_role;
