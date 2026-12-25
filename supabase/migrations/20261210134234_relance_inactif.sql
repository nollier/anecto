-- « Ton anecdote t'attend » : relance des lecteurs qui ne lisent plus.
--
-- Pourquoi : la relance par email existante (`relances_a_envoyer`) compte les
-- anecdotes servies et non ouvertes. Un lecteur sans notifications ne se voit
-- rien servir tant qu'il n'ouvre pas l'app : son retard reste à zéro, et il
-- n'est jamais relancé. C'était le cas de la majorité des lecteurs perdus.
--
-- Maintenant : on part du temps écoulé depuis la dernière lecture (ou depuis
-- l'inscription, pour qui n'a jamais lu). Trois paliers, 3, 7 puis 14 jours,
-- une relance par palier au plus, puis plus rien jusqu'à la prochaine
-- lecture. Push si le téléphone a un jeton, email si `relances_email`.
-- `peut_relancer` applique en plus les plafonds communs à toutes les
-- relances (2 sur 7 jours, jamais deux jours de suite, 3 par période).
--
-- Seulement pour qui a vraiment quelque chose à lire : écrire « ton anecdote
-- t'attend » à un lecteur dont la ville est vide serait faux.
--
-- Enfin, le réassort automatique ne voyait plus les lecteurs à court de
-- stock : ne lisant plus rien, ils sortaient des « lecteurs actifs », et leur
-- ville n'était jamais réapprovisionnée. Ils comptent de nouveau pendant
-- 60 jours après leur dernière lecture.

-- 1. Nouveau type dans le journal commun des relances.
alter table public.journal_relances drop constraint if exists journal_relances_type_check;
alter table public.journal_relances
  add constraint journal_relances_type_check
  check (type = any (array['rappel_soir', 'relance_retard', 'rappel_vote', 'relance_inactif']));

-- 2. Qui relancer aujourd'hui.
create or replace function public.inactifs_a_relancer(p_limit int default 200)
returns table (
  user_id uuid,
  email text,
  expo_push_token text,
  ville text,
  jours int,
  palier int
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.id,
           p.city,
           p.city_place_id,
           coalesce(p.villes_voisines, false) as voisines,
           p.expo_push_token,
           case when p.relances_email then u.email::text end as email,
           coalesce(
             (select max(h.read_at) from public.user_anecdote_history h
               where h.user_id = p.id and h.read_at is not null and h.read_at <= now()),
             p.created_at
           ) as depuis
      from public.profiles p
      join auth.users u on u.id = p.id
     where coalesce(p.city_place_id, p.city) is not null
  ),
  calcul as (
    select b.*,
           (now()::date - (b.depuis at time zone 'Europe/Paris')::date)::int as jours
      from base b
  ),
  paliers as (
    select c.*,
           case when c.jours >= 14 then 3 when c.jours >= 7 then 2 else 1 end as palier
      from calcul c
  )
  select c.id, c.email, c.expo_push_token, c.city, c.jours, c.palier
    from paliers c
   where (c.email is not null or c.expo_push_token is not null)
     -- Au-delà de 90 jours, on laisse tranquille.
     and c.jours between 3 and 90
     -- Une relance par palier : rien n'est parti depuis la dernière lecture
     -- pour ce palier ou un palier plus haut. Un lecteur absent depuis
     -- 40 jours reçoit donc une relance, pas trois.
     and not exists (
       select 1 from public.journal_relances j
        where j.user_id = c.id
          and j.type = 'relance_inactif'
          and j.envoye_le > c.depuis
          and coalesce((j.meta->>'palier')::int, 3) >= c.palier
     )
     -- Quelque chose à lire : une anecdote servie et pas ouverte, ou une
     -- anecdote validée de sa ville (ou d'une voisine, si activé) jamais servie.
     and (
       exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = c.id and h.read_at is null
       )
       or exists (
         select 1 from public.anecdotes a
          where a.status = 'validated'
            and (
              case when c.city_place_id is not null
                   then a.city_place_id = c.city_place_id
                   else a.city = c.city end
              or (c.voisines and a.city_place_id in (
                    select v.voisin_place_id from public.villes_voisines v
                     where v.place_id = c.city_place_id))
            )
            and not exists (
              select 1 from public.user_anecdote_history h
               where h.user_id = c.id and h.anecdote_id = a.id
            )
       )
     )
     and public.peut_relancer(c.id, now())
   order by c.jours
   limit greatest(p_limit, 1);
$$;

revoke execute on function public.inactifs_a_relancer(int) from public, anon, authenticated;
grant execute on function public.inactifs_a_relancer(int) to service_role;

-- 3. Déclencheur appelé par le cron : n'appelle la fonction Edge que s'il y a
-- quelqu'un à relancer.
create or replace function public.declencher_relance_inactif()
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.inactifs_a_relancer(1)) then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  if v_url is null or v_secret is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret absents de Vault';
  end if;

  return net.http_post(
    url := v_url || '/relance-inactif',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-anecto-admin-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;

revoke execute on function public.declencher_relance_inactif() from public, anon, authenticated;

-- Une fois par jour, en fin de matinée (11h17 l'hiver, 12h17 l'été à Paris).
select cron.unschedule('anecto-relance-inactif')
 where exists (select 1 from cron.job where jobname = 'anecto-relance-inactif');
select cron.schedule('anecto-relance-inactif', '17 10 * * *', $$select public.declencher_relance_inactif()$$);

-- 4. Réassort : un lecteur à court de stock compte encore 60 jours après sa
-- dernière lecture, même s'il n'est plus « actif » (il ne peut plus rien lire).
create or replace function public.villes_en_stock_bas(p_seuil integer default 3, p_limit integer default 6)
returns table (ville text, place_id text, restantes integer)
language sql
stable
security definer
set search_path = public
as $$
  with lecteurs as (
    select p.id, p.city_place_id, p.city,
           (select count(*)
              from public.anecdotes a
             where a.status = 'validated'
               and a.city_place_id = p.city_place_id
               and not exists (
                 select 1 from public.user_anecdote_history h
                  where h.user_id = p.id and h.anecdote_id = a.id
               ))::int as restantes,
           public.lecteur_actif(p.id) as actif,
           exists (
             select 1 from public.user_anecdote_history h
              where h.user_id = p.id and h.read_at > now() - interval '60 days'
           ) as lu_recemment
      from public.profiles p
     where p.city_place_id is not null
  ),
  restants as (
    select l.city_place_id as place_id, l.city as ville, l.restantes
      from lecteurs l
     where l.actif or (l.restantes = 0 and l.lu_recemment)
  ),
  villes as (
    select r.place_id, min(r.ville) as ville, min(r.restantes) as restantes
      from restants r
     group by r.place_id
    having min(r.restantes) <= p_seuil
  )
  select v.ville, v.place_id, v.restantes
    from villes v
    cross join lateral (
      select count(*) filter (where a.status = 'draft' and not a.a_relire)::int as brouillons,
             max(a.created_at) as derniere
        from public.anecdotes a
       where a.city_place_id = v.place_id
    ) stock
   where stock.brouillons = 0
     and (stock.derniere is null or stock.derniere < now() - interval '20 hours')
     and not exists (
       select 1 from public.lots_generation l
        where l.city_place_id = v.place_id
          and l.mode = 'generation'
          and l.created_at > now() - interval '20 hours'
     )
     and not exists (
       select 1 from public.sujets_anecdote s
        where s.city_place_id = v.place_id and s.statut in ('a_rediger', 'en_cours')
     )
     and not exists (
       select 1 from public.declenchements_reassort d
        where d.city_place_id = v.place_id
          and d.statut = 'ouvert'
     )
     and not exists (
       select 1 from public.declenchements_reassort d
        where d.city_place_id = v.place_id
          and d.statut = 'abandonne'
          and d.ferme_at > now() - interval '7 days'
     )
     and not public.ville_epuisee(v.place_id)
   order by v.restantes, v.ville
   limit greatest(p_limit, 1);
$$;
