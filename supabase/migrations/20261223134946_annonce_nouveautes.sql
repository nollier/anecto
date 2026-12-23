-- Email d'annonce des nouveautés, une fois par lecteur et par campagne.
--
-- Aucun cron : la fonction `annonce-nouveautes` s'appelle à la main, une fois
-- la mise à jour de l'app publiée. Même accord que les annonces de vote
-- (`profiles.annonces_email`), même lien de désinscription.

create table if not exists public.annonces_nouveautes (
  campagne text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  envoye_at timestamptz not null default now(),
  primary key (campagne, user_id)
);

-- Aucune politique : service_role uniquement.
alter table public.annonces_nouveautes enable row level security;
revoke all on table public.annonces_nouveautes from public, anon, authenticated;
grant select, insert, delete on table public.annonces_nouveautes to service_role;

-- `lues` et `ville` : histoires lues dans l'année qui s'achève et ville la plus
-- lue, comme `mon_bilan`, pour annoncer son bilan à qui en a un. Le recul de
-- 15 jours garde la bonne année début janvier.
create or replace function public.nouveautes_a_envoyer(p_campagne text, p_limit int)
returns table (user_id uuid, destination text, ville text, lues int)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, u.email::text, coalesce(l.ville, p.city), coalesce(l.lues, 0)
    from public.profiles p
    join auth.users u on u.id = p.id
    left join lateral (
      select sum(n)::int as lues, (array_agg(v.city order by v.n desc, v.city))[1] as ville
        from (
          select a.city, count(*) as n
            from public.user_anecdote_history h
            join public.anecdotes a on a.id = h.anecdote_id
           where h.user_id = p.id
             and extract(year from h.read_at at time zone coalesce(p.timezone, 'UTC'))
                 = extract(year from now() - interval '15 days')
           group by a.city
        ) v
    ) l on true
   where nullif(btrim(u.email), '') is not null
     and p.annonces_email
     and not exists (
       select 1 from public.annonces_nouveautes a
        where a.campagne = p_campagne and a.user_id = p.id
     )
   order by p.created_at
   limit p_limit;
$$;

revoke all on function public.nouveautes_a_envoyer(text, int) from public, anon, authenticated;
grant execute on function public.nouveautes_a_envoyer(text, int) to service_role;
