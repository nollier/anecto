-- « Ton année » et « 6 lecteurs sur 10 se sont trompés ».
--
-- Rien n'est stocké : les deux se déduisent des lectures et des réponses.

-- 1. Le bilan de l'année du lecteur. Une seule ligne, à zéro s'il n'a rien lu.
create or replace function public.mon_bilan(p_annee int)
returns table (
  annee int,
  lues int,
  jours int,
  ville text,
  villes int,
  record int,
  quiz_repondus int,
  quiz_bonnes int,
  adorees int
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_tz text;
begin
  if v_user is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;
  if p_annee is null or p_annee not between 2000 and 2100 then
    raise exception 'Année invalide';
  end if;

  select coalesce(p.timezone, 'UTC') into v_tz from public.profiles p where p.id = v_user;
  v_tz := coalesce(v_tz, 'UTC');

  return query
  with l as (
    select h.sent_on, (h.read_at at time zone v_tz)::date as lu_le, a.city
      from public.user_anecdote_history h
      join public.anecdotes a on a.id = h.anecdote_id
     where h.user_id = v_user
       and extract(year from h.read_at at time zone v_tz) = p_annee
  )
  select
    p_annee,
    (select count(*)::int from l),
    (select count(distinct l.lu_le)::int from l),
    -- La ville la plus lue : qui a déménagé en décembre garde son année.
    (select l.city from l group by l.city order by count(*) desc, l.city limit 1),
    (select count(distinct l.city)::int from l),
    (select c.record
       from public.calculer_serie(
              array(select l.sent_on from l where l.lu_le = l.sent_on),
              make_date(p_annee, 12, 31)
            ) c),
    (select count(*)::int from public.quiz_reponses q
      where q.user_id = v_user and extract(year from q.repondu_at at time zone v_tz) = p_annee),
    (select count(*)::int from public.quiz_reponses q
      where q.user_id = v_user and q.juste and extract(year from q.repondu_at at time zone v_tz) = p_annee),
    (select count(distinct f.anecdote_id)::int from public.feedback f
      where f.user_id = v_user and f.type = 'adore'
        and extract(year from f.created_at at time zone v_tz) = p_annee);
end;
$$;

revoke all on function public.mon_bilan(int) from public, anon;
grant execute on function public.mon_bilan(int) to authenticated;

-- 2. Le score de tous les lecteurs à une question. Seulement pour qui a déjà
-- répondu : avant, ce serait souffler la réponse. Et seulement à partir de dix
-- réponses : en dessous, le chiffre ne dit rien et désignerait des personnes.
create or replace function public.score_lecteurs_quiz(p_anecdote_id uuid)
returns table (reponses int, justes int)
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int, count(*) filter (where q.juste)::int
    from public.quiz_reponses q
   where q.anecdote_id = p_anecdote_id
     and exists (
       select 1 from public.quiz_reponses m
        where m.anecdote_id = p_anecdote_id and m.user_id = auth.uid()
     )
  having count(*) >= 10;
$$;

revoke all on function public.score_lecteurs_quiz(uuid) from public, anon;
grant execute on function public.score_lecteurs_quiz(uuid) to authenticated;

-- 3. Mesure : bilan ouvert, bilan partagé. Le choix du lendemain se mesure
-- dans `choix_demain`.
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
  'quiz_partage',
  'bilan_ouvert',
  'bilan_partage'
));
