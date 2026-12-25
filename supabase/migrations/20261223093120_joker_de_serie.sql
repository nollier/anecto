-- Le joker de série : un jour manqué par semaine ne casse plus la série.
--
-- Une grande part des séries se rompt pour un seul jour, et repartir de zéro
-- après deux semaines d'assiduité décourage plus qu'il ne motive.
--
-- Rien de nouveau n'est stocké : comme la série, le joker se déduit des jours
-- lus. Un trou d'un seul jour entre deux lectures est pardonné si le joker
-- précédent couvre un jour vieux d'au moins sept jours. Le jour pardonné relie
-- la série, il ne l'allonge pas : « 12 jours » reste douze jours lus.
--
-- La règle vaut pour tout l'historique. Personne n'y perd : une série ou un
-- record ne peut qu'augmenter.

-- 1. Le calcul, isolé pour être testé sans compte ni lecture.
--
-- Une boucle plutôt que des îlots : le droit au joker dépend du joker
-- précédent, donc de l'ordre des jours.
create or replace function public.calculer_serie(p_jours date[], p_aujourdhui date)
returns table (
  serie int,
  record int,
  joker_disponible boolean,
  joker_jour date,
  joker_retour date,
  joker_en_jeu boolean
)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_jour date;
  v_precedent date;
  v_longueur int := 0;
  v_record int := 0;
  v_dernier_joker date;  -- toutes séries confondues : c'est lui qui recharge
  v_joker_serie date;    -- dans la série en cours seulement
  v_prochain date;       -- le prochain jour qui peut encore être manqué
begin
  for v_jour in
    select distinct u.j from unnest(p_jours) as u(j) where u.j is not null order by u.j
  loop
    if v_precedent is null then
      v_longueur := 1;
    elsif v_jour = v_precedent + 1 then
      v_longueur := v_longueur + 1;
    elsif v_jour = v_precedent + 2
      and (v_dernier_joker is null or v_precedent + 1 - v_dernier_joker >= 7) then
      v_longueur := v_longueur + 1;
      v_dernier_joker := v_precedent + 1;
      v_joker_serie := v_dernier_joker;
    else
      v_longueur := 1;
      v_joker_serie := null;
    end if;
    v_record := greatest(v_record, v_longueur);
    v_precedent := v_jour;
  end loop;

  -- Lu hier ou aujourd'hui : vivante. Lu avant-hier seulement : encore
  -- sauvable aujourd'hui, si le joker peut couvrir la journée d'hier.
  joker_en_jeu := coalesce(
    v_precedent = p_aujourdhui - 2
      and (v_dernier_joker is null or p_aujourdhui - 1 - v_dernier_joker >= 7),
    false
  );
  serie := case
             when v_precedent >= p_aujourdhui - 1 or joker_en_jeu then v_longueur
             else 0
           end;
  record := v_record;

  v_prochain := case when v_precedent >= p_aujourdhui then p_aujourdhui + 1 else p_aujourdhui end;
  joker_disponible := v_dernier_joker is null or v_prochain - v_dernier_joker >= 7;
  joker_retour := case when joker_disponible then null else v_dernier_joker + 7 end;
  joker_jour := case when serie > 0 then v_joker_serie end;

  return next;
end;
$$;

comment on function public.calculer_serie(date[], date) is
  'Série de jours lus, avec un jour manqué pardonné par période de sept jours. joker_jour : dernier jour pardonné de la série en cours. joker_retour : premier jour de nouveau couvert. joker_en_jeu : hier est manqué, lire aujourd''hui sauve la série.';

revoke all on function public.calculer_serie(date[], date) from public, anon, authenticated;

-- 2. Les statistiques : quatre colonnes de plus, le reste inchangé.
--
-- Les versions de l'app déjà installées ignorent les colonnes en plus.
drop function if exists public.mes_statistiques();

create function public.mes_statistiques()
returns table (
  serie int,
  record int,
  total_lues int,
  ville text,
  lues_ville int,
  total_ville int,
  non_lues int,
  rattrapees int,
  joker_disponible boolean,
  joker_jour date,
  joker_retour date,
  joker_en_jeu boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
  v_today date;
  v_tz text;
begin
  if v_user is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  select * into v_profile from public.profiles where id = v_user;

  -- « Le jour même » se juge dans le fuseau du profil, pas en UTC.
  v_tz := coalesce(v_profile.timezone, 'UTC');
  v_today := (now() at time zone v_tz)::date;

  return query
  with vus as (
    select h.anecdote_id,
           h.sent_on,
           h.read_at,
           (h.read_at at time zone v_tz)::date as lu_le
      from public.user_anecdote_history h
     where h.user_id = v_user and h.sent_on is not null
  ),
  -- Seule une lecture faite le jour de l'envoi prolonge la série : rattraper
  -- une anecdote complète le carnet, il ne répare pas le jour manqué.
  s as (
    select c.*
      from public.calculer_serie(
             array(select v.sent_on from vus v where v.lu_le = v.sent_on),
             v_today
           ) c
  ),
  lues as (
    select v.anecdote_id, a.city_place_id, a.city
      from vus v
      join public.anecdotes a on a.id = v.anecdote_id
     where v.read_at is not null
  )
  select
    s.serie,
    s.record,
    (select count(distinct l.anecdote_id)::int from lues l),
    v_profile.city,
    (select count(distinct l.anecdote_id)::int
       from lues l
      where case
              when v_profile.city_place_id is not null
                then l.city_place_id = v_profile.city_place_id
              else l.city = v_profile.city
            end),
    (select count(*)::int
       from public.anecdotes a
      where a.status = 'validated'
        and case
              when v_profile.city_place_id is not null
                then a.city_place_id = v_profile.city_place_id
              else a.city = v_profile.city
            end),
    -- Le retard, journée en cours exclue.
    (select count(*)::int
       from vus v
      where v.read_at is null and v.sent_on < v_today),
    (select count(*)::int
       from vus v
      where v.read_at is not null and v.lu_le > v.sent_on),
    s.joker_disponible,
    s.joker_jour,
    s.joker_retour,
    s.joker_en_jeu
  from s;
end;
$$;

revoke execute on function public.mes_statistiques() from public, anon;
grant execute on function public.mes_statistiques() to authenticated;
