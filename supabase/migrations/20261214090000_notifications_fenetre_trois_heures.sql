-- Notifications perdues : la fenêtre de 15 min ne pardonnait aucun raté du
-- cron (*/15). Un passage manqué ou en retard, et le lecteur n'avait rien
-- de la journée.
--
-- Désormais un profil est dû de son heure locale de notification jusqu'à
-- trois heures après, tant qu'il ne figure pas dans notifications_quotidiennes
-- ce jour-là. Pas de rattrapage après minuit local : à 22:00, la fenêtre se
-- ferme à minuit, pas à 01:00.
--
-- p_window_minutes est gardé pour l'edge function send-daily-notifications,
-- qui le passe encore ; il est ignoré. p_maintenant sert aux tests.

drop function if exists public.profiles_a_notifier(int);

create or replace function public.profiles_a_notifier(
  p_window_minutes int default 15,
  p_maintenant timestamptz default now()
)
returns table (user_id uuid, expo_push_token text, jour date)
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
           (p_maintenant at time zone coalesce(p.timezone, 'UTC')) as heure_locale
      from public.profiles p
  )
  select b.id, b.expo_push_token, b.heure_locale::date
    from base b
   where b.expo_push_token is not null
     and b.ville is not null
     and b.notification_hour is not null
     -- En secondes depuis minuit local : pas de bouclage, donc pas de
     -- rattrapage le lendemain matin.
     and extract(epoch from b.heure_locale::time) >= extract(epoch from b.notification_hour)
     and extract(epoch from b.heure_locale::time) <  extract(epoch from b.notification_hour) + 3 * 3600
     -- Déjà notifié aujourd'hui. Avoir ouvert l'app ne compte pas.
     and not exists (
       select 1 from public.notifications_quotidiennes n
        where n.user_id = b.id and n.jour = b.heure_locale::date
     );
$$;

revoke execute on function public.profiles_a_notifier(int, timestamptz) from public, anon, authenticated;
grant execute on function public.profiles_a_notifier(int, timestamptz) to service_role;

-- Rapport quotidien : créneaux de 15 min des dernières 24 h sans passage
-- enregistré dans notification_runs. Le créneau en cours est exclu.
create or replace function public.suivi_quotidien()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'deepseek', (
      select jsonb_build_object(
               'appels', count(*)::int,
               'jetons_entree', coalesce(sum(d.jetons_entree), 0)::bigint,
               'jetons_cache', coalesce(sum(d.jetons_cache), 0)::bigint,
               'jetons_sortie', coalesce(sum(d.jetons_sortie), 0)::bigint,
               'par_etape', coalesce((
                 select jsonb_agg(jsonb_build_object('etape', e.etape, 'appels', e.n, 'jetons', e.jetons)
                                  order by e.jetons desc)
                   from (
                     select etape, count(*)::int as n,
                            sum(jetons_entree + jetons_sortie)::bigint as jetons
                       from public.deepseek_appels
                      where created_at >= now() - interval '24 hours'
                      group by etape
                   ) e
               ), '[]'::jsonb)
             )
        from public.deepseek_appels d
       where d.created_at >= now() - interval '24 hours'
    ),
    'a_relire', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'ville', a.city, 'titre', a.title)
                       order by a.created_at)
        from public.anecdotes a
       where a.status = 'draft' and a.a_relire
    ), '[]'::jsonb),
    'arbitrages', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ville', r.ville,
               'titre_avant', r.titre_avant,
               'titre_apres', r.titre_apres,
               'decision', r.decision,
               'motif', r.motif,
               'consignes', to_jsonb(r.consignes)
             ) order by r.created_at)
        from public.arbitrages_relecture r
       where r.created_at >= now() - interval '24 hours'
         and r.decision <> 'gardee'
    ), '[]'::jsonb),
    'nouveaux_comptes', coalesce((
      select jsonb_agg(jsonb_build_object('email', u.email, 'ville', p.city) order by u.created_at)
        from auth.users u
        left join public.profiles p on p.id = u.id
       where u.created_at >= now() - interval '24 hours'
    ), '[]'::jsonb),
    'creneaux_notifications_manquants', (
      select count(*)::int
        from generate_series(
               date_bin('15 minutes', now(), timestamptz '2000-01-01') - interval '24 hours',
               date_bin('15 minutes', now(), timestamptz '2000-01-01') - interval '15 minutes',
               interval '15 minutes'
             ) as c(debut)
       where not exists (
         select 1 from public.notification_runs r
          where r.ran_at >= c.debut and r.ran_at < c.debut + interval '15 minutes'
       )
    )
  );
$$;
