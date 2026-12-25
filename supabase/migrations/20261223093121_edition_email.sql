-- L'anecdote du jour par email, pour qui ne veut pas de notification.
--
-- L'écran de demande propose désormais « Plutôt par email » : refuser la
-- notification ne coupe plus tout rendez-vous. L'email part à la même heure
-- que la notification, seulement sur accord explicite, et seulement quand le
-- compte n'a pas de jeton push : jamais les deux.

-- 1. L'accord. Faux par défaut : personne n'est inscrit d'office.
alter table public.profiles
  add column if not exists email_quotidien boolean not null default false;

comment on column public.profiles.email_quotidien is
  'true = reçoit l''anecdote du jour par email à notification_hour, tant qu''aucun jeton push n''est enregistré. Accord explicite, retiré dans les Réglages ou par le lien de désinscription.';

-- 2. Une édition par jour et par lecteur, au plus. Réservée avant l'envoi.
create table if not exists public.editions_email (
  user_id uuid not null references auth.users (id) on delete cascade,
  jour date not null,
  anecdote_id uuid not null references public.anecdotes (id) on delete cascade,
  envoye_at timestamptz not null default now(),
  primary key (user_id, jour)
);

-- Aucune politique : seul le service (cron) y touche.
alter table public.editions_email enable row level security;
revoke all on table public.editions_email from public, anon, authenticated;
grant select, insert, delete on table public.editions_email to service_role;

-- 3. À qui écrire maintenant.
--
-- Rien si l'anecdote du jour est déjà lue. Et rien après sept anecdotes de
-- suite jamais ouvertes : écrire chaque jour à quelqu'un qui n'ouvre plus fait
-- classer l'expéditeur en indésirable, codes de connexion compris. Une seule
-- lecture relance l'envoi.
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
       and p.expo_push_token is null
       and coalesce(p.city_place_id, p.city) is not null
  )
  select b.id, u.email::text, b.heure_locale::date
    from base b
    join auth.users u on u.id = b.id
   where nullif(btrim(u.email), '') is not null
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
       select count(*)
         from (
           select h.read_at
             from public.user_anecdote_history h
            where h.user_id = b.id and not h.ville2
            order by h.sent_at desc
            limit 7
         ) d
        where d.read_at is null
     ) < 7;
$$;

revoke all on function public.editions_a_envoyer(int) from public, anon, authenticated;
grant execute on function public.editions_a_envoyer(int) to service_role;

-- 4. Le cron, au même pas que les notifications. Sans destinataire, la
-- fonction n'est même pas appelée.
create or replace function public.declencher_editions_email()
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.editions_a_envoyer(15)) then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  if v_url is null or v_secret is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret absents de Vault';
  end if;

  return net.http_post(
    url := v_url || '/edition-email',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-anecto-admin-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;

revoke all on function public.declencher_editions_email() from public, anon, authenticated;

select cron.unschedule('anecto-editions-email')
 where exists (select 1 from cron.job where jobname = 'anecto-editions-email');
select cron.schedule('anecto-editions-email', '*/15 * * * *', $$select public.declencher_editions_email()$$);

-- 5. Mesure : le choix de l'email.
--
-- `permission_notif_retiree` est envoyé par l'app depuis novembre mais
-- manquait à la liste : chaque insertion était refusée, sans bruit.
alter table public.evenements drop constraint if exists evenements_type_check;
alter table public.evenements add constraint evenements_type_check check (type in (
  'rappel_envoye',
  'ouverture_push',
  'demande_notif_affichee',
  'demande_notif_acceptee',
  'demande_notif_refusee',
  'demande_notif_email',
  'permission_notif_retiree',
  'connu_par_repondu',
  'connu_par_passe',
  'partage_propose',
  'partage_lance',
  'partage_confirme',
  'quiz_affiche',
  'quiz_repondu',
  'quiz_passe',
  'quiz_partage'
));
