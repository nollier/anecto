-- Vérification après déploiement. Lecture seule : aucun insert, update, delete.
-- À lancer dans le SQL editor, une fois la migration appliquée.
--
-- Ce qu'on veut voir :
--   1. les trois crons, avec le complément à 11 h 40, 15 h 40 et 18 h 40 Paris (hiver) ;
--   2. chaque déclenchement ouvert, avec ses validées depuis l'ouverture ;
--   3. aucun déclenchement « atteint » sous la cible ;
--   4. les plafonds journalisés (statut abandonne) ;
--   5. rien au-delà de 3 tentatives ou 30 anecdotes demandées.

-- 1. Crons.
select jobname, schedule, command
  from cron.job
 where jobname in (
   'anecto-reassort-stock-bas',
   'anecto-reassort-voisines',
   'anecto-reassort-completer'
 )
 order by jobname;

-- 2. Déclenchements ouverts. brouillons > 0 ou sujets_ouverts > 0 : le
-- complément attend, c'est normal. validees >= 10 avec statut ouvert :
-- le prochain passage de completer_declenchements doit fermer en « atteint ».
select d.city,
       d.origine,
       d.statut,
       d.tentatives,
       d.demandees,
       d.cible,
       d.created_at,
       d.lance_at,
       d.motif,
       (select count(*)::int
          from public.anecdotes a
         where a.city_place_id = d.city_place_id
           and a.status = 'validated'
           and a.created_at >= d.created_at) as validees,
       (select count(*)::int
          from public.anecdotes a
         where a.city_place_id = d.city_place_id
           and a.status = 'draft'
           and not a.a_relire) as brouillons,
       (select count(*)::int
          from public.anecdotes a
         where a.city_place_id = d.city_place_id
           and a.status = 'draft'
           and a.a_relire) as a_relire,
       (select count(*)::int
          from public.sujets_anecdote s
         where s.city_place_id = d.city_place_id
           and s.statut in ('a_rediger', 'en_cours')) as sujets_ouverts,
       public.generation_en_cours(d.city_place_id, d.created_at, d.lance_at) as en_cours
  from public.declenchements_reassort d
 where d.statut = 'ouvert'
 order by d.created_at;

-- 3. Doit être vide : un déclenchement fermé « atteint » avec moins de 10 validées.
select d.city, d.origine, d.ferme_at, d.cible,
       (select count(*)::int
          from public.anecdotes a
         where a.city_place_id = d.city_place_id
           and a.status = 'validated'
           and a.created_at >= d.created_at) as validees
  from public.declenchements_reassort d
 where d.statut = 'atteint'
   and (select count(*)
          from public.anecdotes a
         where a.city_place_id = d.city_place_id
           and a.status = 'validated'
           and a.created_at >= d.created_at) < d.cible;

-- 4. Plafonds des sept derniers jours. C'est le journal d'échec.
select d.city, d.origine, d.ferme_at, d.tentatives, d.demandees, d.motif,
       (select count(*)::int
          from public.anecdotes a
         where a.city_place_id = d.city_place_id
           and a.status = 'validated'
           and a.created_at >= d.created_at) as validees
  from public.declenchements_reassort d
 where d.statut = 'abandonne'
   and d.ferme_at >= now() - interval '7 days'
 order by d.ferme_at desc;

-- 5. Doit être vide : on a dépassé le plafond.
select d.city, d.statut, d.tentatives, d.demandees
  from public.declenchements_reassort d
 where d.tentatives > 3
    or d.demandees > 30;

-- 6. Doit être vide après un passage de completer_declenchements : ouvert,
-- plafond déjà consommé, et plus rien en cours. S'il reste une ligne, le
-- cron de complément n'est pas passé depuis que la génération s'est terminée.
select d.city, d.tentatives, d.demandees, d.lance_at
  from public.declenchements_reassort d
 where d.statut = 'ouvert'
   and (d.tentatives >= 3 or d.demandees >= 30)
   and not public.generation_en_cours(d.city_place_id, d.created_at, d.lance_at);

-- 7. Lecteurs actifs à 3 ou moins, et pourquoi la ville n'a pas (encore) de
-- déclenchement ouvert. Une ligne ici n'est un trou que si bloqueur est vide
-- et qu'il n'y a pas d'abandon récent : le cron de 6 h doit alors la prendre.
select p.city,
       p.city_place_id,
       (select count(*)::int
          from public.anecdotes a
         where a.status = 'validated'
           and a.city_place_id = p.city_place_id
           and not exists (
             select 1 from public.user_anecdote_history h
              where h.user_id = p.id and h.anecdote_id = a.id
           )) as restantes,
       (select d.statut
          from public.declenchements_reassort d
         where d.city_place_id = p.city_place_id
         order by d.created_at desc
         limit 1) as dernier_declenchement,
       case
         when exists (
           select 1 from public.declenchements_reassort d
            where d.city_place_id = p.city_place_id and d.statut = 'ouvert'
         ) then 'ouvert'
         when exists (
           select 1 from public.declenchements_reassort d
            where d.city_place_id = p.city_place_id
              and d.statut = 'abandonne'
              and d.ferme_at > now() - interval '7 days'
         ) then 'plafond, pause 7 jours'
         when exists (
           select 1 from public.anecdotes a
            where a.city_place_id = p.city_place_id
              and a.status = 'draft'
              and not a.a_relire
         ) then 'brouillons'
         when exists (
           select 1 from public.sujets_anecdote s
            where s.city_place_id = p.city_place_id
              and s.statut in ('a_rediger', 'en_cours')
         ) then 'sujets en cours'
         when public.ville_epuisee(p.city_place_id) then 'épuisée'
         else 'sera prise au prochain cron de 6 h'
       end as situation
  from public.profiles p
 where p.city_place_id is not null
   and public.lecteur_actif(p.id)
   and (select count(*)
          from public.anecdotes a
         where a.status = 'validated'
           and a.city_place_id = p.city_place_id
           and not exists (
             select 1 from public.user_anecdote_history h
              where h.user_id = p.id and h.anecdote_id = a.id
           )) <= 3
 order by p.city;
