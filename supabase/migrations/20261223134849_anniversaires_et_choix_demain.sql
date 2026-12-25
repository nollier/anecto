-- « C'était un 24 décembre » et « Demain, tu préfères » : deux façons de
-- choisir l'anecdote du jour autrement qu'au hasard.
--
-- 1. Une histoire dont la date tombe aujourd'hui est servie aujourd'hui.
-- 2. Après sa lecture, le lecteur choisit entre deux histoires pour demain.
--
-- Ordre de service, dans la ville du lecteur : l'histoire choisie la veille ;
-- puis, monument trop récent mis à part, l'anniversaire du jour ; puis les
-- moins servies, au hasard. Une histoire dont l'anniversaire arrive dans les
-- 30 jours passe en dernier, pour être encore neuve ce jour-là.

-- 1. La date de l'événement ------------------------------------------------
--
-- Texte et non `date` : avant 1582, un 29 février julien peut ne pas exister
-- dans le calendrier de Postgres.
alter table public.anecdotes add column if not exists date_evenement text;

alter table public.anecdotes drop constraint if exists anecdotes_date_evenement_format;
alter table public.anecdotes
  add constraint anecdotes_date_evenement_format
  check (date_evenement ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');

comment on column public.anecdotes.date_evenement is
  'Jour de l''événement au cœur de l''histoire (AAAA-MM-JJ). Lu dans l''accroche, ou posé après relecture. Nul : pas de date sûre.';

-- La date complète que porte l'accroche. L'accroche dit le cœur de l'histoire :
-- sa date est donc la bonne, alors que le texte en cite souvent plusieurs
-- (naissance, classement, démolition). « Depuis le », « avant le » et les
-- périodes (« du 3 au 5 mars ») ne désignent pas un jour : ignorés.
create or replace function public.date_dans_accroche(p_accroche text)
returns text
language sql
immutable
set search_path = public
as $$
  select lpad(m[3], 4, '0') || '-'
         || lpad(array_position(array['janvier','février','mars','avril','mai','juin','juillet',
                                      'août','septembre','octobre','novembre','décembre'],
                                lower(m[2]))::text, 2, '0') || '-'
         || lpad(regexp_replace(m[1], 'er$', '', 'i'), 2, '0')
    from regexp_match(
           p_accroche,
           '(?i)(?<!depuis )(?<!avant )(?<!après )(?<!dès )(?<![[:alpha:]])(?:le|du) '
           || '(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) )?'
           || '(1er|[12][0-9]|3[01]|[1-9]) '
           || '(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) '
           || '([0-9]{3,4})(?![0-9])'
         ) as m
   where m is not null;
$$;

create or replace function public.poser_date_evenement()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.date_evenement := coalesce(new.date_evenement, public.date_dans_accroche(new.hook));
  elsif new.hook is distinct from old.hook
    and new.date_evenement is not distinct from old.date_evenement
    and old.date_evenement is not distinct from public.date_dans_accroche(old.hook) then
    -- L'accroche change : la date qu'on en avait tirée aussi. Une date posée
    -- à la relecture reste.
    new.date_evenement := public.date_dans_accroche(new.hook);
  end if;
  return new;
end;
$$;

drop trigger if exists anecdotes_date_evenement on public.anecdotes;
create trigger anecdotes_date_evenement
  before insert or update of hook on public.anecdotes
  for each row execute function public.poser_date_evenement();

update public.anecdotes
   set date_evenement = public.date_dans_accroche(hook)
 where date_evenement is null and public.date_dans_accroche(hook) is not null;

-- Bordeaux, relu une par une le 23 décembre : l'accroche n'y donne presque
-- jamais la date. Seulement le jour où se passe l'histoire, jamais celui d'une
-- inscription aux monuments historiques. La date doit figurer dans le texte.
update public.anecdotes a
   set date_evenement = v.jour
  from (values
    ('68849a65-c627-4290-a619-17f8cb342b38'::uuid, '1853-09-02', '2 septembre 1853'),
    ('f152a864-0747-411d-b97c-33a92e4560a5'::uuid, '1826-07-11', '11 juillet 1826'),
    ('e1aabfa4-9f44-4c7d-bfb5-b216216c5c73'::uuid, '1800-07-04', '4 juillet 1800'),
    ('96b2991f-7bd5-4ac7-914f-e2759fe11cc4'::uuid, '1890-08-02', '2 août 1890'),
    ('35e5929a-7daf-470a-8ead-6f145470286d'::uuid, '1940-06-24', '24 juin 1940'),
    ('dc4ed862-a990-4cf6-ac97-26172e0454cb'::uuid, '1390-12-24', '24 décembre 1390'),
    ('191d3719-c2fd-42e0-b436-2cd11933edc2'::uuid, '1866-10-16', '16 octobre 1866'),
    ('2e00afd4-732f-4d70-a11e-d691ab472bba'::uuid, '1788-02-26', '26 février 1788'),
    ('f4f84636-c140-4ad0-a679-0f8e18bf3d23'::uuid, '1732-04-27', '27 avril 1732'),
    ('0671becf-534d-4c43-8b6d-656b7e16e394'::uuid, '1885-10-11', '11 octobre 1885'),
    ('d73dc82b-4d83-42ff-ae19-6ed625f3deab'::uuid, '1724-12-29', '29 décembre 1724'),
    ('7acd5cd1-9308-4e60-9b19-f828cb3c8c73'::uuid, '1519-11-26', '26 novembre 1519'),
    ('ddef7368-567a-435a-bd9f-1403a289355a'::uuid, '1780-04-07', '7 avril 1780'),
    ('0d47dd92-fae6-4d2d-9860-da2bed9413d5'::uuid, '1917-11-04', '4 novembre 1917'),
    ('ca4e72f5-275e-4569-9215-a8a743ed1ea0'::uuid, '1805-09-14', '14 septembre 1805'),
    ('c0c14594-7f6f-4919-bf43-67d3e60ad531'::uuid, '1137-07-25', '25 juillet 1137'),
    ('263eeb39-a2fb-4e8d-84d2-f4417b5b5e18'::uuid, '1761-11-04', '4 novembre 1761'),
    ('61574fd0-7032-4b4e-9a9c-c9d4a8782239'::uuid, '1758-08-14', '14 août 1758'),
    ('2b0b8933-51df-4930-a07b-6f84f191d88b'::uuid, '1945-10-14', '14 octobre 1945'),
    ('ef6e14ca-492e-4cc7-8c31-ca7d808f6de6'::uuid, '1865-01-01', '1er janvier 1865'),
    ('eb6e78a9-7eb1-4740-a7a0-dd2a7685714c'::uuid, '1940-08-26', '26 août 1940'),
    ('12d3537e-f75f-4121-ab3a-846e9b82404f'::uuid, '1933-12-12', '12 décembre 1933'),
    ('10d4e4b9-ae8f-4039-9693-154aca95e2b4'::uuid, '1867-07-27', '27 juillet 1867'),
    ('9dc9fb24-8786-48a8-bade-542ce09ffb70'::uuid, '1896-07-10', '10 juillet 1896')
  ) as v (id, jour, texte)
 where a.id = v.id
   and a.date_evenement is null
   and position(v.texte in a.body) > 0;

-- Les années écoulées si c'est l'anniversaire, sinon null. Au moins 50 ans :
-- en dessous, l'histoire peut toucher des personnes vivantes.
create or replace function public.anniversaire_ans(p_date text, p_jour date)
returns int
language sql
stable
set search_path = public
as $$
  select case
           when substr(p_date, 6) = to_char(p_jour, 'MM-DD')
             and extract(year from p_jour)::int - substr(p_date, 1, 4)::int >= 50
             then extract(year from p_jour)::int - substr(p_date, 1, 4)::int
         end;
$$;

-- 0 : c'est aujourd'hui. 2 : c'est dans les 30 jours, on la garde. 1 : le reste.
create or replace function public.rang_anniversaire(p_date text, p_jour date)
returns int
language sql
stable
set search_path = public
as $$
  select case
           when p_date is null then 1
           when public.anniversaire_ans(p_date, p_jour) is not null then 0
           when exists (
             select 1 from generate_series(1, 30) as n
              where public.anniversaire_ans(p_date, p_jour + n) is not null
           ) then 2
           else 1
         end;
$$;

revoke all on function public.date_dans_accroche(text) from public, anon, authenticated;
revoke all on function public.poser_date_evenement() from public, anon, authenticated;
revoke all on function public.anniversaire_ans(text, date) from public, anon, authenticated;
revoke all on function public.rang_anniversaire(text, date) from public, anon, authenticated;

-- 2. Le choix du lendemain ---------------------------------------------------
--
-- Les deux propositions sont gardées : rouvrir l'app montre les mêmes. La
-- table sert aussi de mesure : une ligne par lecteur et par jour proposé,
-- `choisie` remplie s'il a choisi.
create table if not exists public.choix_demain (
  user_id uuid not null references auth.users (id) on delete cascade,
  jour date not null,
  propositions uuid[] not null check (cardinality(propositions) = 2),
  choisie uuid references public.anecdotes (id) on delete set null,
  propose_at timestamptz not null default now(),
  choisi_at timestamptz,
  primary key (user_id, jour),
  constraint choix_demain_parmi_propositions check (choisie is null or choisie = any (propositions))
);

comment on column public.choix_demain.jour is 'Le jour où l''histoire sera servie, dans le fuseau du lecteur.';

-- Aucune politique : l'app passe par les deux fonctions ci-dessous.
alter table public.choix_demain enable row level security;
revoke all on table public.choix_demain from public, anon, authenticated;
grant select on table public.choix_demain to service_role;

-- Deux histoires neuves de la ville du lecteur, sur deux lieux différents.
-- Null s'il en reste moins de deux. Une histoire à question est proposée par
-- sa question : son titre pourrait donner la réponse.
create or replace function public.proposer_demain()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
  v_demain date;
  v_choix public.choix_demain;
  v_premiere public.anecdotes;
  v_seconde public.anecdotes;
begin
  if v_user is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  -- Même verrou que l'anecdote du jour : deux ouvertures simultanées ne
  -- tirent pas deux paires.
  perform pg_advisory_xact_lock(hashtext(v_user::text));

  select * into v_profile from public.profiles where id = v_user;
  if not found or coalesce(v_profile.city_place_id, v_profile.city) is null then
    return null;
  end if;
  v_demain := (now() at time zone coalesce(v_profile.timezone, 'UTC'))::date + 1;

  select * into v_choix from public.choix_demain where user_id = v_user and jour = v_demain;

  -- Une paire tirée plus tôt ne vaut plus si le lecteur a changé de ville ou
  -- si l'une des deux a été lue ou retirée depuis.
  if found and 2 > (
    select count(*)
      from public.anecdotes a
     where a.id = any (v_choix.propositions)
       and a.status = 'validated'
       and case
             when v_profile.city_place_id is not null
               then a.city_place_id = v_profile.city_place_id
             else a.city = v_profile.city
           end
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = v_user and h.anecdote_id = a.id
       )
  ) then
    delete from public.choix_demain where user_id = v_user and jour = v_demain;
    v_choix := null;
  end if;

  if v_choix.user_id is null then
    select a.* into v_premiere
      from public.anecdotes a
     where a.status = 'validated'
       and case
             when v_profile.city_place_id is not null
               then a.city_place_id = v_profile.city_place_id
             else a.city = v_profile.city
           end
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = v_user and h.anecdote_id = a.id
       )
     order by public.monument_recent(v_user, a.city_place_id, a.monument, v_demain),
              public.rang_anniversaire(a.date_evenement, v_demain),
              a.reuse_count, random()
     limit 1;

    select a.* into v_seconde
      from public.anecdotes a
     where a.status = 'validated'
       and a.id <> v_premiere.id
       and (a.monument is null or a.monument is distinct from v_premiere.monument)
       and case
             when v_profile.city_place_id is not null
               then a.city_place_id = v_profile.city_place_id
             else a.city = v_profile.city
           end
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = v_user and h.anecdote_id = a.id
       )
     order by public.monument_recent(v_user, a.city_place_id, a.monument, v_demain),
              public.rang_anniversaire(a.date_evenement, v_demain),
              a.reuse_count, random()
     limit 1;

    if v_premiere.id is null or v_seconde.id is null then
      return null;
    end if;

    insert into public.choix_demain (user_id, jour, propositions)
    values (v_user, v_demain, array[v_premiere.id, v_seconde.id])
    returning * into v_choix;
  end if;

  return jsonb_build_object(
    'jour', v_choix.jour,
    'choisie', v_choix.choisie,
    'propositions', (
      select jsonb_agg(
               jsonb_build_object(
                 'id', a.id,
                 'texte', coalesce(a.quiz_affirmation, a.title),
                 'quiz', a.quiz_affirmation is not null,
                 'anniversaire', public.anniversaire_ans(a.date_evenement, v_demain)
               )
               order by p.rang
             )
        from unnest(v_choix.propositions) with ordinality as p (id, rang)
        join public.anecdotes a on a.id = p.id
    )
  );
end;
$$;

-- Vrai si le choix est enregistré. On peut changer d'avis tant que le jour
-- n'est pas passé ; une fois l'histoire servie, le choix ne change plus rien.
create or replace function public.choisir_demain(p_jour date, p_anecdote_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  update public.choix_demain c
     set choisie = p_anecdote_id, choisi_at = now()
    from public.profiles p
   where p.id = auth.uid()
     and c.user_id = p.id
     and c.jour = p_jour
     and c.jour >= (now() at time zone coalesce(p.timezone, 'UTC'))::date
     and p_anecdote_id = any (c.propositions);
  return found;
end;
$$;

revoke all on function public.proposer_demain() from public, anon;
revoke all on function public.choisir_demain(date, uuid) from public, anon;
grant execute on function public.proposer_demain() to authenticated;
grant execute on function public.choisir_demain(date, uuid) to authenticated;

-- 3. L'anecdote du jour ------------------------------------------------------

create or replace function public.get_daily_anecdote_for(p_user uuid)
returns public.anecdotes
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_profile public.profiles;
  v_today date;
  v_anecdote public.anecdotes;
begin
  if p_user is null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user::text));

  select * into v_profile from public.profiles where id = p_user;
  if not found or coalesce(v_profile.city_place_id, v_profile.city) is null then
    return null;
  end if;

  v_today := (now() at time zone coalesce(v_profile.timezone, 'UTC'))::date;

  select a.* into v_anecdote
    from public.user_anecdote_history h
    join public.anecdotes a on a.id = h.anecdote_id
   where h.user_id = p_user
     and h.sent_on = v_today
     and not h.ville2
     and (
       case
         when v_profile.city_place_id is not null
           then a.city_place_id = v_profile.city_place_id
         else a.city = v_profile.city
       end
       or (
         coalesce(v_profile.villes_voisines, false)
         and a.city_place_id in (
           select v.voisin_place_id from public.villes_voisines v
            where v.place_id = v_profile.city_place_id
         )
       )
     )
   order by h.sent_at desc
   limit 1;

  if found then
    return v_anecdote;
  end if;

  -- L'histoire choisie la veille passe avant tout. Elle n'est plus servie si
  -- le lecteur a changé de ville ou l'a lue entre-temps.
  select a.* into v_anecdote
    from public.choix_demain c
    join public.anecdotes a on a.id = c.choisie
   where c.user_id = p_user
     and c.jour = v_today
     and a.status = 'validated'
     and case
           when v_profile.city_place_id is not null
             then a.city_place_id = v_profile.city_place_id
           else a.city = v_profile.city
         end
     and not exists (
       select 1 from public.user_anecdote_history h
        where h.user_id = p_user and h.anecdote_id = a.id
     );

  if v_anecdote.id is null then
    select a.* into v_anecdote
      from public.anecdotes a
     where a.status = 'validated'
       and case
             when v_profile.city_place_id is not null
               then a.city_place_id = v_profile.city_place_id
             else a.city = v_profile.city
           end
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = p_user and h.anecdote_id = a.id
       )
     order by public.monument_recent(p_user, a.city_place_id, a.monument, v_today),
              public.rang_anniversaire(a.date_evenement, v_today),
              a.reuse_count, random()
     limit 1;
  end if;

  if v_anecdote.id is null and coalesce(v_profile.villes_voisines, false) and v_profile.city_place_id is not null then
    select a.* into v_anecdote
      from public.villes_voisines v
      join public.anecdotes a on a.city_place_id = v.voisin_place_id
     where v.place_id = v_profile.city_place_id
       and a.status = 'validated'
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = p_user and h.anecdote_id = a.id
       )
     order by v.rang,
              public.monument_recent(p_user, a.city_place_id, a.monument, v_today),
              a.reuse_count, random()
     limit 1;
  end if;

  if v_anecdote.id is null then
    return null;
  end if;

  insert into public.user_anecdote_history (user_id, anecdote_id, sent_on)
  values (p_user, v_anecdote.id, v_today)
  on conflict (user_id, anecdote_id) do nothing;

  update public.anecdotes set reuse_count = reuse_count + 1 where id = v_anecdote.id;
  v_anecdote.reuse_count := v_anecdote.reuse_count + 1;
  return v_anecdote;
end;
$function$;

-- La deuxième ville suit la même règle d'anniversaire, sans choix.
create or replace function public.get_anecdote_ville2_for(p_user uuid)
returns public.anecdotes
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_profile public.profiles;
  v_today date;
  v_anecdote public.anecdotes;
begin
  if p_user is null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user::text));

  select * into v_profile from public.profiles where id = p_user;
  if not found or v_profile.ville2_place_id is null then
    return null;
  end if;

  v_today := (now() at time zone coalesce(v_profile.timezone, 'UTC'))::date;

  select a.* into v_anecdote
    from public.user_anecdote_history h
    join public.anecdotes a on a.id = h.anecdote_id
   where h.user_id = p_user
     and h.sent_on = v_today
     and h.ville2
     and a.city_place_id = v_profile.ville2_place_id
   order by h.sent_at desc
   limit 1;

  if found then
    return v_anecdote;
  end if;

  select a.* into v_anecdote
    from public.anecdotes a
   where a.status = 'validated'
     and a.city_place_id = v_profile.ville2_place_id
     and not exists (
       select 1 from public.user_anecdote_history h
        where h.user_id = p_user and h.anecdote_id = a.id
     )
   order by public.monument_recent(p_user, a.city_place_id, a.monument, v_today),
            public.rang_anniversaire(a.date_evenement, v_today),
            a.reuse_count, random()
   limit 1;

  if v_anecdote.id is null then
    return null;
  end if;

  insert into public.user_anecdote_history (user_id, anecdote_id, sent_on, ville2)
  values (p_user, v_anecdote.id, v_today, true)
  on conflict (user_id, anecdote_id) do nothing;

  update public.anecdotes set reuse_count = reuse_count + 1 where id = v_anecdote.id;
  v_anecdote.reuse_count := v_anecdote.reuse_count + 1;
  return v_anecdote;
end;
$function$;

-- L'app reçoit en plus `anniversaire` : les années écoulées, ou null.
create or replace function public.get_daily_anecdote()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_anecdote public.anecdotes;
  v_image jsonb;
  v_jour date;
begin
  if auth.uid() is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  v_anecdote := public.get_daily_anecdote_for(auth.uid());
  if v_anecdote is null or v_anecdote.id is null then
    return null;
  end if;

  select jsonb_build_object(
           'url', i.url,
           'largeur', i.largeur,
           'hauteur', i.hauteur,
           'auteur', i.auteur,
           'licence', i.licence,
           'url_source', i.url_source,
           'texte_alternatif', i.texte_alternatif,
           'statut', i.statut,
           'legende', i.legende,
           'type_vue', i.type_vue
         )
    into v_image
    from public.anecdote_images i
   where i.anecdote_id = v_anecdote.id
     and i.statut = 'publiee'
     and (i.apercu_pour is null or i.apercu_pour = auth.uid());

  select (now() at time zone coalesce(p.timezone, 'UTC'))::date into v_jour
    from public.profiles p where p.id = auth.uid();

  return to_jsonb(v_anecdote) || jsonb_build_object(
    'image', v_image,
    'anniversaire', public.anniversaire_ans(v_anecdote.date_evenement, v_jour)
  );
end;
$function$;
