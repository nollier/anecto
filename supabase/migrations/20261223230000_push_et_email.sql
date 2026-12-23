-- Notification et email : deux canaux indépendants, tous deux actifs au départ.
--
-- Avant, l'email ne partait que sans jeton push, et sur accord. Le lecteur a
-- désormais un interrupteur par canal dans les Réglages.

-- 1. Les deux choix. Le bloc ne joue qu'une fois : rejouée, la migration ne
-- réinscrit pas qui s'est désinscrit entre-temps.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and column_name = 'push_quotidien'
  ) then
    alter table public.profiles add column push_quotidien boolean not null default true;
    alter table public.profiles alter column email_quotidien set default true;
    -- Qui a déjà refusé un de nos emails (annonces ou relances) n'est pas
    -- inscrit d'office à un email de plus.
    update public.profiles set email_quotidien = true
     where not email_quotidien and annonces_email and relances_email;
  end if;
end;
$$;

comment on column public.profiles.push_quotidien is
  'false = aucune notification : le jeton push est effacé et ne peut pas être réenregistré (déclencheur profiles_push_coupe).';
comment on column public.profiles.email_quotidien is
  'true = reçoit l''anecdote du jour par email à notification_hour, avec ou sans notification. Retiré dans les Réglages ou par le lien de désinscription.';

-- 2. Notifications coupées : pas de jeton, donc plus aucun envoi, quel que
-- soit l'expéditeur (quotidien, rappel, relance, vote). L'app réenregistre le
-- jeton à chaque ouverture : c'est ici qu'il est refusé, pour que les versions
-- déjà installées respectent aussi le choix.
create or replace function public.profiles_push_coupe()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not new.push_quotidien then
    new.expo_push_token := null;
  end if;
  return new;
end;
$$;

revoke all on function public.profiles_push_coupe() from public, anon, authenticated;

drop trigger if exists profiles_push_coupe on public.profiles;
create trigger profiles_push_coupe
  before insert or update of push_quotidien, expo_push_token on public.profiles
  for each row execute function public.profiles_push_coupe();

-- 3. À qui écrire maintenant : plus de condition sur le jeton. Toujours rien si
-- l'anecdote du jour est lue. Premier envoi le 25 décembre 2026 : la veille, un
-- email prévient et dit où le couper.
--
-- L'arrêt change : l'email porte maintenant l'histoire complète, donc ne pas
-- ouvrir l'app ne veut plus dire ne pas lire. L'envoi commence chez qui a
-- ouvert une de ses sept dernières histoires, et s'arrête après trente emails
-- sans aucune lecture dans l'app. Une seule lecture le relance.
create or replace function public.editions_a_envoyer(p_window_minutes int default 15)
returns table (user_id uuid, email text, jour date)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.id,
           p.notification_hour,
           (now() at time zone coalesce(p.timezone, 'UTC')) as heure_locale
      from public.profiles p
     where p.email_quotidien
       and coalesce(p.city_place_id, p.city) is not null
  )
  select b.id, u.email::text, b.heure_locale::date
    from base b
    join auth.users u on u.id = b.id
   where nullif(btrim(u.email), '') is not null
     and b.heure_locale::date >= date '2026-12-25'
     and mod(
           (extract(epoch from b.heure_locale::time)::int
            - extract(epoch from b.notification_hour)::int) / 60 + 1440,
           1440
         ) < p_window_minutes
     and not exists (
       select 1 from public.editions_email e
        where e.user_id = b.id and e.jour = b.heure_locale::date
     )
     and not exists (
       select 1 from public.user_anecdote_history h
        where h.user_id = b.id
          and h.sent_on = b.heure_locale::date
          and not h.ville2
          and h.read_at is not null
     )
     and (
       (
         select count(*)
           from (
             select h.read_at
               from public.user_anecdote_history h
              where h.user_id = b.id and not h.ville2
              order by h.sent_at desc
              limit 7
           ) d
          where d.read_at is null
       ) < 7
       or (
         select count(*)
           from public.editions_email e
          where e.user_id = b.id
            and e.envoye_at > coalesce(
              (select max(h.read_at) from public.user_anecdote_history h where h.user_id = b.id),
              '-infinity'::timestamptz
            )
       ) between 1 and 29
     );
$$;

revoke all on function public.editions_a_envoyer(int) from public, anon, authenticated;
grant execute on function public.editions_a_envoyer(int) to service_role;
