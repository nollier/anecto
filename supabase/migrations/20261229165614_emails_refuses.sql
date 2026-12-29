-- Ne plus écrire aux adresses qui refusent nos emails.
--
-- `messages-lecteurs` relève la boîte d'Anecto et note ici chaque refus.
-- Les réglages du lecteur ne changent pas : la pause est à nous, pas à lui.
-- Effacer les lignes d'un lecteur lui rend ses emails.

create table public.emails_refuses (
  -- Clé IMAP du message de retour : relevé deux fois, il ne compte qu'une fois.
  source_id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Un lecteur qui change d'adresse n'est plus en pause.
  email text not null,
  -- inexistante : l'adresse n'existe pas ou plus.
  -- reputation : l'adresse est bonne, son serveur refuse nos envois.
  -- autre : boîte pleine, panne, refus sans explication.
  motif text not null check (motif in ('inexistante', 'reputation', 'autre')),
  code text,
  diagnostic text,
  recu_at timestamptz not null,
  primary key (source_id, user_id)
);

create index emails_refuses_user_idx on public.emails_refuses (user_id);

-- Des adresses : aucune politique, donc rien pour l'app.
alter table public.emails_refuses enable row level security;
revoke all on public.emails_refuses from public, anon, authenticated;
grant select, insert, update, delete on public.emails_refuses to service_role;

-- Une adresse inexistante suffit. Sinon il faut trois jours de refus dans les
-- quatorze jours qui précèdent le dernier : une panne d'un soir ne coupe rien.
create function public.email_en_pause(p_user uuid, p_email text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with r as (
    select e.motif, e.recu_at, max(e.recu_at) over () as dernier
      from public.emails_refuses e
     where e.user_id = p_user and e.email = lower(btrim(p_email))
  )
  select coalesce(
    bool_or(r.motif = 'inexistante')
      or count(distinct (r.recu_at at time zone 'Europe/Paris')::date)
           filter (where r.recu_at > r.dernier - interval '14 days') >= 3,
    false)
    from r;
$$;

-- Rend vrai si l'adresse est celle d'un lecteur. Sinon, rien n'est gardé.
create function public.noter_email_refuse(
  p_source_id text, p_email text, p_motif text, p_code text, p_diagnostic text, p_recu_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then
    return false;
  end if;
  insert into emails_refuses (source_id, user_id, email, motif, code, diagnostic, recu_at)
  values (p_source_id, v_user, lower(btrim(p_email)), p_motif, p_code, left(p_diagnostic, 500), p_recu_at)
  on conflict do nothing;
  return true;
end;
$$;

revoke execute on function public.email_en_pause(uuid, text) from public, anon, authenticated;
revoke execute on function public.noter_email_refuse(text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.email_en_pause(uuid, text) to service_role;
grant execute on function public.noter_email_refuse(text, text, text, text, text, timestamptz) to service_role;

-- Les sept envois à des lecteurs, identiques à la production du 29 décembre
-- 2026, avec la pause en plus. La relance des inactifs garde sa notification.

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
     and not public.email_en_pause(b.id, u.email::text)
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

create or replace function public.annonces_vote_a_envoyer(p_canal text, p_limit int)
returns table (campagne_id uuid, user_id uuid, destination text)
language sql stable security definer set search_path = public, auth
as $$
  with c as (
    select id, coalesce(annonce_at, debut) as annonce
    from public.campagnes_vote
    where now() >= coalesce(annonce_at, debut) and now() < fin
    limit 1
  )
  select c.id, p.id,
         case when p_canal = 'push' then p.expo_push_token else u.email end
  from c
  join public.profiles p on p.created_at < c.annonce
  join auth.users u on u.id = p.id
  where (
      (p_canal = 'push' and p.expo_push_token is not null)
      or (p_canal = 'email' and u.email is not null and p.annonces_email
          and not public.email_en_pause(p.id, u.email::text))
    )
    and not exists (
      select 1 from public.annonces_vote a
      where a.campagne_id = c.id and a.user_id = p.id and a.canal = p_canal
    )
  order by p.created_at
  limit p_limit;
$$;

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
           case when p.relances_email and not public.email_en_pause(p.id, u.email::text)
                then u.email::text end as email,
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
     and not public.email_en_pause(p.id, u.email::text)
     and not exists (
       select 1 from public.annonces_nouveautes a
        where a.campagne = p_campagne and a.user_id = p.id
     )
   order by p.created_at
   limit p_limit;
$$;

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
    and not public.email_en_pause(p.id, u.email::text)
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
    and not public.email_en_pause(p.id, u.email::text)
    and not exists (
      select 1 from public.annonces_resultat a
      where a.campagne_id = c.id and a.user_id = p.id
    )
  order by p.created_at
  limit p_limit;
$$;

create or replace function public.relances_a_envoyer(p_limit int default 100)
returns table (user_id uuid, email text, ville text, en_attente int)
language sql
stable
security definer
set search_path = public
as $$
  with serie as (
    select h.user_id, count(*)::int as non_lues
      from public.user_anecdote_history h
     where h.read_at is null
       and h.sent_at > coalesce(
             (select max(h2.sent_at) from public.user_anecdote_history h2
               where h2.user_id = h.user_id and h2.read_at is not null),
             '-infinity'::timestamptz
           )
     group by h.user_id
  )
  select p.id, u.email::text, p.city, s.non_lues
    from serie s
    join public.profiles p on p.id = s.user_id
    join auth.users u on u.id = p.id
   where s.non_lues between 5 and 9
     and u.email is not null
     and p.city is not null
     and p.relances_email
     and not public.email_en_pause(p.id, u.email::text)
     and public.peut_relancer(p.id, now())
     and (
       p.relance_retard_at is null
       or exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = p.id and h.read_at > p.relance_retard_at
       )
     )
   order by s.non_lues desc
   limit greatest(p_limit, 1);
$$;
