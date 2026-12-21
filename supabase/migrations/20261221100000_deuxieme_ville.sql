-- Suivre 2 villes (gagnant du vote n°2) : une anecdote de sa ville, et une
-- d'une deuxième ville choisie dans le catalogue.
--
-- La deuxième ville est facultative. Elle ne reçoit pas de push : la
-- notification du soir reste celle de la ville principale, l'anecdote de la
-- deuxième ville attend sur l'accueil.
--
-- `user_anecdote_history.ville2` dit dans quelle case une anecdote a été
-- servie : sans lui, si la deuxième ville est aussi une voisine de la
-- première, l'accueil pourrait reprendre l'anecdote de la deuxième ville
-- comme anecdote du jour.

alter table public.profiles
  add column if not exists ville2 text,
  add column if not exists ville2_place_id text;

alter table public.profiles drop constraint if exists profiles_ville2_distincte;
alter table public.profiles
  add constraint profiles_ville2_distincte
  check (ville2_place_id is null or ville2_place_id is distinct from city_place_id);

comment on column public.profiles.ville2_place_id is
  'Deuxième ville suivie (facultative), toujours prise dans villes_couvertes. Pas de push pour elle.';

alter table public.user_anecdote_history
  add column if not exists ville2 boolean not null default false;

-- 1. L'anecdote du jour de la ville principale ignore la case ville2.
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
            a.reuse_count, random()
   limit 1;

  if not found and coalesce(v_profile.villes_voisines, false) and v_profile.city_place_id is not null then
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

-- 2. L'anecdote du jour de la deuxième ville. Même rotation, sans voisines.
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

revoke all on function public.get_anecdote_ville2_for(uuid) from public, anon, authenticated;

-- 3. Appelée par l'app, avec la photo publiée comme get_daily_anecdote.
create or replace function public.get_anecdote_ville2()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_anecdote public.anecdotes;
  v_image jsonb;
begin
  if auth.uid() is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  v_anecdote := public.get_anecdote_ville2_for(auth.uid());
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

  return to_jsonb(v_anecdote) || jsonb_build_object('image', v_image);
end;
$function$;

revoke all on function public.get_anecdote_ville2() from public, anon;
grant execute on function public.get_anecdote_ville2() to authenticated;
