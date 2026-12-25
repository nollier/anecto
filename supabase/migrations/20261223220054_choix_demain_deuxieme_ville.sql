-- « Demain, tu préfères laquelle ? », aussi pour la deuxième ville.
--
-- Une table à part, pas une colonne de plus dans `choix_demain` : l'envoi des
-- notifications y lit une seule ligne par lecteur et par jour, et la deuxième
-- ville n'a pas de notification. Rien ne change pour la ville principale.

create table if not exists public.choix_demain_ville2 (
  user_id uuid not null references auth.users (id) on delete cascade,
  jour date not null,
  propositions uuid[] not null check (cardinality(propositions) = 2),
  choisie uuid references public.anecdotes (id) on delete set null,
  propose_at timestamptz not null default now(),
  choisi_at timestamptz,
  primary key (user_id, jour),
  constraint choix_demain_ville2_parmi_propositions check (choisie is null or choisie = any (propositions))
);

comment on table public.choix_demain_ville2 is
  'Comme choix_demain, pour l''histoire de la deuxième ville.';

-- Aucune politique : l'app passe par les deux fonctions ci-dessous.
alter table public.choix_demain_ville2 enable row level security;
revoke all on table public.choix_demain_ville2 from public, anon, authenticated;
grant select on table public.choix_demain_ville2 to service_role;

-- Mêmes règles et même réponse que proposer_demain().
create or replace function public.proposer_demain_ville2()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
  v_demain date;
  v_choix public.choix_demain_ville2;
  v_premiere public.anecdotes;
  v_seconde public.anecdotes;
begin
  if v_user is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user::text));

  select * into v_profile from public.profiles where id = v_user;
  if not found or v_profile.ville2_place_id is null then
    return null;
  end if;
  v_demain := (now() at time zone coalesce(v_profile.timezone, 'UTC'))::date + 1;

  select * into v_choix from public.choix_demain_ville2 where user_id = v_user and jour = v_demain;

  -- Une paire tirée plus tôt ne vaut plus si le lecteur a changé de deuxième
  -- ville ou si l'une des deux a été lue ou retirée depuis.
  if found and 2 > (
    select count(*)
      from public.anecdotes a
     where a.id = any (v_choix.propositions)
       and a.status = 'validated'
       and a.city_place_id = v_profile.ville2_place_id
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = v_user and h.anecdote_id = a.id
       )
  ) then
    delete from public.choix_demain_ville2 where user_id = v_user and jour = v_demain;
    v_choix := null;
  end if;

  if v_choix.user_id is null then
    select a.* into v_premiere
      from public.anecdotes a
     where a.status = 'validated'
       and a.city_place_id = v_profile.ville2_place_id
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
       and a.city_place_id = v_profile.ville2_place_id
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

    insert into public.choix_demain_ville2 (user_id, jour, propositions)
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

-- Vrai si le choix est enregistré, comme choisir_demain().
create or replace function public.choisir_demain_ville2(p_jour date, p_anecdote_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  update public.choix_demain_ville2 c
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

revoke all on function public.proposer_demain_ville2() from public, anon;
revoke all on function public.choisir_demain_ville2(date, uuid) from public, anon;
grant execute on function public.proposer_demain_ville2() to authenticated;
grant execute on function public.choisir_demain_ville2(date, uuid) to authenticated;

-- L'histoire choisie la veille passe d'abord ; sinon, la règle habituelle.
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
    from public.choix_demain_ville2 c
    join public.anecdotes a on a.id = c.choisie
   where c.user_id = p_user
     and c.jour = v_today
     and a.status = 'validated'
     and a.city_place_id = v_profile.ville2_place_id
     and not exists (
       select 1 from public.user_anecdote_history h
        where h.user_id = p_user and h.anecdote_id = a.id
     );

  if v_anecdote.id is null then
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
  end if;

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
