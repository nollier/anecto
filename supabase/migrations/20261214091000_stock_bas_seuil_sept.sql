-- Stock bas : seuil relevé de 3 à 7 anecdotes restantes, et réassort deux
-- fois par jour (05:00 et 16:00 UTC) au lieu d'une.

create or replace function public.villes_en_stock_bas(p_seuil integer default 7, p_limit integer default 6)
returns table(ville text, place_id text, restantes integer)
language sql
stable security definer
set search_path to 'public'
as $function$
  with lecteurs as (
    select p.id, p.city_place_id, p.city,
           (select count(*)
              from public.anecdotes a
             where a.status = 'validated'
               and a.city_place_id = p.city_place_id
               and not exists (
                 select 1 from public.user_anecdote_history h
                  where h.user_id = p.id and h.anecdote_id = a.id
               ))::int as restantes,
           public.lecteur_actif(p.id) as actif,
           exists (
             select 1 from public.user_anecdote_history h
              where h.user_id = p.id and h.read_at > now() - interval '60 days'
           ) as lu_recemment
      from public.profiles p
     where p.city_place_id is not null
  ),
  restants as (
    select l.city_place_id as place_id, l.city as ville, l.restantes
      from lecteurs l
     where l.actif or (l.restantes = 0 and l.lu_recemment)
  ),
  villes as (
    select r.place_id, min(r.ville) as ville, min(r.restantes) as restantes
      from restants r
     group by r.place_id
    having min(r.restantes) <= p_seuil
  )
  select v.ville, v.place_id, v.restantes
    from villes v
    cross join lateral (
      select count(*) filter (where a.status = 'draft' and not a.a_relire)::int as brouillons,
             max(a.created_at) as derniere
        from public.anecdotes a
       where a.city_place_id = v.place_id
    ) stock
   where stock.brouillons = 0
     and (stock.derniere is null or stock.derniere < now() - interval '20 hours')
     and not exists (
       select 1 from public.lots_generation l
        where l.city_place_id = v.place_id
          and l.mode = 'generation'
          and l.created_at > now() - interval '20 hours'
     )
     and not exists (
       select 1 from public.sujets_anecdote s
        where s.city_place_id = v.place_id and s.statut in ('a_rediger', 'en_cours')
     )
     and not exists (
       select 1 from public.declenchements_reassort d
        where d.city_place_id = v.place_id
          and d.statut = 'ouvert'
     )
     and not exists (
       select 1 from public.declenchements_reassort d
        where d.city_place_id = v.place_id
          and d.statut = 'abandonne'
          and d.ferme_at > now() - interval '7 days'
     )
     and not public.ville_epuisee(v.place_id)
   order by v.restantes, v.ville
   limit greatest(p_limit, 1);
$function$;

create or replace function public.reassortir_stock_bas(p_villes integer default 6, p_combien integer default 10)
returns table(ville text, restantes integer, demande integer)
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_ville text;
  v_place text;
  v_restantes int;
  v_demande int;
  v_id uuid;
begin
  -- D'abord ce qui est déjà ouvert (complément ou clôture), ensuite seulement
  -- les villes neuves. Un déclenchement créé ici n'est pas recomplété dans
  -- le même passage : sa génération vient de partir.
  perform public.completer_declenchements();

  v_demande := least(greatest(p_combien, 1), 10);

  for v_ville, v_place, v_restantes in
    select c.ville, c.place_id, c.restantes
      from public.villes_en_stock_bas(7, p_villes) c
  loop
    v_id := null;
    insert into public.declenchements_reassort (
      city, city_place_id, origine, cible, demandees, tentatives, lance_at
    ) values (
      v_ville, v_place, 'stock_bas', 10, v_demande, 1, now()
    )
    on conflict (city_place_id) where statut = 'ouvert' do nothing
    returning id into v_id;

    if v_id is null then
      continue;
    end if;

    perform public.lancer_generation(v_ville, v_place, v_demande);
    ville := v_ville;
    restantes := v_restantes;
    demande := v_demande;
    return next;
  end loop;
end;
$function$;

select cron.alter_job(
  (select jobid from cron.job where jobname = 'anecto-reassort-stock-bas'),
  schedule := '0 5,16 * * *'
);
