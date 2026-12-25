-- Les notifications savent que la série se joue aujourd'hui.
--
-- Hier est manqué, le joker peut le couvrir, et rien n'est encore lu
-- aujourd'hui : c'est le seul jour où une phrase sur la série est utile.
-- Aucun envoi de plus : seuls les textes de la notification quotidienne et du
-- rappel changent. Les plafonds de `peut_relancer` restent les mêmes.
--
-- La notification quotidienne apprend aussi quelle histoire a été choisie la
-- veille. Les fonctions déjà déployées ignorent les colonnes en plus.

-- La longueur de la série à sauver ce jour-là, ou null. Une série d'un seul
-- jour ne mérite pas qu'on en parle.
create or replace function public.serie_a_sauver(p_user uuid, p_jour date)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case when c.joker_en_jeu and c.serie >= 2 then c.serie end
    from public.calculer_serie(
           array(
             select h.sent_on
               from public.user_anecdote_history h
               join public.profiles p on p.id = h.user_id
              where h.user_id = p_user
                and h.sent_on is not null
                and (h.read_at at time zone coalesce(p.timezone, 'UTC'))::date = h.sent_on
           ),
           p_jour
         ) c;
$$;

revoke all on function public.serie_a_sauver(uuid, date) from public, anon, authenticated;
grant execute on function public.serie_a_sauver(uuid, date) to service_role;

drop function if exists public.profiles_a_notifier(int);
create function public.profiles_a_notifier(p_window_minutes int default 15)
returns table (user_id uuid, expo_push_token text, jour date, serie_a_sauver int, choisie uuid)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.id,
           p.expo_push_token,
           p.notification_hour,
           coalesce(p.city_place_id, p.city) as ville,
           (now() at time zone coalesce(p.timezone, 'UTC')) as heure_locale
      from public.profiles p
  )
  select b.id, b.expo_push_token, b.heure_locale::date,
         public.serie_a_sauver(b.id, b.heure_locale::date),
         (select c.choisie from public.choix_demain c
           where c.user_id = b.id and c.jour = b.heure_locale::date)
    from base b
   where b.expo_push_token is not null
     and b.ville is not null
     and mod(
           (extract(epoch from b.heure_locale::time)::int
            - extract(epoch from b.notification_hour)::int) / 60 + 1440,
           1440
         ) < p_window_minutes
     -- Déjà notifié aujourd'hui. Avoir ouvert l'app ne compte pas.
     and not exists (
       select 1 from public.notifications_quotidiennes n
        where n.user_id = b.id and n.jour = b.heure_locale::date
     );
$$;

revoke execute on function public.profiles_a_notifier(int) from public, anon, authenticated;
grant execute on function public.profiles_a_notifier(int) to service_role;

-- Mêmes conditions qu'avant, une colonne de plus. Le rappel du matin porte sur
-- l'anecdote d'hier, mais c'est bien aujourd'hui que la série se sauve.
drop function if exists public.rappels_a_envoyer(int);
create function public.rappels_a_envoyer(p_window_minutes int default 15)
returns table (
  user_id uuid, expo_push_token text, jour date, anecdote_id uuid, ville text, serie_a_sauver int
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.id,
           p.expo_push_token,
           p.notification_hour,
           (now() at time zone coalesce(p.timezone, 'UTC')) as heure_locale
      from public.profiles p
     where p.expo_push_token is not null
       and coalesce(p.city_place_id, p.city) is not null
  ),
  creneaux as (
    -- Rappel du soir : l'anecdote d'aujourd'hui.
    select b.id, b.expo_push_token, b.heure_locale::date as jour,
           public.heure_rappel_soir(b.notification_hour) as cible, b.heure_locale
      from base b
    union all
    -- Rappel du matin : l'anecdote d'hier, quand le soir était trop tard.
    select b.id, b.expo_push_token, b.heure_locale::date - 1,
           public.heure_rappel_matin(b.notification_hour), b.heure_locale
      from base b
  )
  select c.id, c.expo_push_token, c.jour, h.anecdote_id, a.city,
         public.serie_a_sauver(c.id, c.heure_locale::date)
    from creneaux c
    join public.user_anecdote_history h on h.user_id = c.id and h.sent_on = c.jour
    join public.anecdotes a on a.id = h.anecdote_id
   where c.cible is not null
     and mod(
           (extract(epoch from c.heure_locale::time)::int
            - extract(epoch from c.cible)::int) / 60 + 1440,
           1440
         ) < p_window_minutes
     and h.read_at is null
     and not exists (
       select 1 from public.user_anecdote_history h2
        where h2.user_id = c.id and h2.read_at >= h.sent_at
     )
     and not exists (
       select 1 from public.rappels_push r
        where r.user_id = c.id and r.jour = c.jour
     )
     and (
       select count(*)
         from public.user_anecdote_history h3
        where h3.user_id = c.id
          and h3.sent_on between c.jour - 3 and c.jour - 1
          and h3.read_at is null
     ) < 3;
$$;

revoke execute on function public.rappels_a_envoyer(int) from public, anon, authenticated;
grant execute on function public.rappels_a_envoyer(int) to service_role;
