-- Dix anecdotes validées par déclenchement, pas dix demandées.
--
-- Un lot de dix rend, après le contrôle qualité, cinq à sept anecdotes
-- validées. Le réassort s'arrêtait là : le lendemain le lecteur en avait
-- souvent plus de trois à lire, la ville sortait de `villes_en_stock_bas`,
-- et le manque n'était jamais comblé.
--
-- Désormais un déclenchement (stock bas ou voisine) reste ouvert jusqu'à
-- dix anecdotes validées créées depuis son ouverture. Le cron du matin et
-- trois passages dans la journée (`completer_declenchements`) relancent le
-- manque. Plafond : trois appels à `generate-anecdote`, ou trente anecdotes
-- demandées, puis on s'arrête et on journalise. Rien n'est généré sans
-- déclenchement, et le seuil d'ouverture reste trois anecdotes non lues.
--
-- On ne demande pas quinze d'un coup. `generate-anecdote` plafonne `count`
-- à 10 (`MAX_COUNT`) : une demande de 15 serait ramenée à 10. Un appel
-- n'écrit de toute façon que ce qui tient dans les 50 premières secondes
-- (limite d'Edge Function 150 s ; le timeout de 300 s de `net.http_post`
-- n'est pas le goulot), le reste passe par `poursuivre`. Et à cinq validées
-- pour dix demandées, quinze n'en donneraient toujours pas dix. Le
-- complément, borné, tient dans le plafond existant de la fonction.
--
-- Une génération en cours (brouillon pas encore en relecture, sujet en
-- attente, lot que `poursuivre` peut encore replanifier, appel parti depuis
-- moins de 90 minutes) bloque le complément. Une anecdote `a_relire`
-- n'attend pas la production : elle ne compte pas comme validée, mais elle
-- ne gèle pas le déclenchement — sinon une relecture humaine empêcherait
-- d'atteindre dix.

-- 1. Le déclenchement.
create table if not exists public.declenchements_reassort (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  city text not null,
  city_place_id text not null,
  origine text not null check (origine in ('stock_bas', 'voisine')),
  cible int not null default 10 check (cible > 0),
  demandees int not null default 0 check (demandees >= 0),
  tentatives int not null default 0 check (tentatives >= 0),
  lance_at timestamptz,
  statut text not null default 'ouvert' check (statut in ('ouvert', 'atteint', 'abandonne')),
  motif text,
  ferme_at timestamptz
);

alter table public.declenchements_reassort enable row level security;
revoke all on public.declenchements_reassort from public, anon, authenticated;

-- Une ville, un déclenchement ouvert. Le complément ne réouvre pas.
create unique index if not exists declenchements_reassort_un_ouvert
  on public.declenchements_reassort (city_place_id)
  where statut = 'ouvert';

create index if not exists declenchements_reassort_abandon
  on public.declenchements_reassort (city_place_id, ferme_at)
  where statut = 'abandonne';

comment on table public.declenchements_reassort is
  'Ouvert quand un lecteur actif a 3 anecdotes non lues ou moins (ou une voisine à produire). Reste ouvert jusqu''à 10 anecdotes validées, ou jusqu''au plafond : 3 tentatives ou 30 anecdotes demandées.';

-- 2. La génération de cette ville est-elle encore en cours ?
create or replace function public.generation_en_cours(
  p_place_id text,
  p_depuis timestamptz,
  p_lance_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    exists (
      select 1 from public.anecdotes a
       where a.city_place_id = p_place_id
         and a.status = 'draft'
         and not a.a_relire
    )
    or exists (
      select 1 from public.sujets_anecdote s
       where s.city_place_id = p_place_id
         and s.statut in ('a_rediger', 'en_cours')
    )
    -- `lots_a_completer` peut encore replanifier ce lot : on le laisse finir
    -- avant d'en ouvrir un autre.
    or exists (
      select 1
        from public.lots_generation l
       where l.city_place_id = p_place_id
         and l.mode = 'generation'
         and l.created_at >= p_depuis
         and l.created_at > now() - interval '3 days'
         and l.planifications between 1 and 2
         and l.city is not null
         and not exists (
           select 1 from public.sujets_anecdote s
            where s.lot_id = l.id
              and s.statut in ('a_rediger', 'en_cours')
         )
         and (
           select count(*)
             from public.sujets_anecdote s
             join public.anecdotes a on a.id = s.anecdote_id
            where s.lot_id = l.id
              and a.status <> 'rejected'
         ) < l.demandees
    )
    or exists (
      select 1
        from public.lots_generation l
       where l.city_place_id = p_place_id
         and l.mode = 'generation'
         and l.created_at >= p_depuis
         and l.planifications = 0
         and l.created_at > now() - interval '3 hours'
    )
    or coalesce(p_lance_at > now() - interval '90 minutes', false),
    false
  );
$$;

revoke execute on function public.generation_en_cours(text, timestamptz, timestamptz)
  from public, anon, authenticated;

create or replace function public.mesure_declenchement(p_id uuid)
returns table (validees int, en_cours boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*)::int
       from public.anecdotes a
      where a.city_place_id = d.city_place_id
        and a.status = 'validated'
        and a.created_at >= d.created_at),
    public.generation_en_cours(d.city_place_id, d.created_at, d.lance_at)
    from public.declenchements_reassort d
   where d.id = p_id;
$$;

revoke execute on function public.mesure_declenchement(uuid) from public, anon, authenticated;

-- 3. La décision, sans appel réseau : ce que les tests exercent.
-- Rendement observé : 5 à 7 validées pour 10 demandées. On demande le double
-- du manque pour viser la cible même à une validée sur deux, sans dépasser
-- 10 (plafond de generate-anecdote) ni le solde de 30.
create or replace function public.decision_reassort(
  p_validees int,
  p_demandees int,
  p_tentatives int,
  p_en_cours boolean,
  p_cible int default 10,
  p_epuisee boolean default false
)
returns table (action text, combien int, motif text)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_manque int;
  v_solde int;
  v_combien int;
begin
  if p_validees >= p_cible then
    return query select 'atteint'::text, 0,
      format('%s anecdotes validées depuis le déclenchement (cible %s).', p_validees, p_cible);
    return;
  end if;

  if coalesce(p_en_cours, false) then
    return query select 'attendre'::text, 0,
      'Génération en cours : brouillons, sujets ou appel encore ouverts.'::text;
    return;
  end if;

  if coalesce(p_epuisee, false) then
    return query select 'abandonner'::text, 0,
      format('Ville épuisée : %s validées sur %s, aucun complément.', p_validees, p_cible);
    return;
  end if;

  if p_tentatives >= 3 or p_demandees >= 30 then
    return query select 'abandonner'::text, 0,
      format(
        'Plafond atteint : %s validées sur %s, %s anecdotes demandées, %s tentatives.',
        p_validees, p_cible, p_demandees, p_tentatives
      );
    return;
  end if;

  v_manque := p_cible - p_validees;
  v_solde := 30 - p_demandees;
  v_combien := least(10, v_solde, greatest(v_manque, v_manque * 2));

  if v_combien < 1 then
    return query select 'abandonner'::text, 0,
      format(
        'Plafond atteint : %s validées sur %s, plus rien à demander (%s/30).',
        p_validees, p_cible, p_demandees
      );
    return;
  end if;

  return query select 'generer'::text, v_combien,
    format('Complément de %s (manque %s, %s déjà validées).', v_combien, v_manque, p_validees);
end;
$$;

revoke execute on function public.decision_reassort(int, int, int, boolean, int, boolean)
  from public, anon, authenticated;

-- 4. L'appel, identique à celui d'hier : count plafonné à 10, timeout 300 s.
create or replace function public.lancer_generation(p_ville text, p_place_id text, p_combien int)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
  v_combien int;
begin
  v_combien := least(greatest(p_combien, 1), 10);

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';

  if v_url is null or v_secret is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret absents de Vault';
  end if;

  return net.http_post(
    url := v_url || '/generate-anecdote',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-anecto-admin-secret', v_secret
    ),
    body := jsonb_build_object(
      'city', p_ville,
      'cityPlaceId', p_place_id,
      'count', v_combien
    ),
    timeout_milliseconds := 300000
  );
end;
$$;

revoke execute on function public.lancer_generation(text, text, int) from public, anon, authenticated;

-- 5. Fermer ou compléter les déclenchements ouverts. Aucune ville neuve.
create or replace function public.completer_declenchements()
returns table (ville text, origine text, action text, validees int, demande int)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.declenchements_reassort%rowtype;
  v_validees int;
  v_en_cours boolean;
  v_action text;
  v_combien int;
  v_motif text;
begin
  for d in
    select *
      from public.declenchements_reassort
     where statut = 'ouvert'
     order by created_at
     for update skip locked
  loop
    select m.validees, m.en_cours
      into v_validees, v_en_cours
      from public.mesure_declenchement(d.id) m;

    select r.action, r.combien, r.motif
      into v_action, v_combien, v_motif
      from public.decision_reassort(
        v_validees,
        d.demandees,
        d.tentatives,
        v_en_cours,
        d.cible,
        public.ville_epuisee(d.city_place_id)
      ) r;

    if v_action = 'atteint' then
      update public.declenchements_reassort
         set statut = 'atteint', motif = v_motif, ferme_at = now()
       where id = d.id;
    elsif v_action = 'abandonner' then
      update public.declenchements_reassort
         set statut = 'abandonne', motif = v_motif, ferme_at = now()
       where id = d.id;
    elsif v_action = 'generer' then
      update public.declenchements_reassort
         set demandees = demandees + v_combien,
             tentatives = tentatives + 1,
             lance_at = now(),
             motif = v_motif
       where id = d.id;
      perform public.lancer_generation(d.city, d.city_place_id, v_combien);
    end if;

    ville := d.city;
    origine := d.origine;
    action := v_action;
    validees := v_validees;
    demande := case when v_action = 'generer' then v_combien else 0 end;
    return next;
  end loop;
end;
$$;

revoke execute on function public.completer_declenchements() from public, anon, authenticated;

-- 6. Stock bas. Le seuil reste 3. Un déclenchement ouvert, ou abandonné
-- depuis moins de sept jours, n'est pas rouvert : le plafond a déjà dit stop.
create or replace function public.villes_en_stock_bas(p_seuil int default 3, p_limit int default 6)
returns table (ville text, place_id text, restantes int)
language sql
stable
security definer
set search_path = public
as $$
  with restants as (
    select p.city_place_id as place_id,
           p.city as ville,
           (select count(*)
              from public.anecdotes a
             where a.status = 'validated'
               and a.city_place_id = p.city_place_id
               and not exists (
                 select 1 from public.user_anecdote_history h
                  where h.user_id = p.id and h.anecdote_id = a.id
               ))::int as restantes
      from public.profiles p
     where p.city_place_id is not null
       and public.lecteur_actif(p.id)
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
$$;

revoke execute on function public.villes_en_stock_bas(int, int) from public, anon, authenticated;

create or replace function public.reassortir_stock_bas(p_villes int default 6, p_combien int default 10)
returns table (ville text, restantes int, demande int)
language plpgsql
security definer
set search_path = public, extensions
as $$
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
      from public.villes_en_stock_bas(3, p_villes) c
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
$$;

revoke execute on function public.reassortir_stock_bas(int, int) from public, anon, authenticated;

-- 7. Voisines : même garantie, même plafond. Le critère d'ouverture ne change
-- pas (lecteur à 3 ou moins dans sa ville, moins de 5 à lire chez la voisine).
create or replace function public.voisines_a_produire(p_limit int default 2)
returns table (ville text, place_id text)
language sql
stable
security definer
set search_path = public
as $$
  with lecteurs as (
    select p.id, p.city_place_id
      from public.profiles p
     where p.villes_voisines
       and p.city_place_id is not null
       and public.lecteur_actif(p.id)
       and (select count(*)
              from public.anecdotes a
             where a.status = 'validated'
               and a.city_place_id = p.city_place_id
               and not exists (
                 select 1 from public.user_anecdote_history h
                  where h.user_id = p.id and h.anecdote_id = a.id
               )) <= 3
  ),
  choix as (
    select distinct on (l.id) v.voisin_place_id, v.voisin_ville, v.rang
      from lecteurs l
      join public.villes_voisines v on v.place_id = l.city_place_id
     where (select count(*)
              from public.anecdotes a
             where a.status = 'validated'
               and a.city_place_id = v.voisin_place_id
               and not exists (
                 select 1 from public.user_anecdote_history h
                  where h.user_id = l.id and h.anecdote_id = a.id
               )) < 5
       and not exists (
             select 1 from public.lots_generation lg
              where lg.city_place_id = v.voisin_place_id
                and lg.mode = 'generation'
                and lg.creees = 0
                and lg.created_at between now() - interval '14 days' and now() - interval '20 hours'
           )
     order by l.id, v.rang
  )
  select min(c.voisin_ville), c.voisin_place_id
    from choix c
   where not exists (
           select 1 from public.lots_generation lg
            where lg.city_place_id = c.voisin_place_id
              and lg.mode = 'generation'
              and lg.created_at > now() - interval '20 hours'
         )
     and not exists (
           select 1 from public.anecdotes a
            where a.city_place_id = c.voisin_place_id and a.status = 'draft'
         )
     and not exists (
           select 1 from public.sujets_anecdote s
            where s.city_place_id = c.voisin_place_id and s.statut in ('a_rediger', 'en_cours')
         )
     and not exists (
           select 1 from public.declenchements_reassort d
            where d.city_place_id = c.voisin_place_id and d.statut = 'ouvert'
         )
     and not exists (
           select 1 from public.declenchements_reassort d
            where d.city_place_id = c.voisin_place_id
              and d.statut = 'abandonne'
              and d.ferme_at > now() - interval '7 days'
         )
   group by c.voisin_place_id
   order by min(c.rang)
   limit greatest(p_limit, 1);
$$;

revoke execute on function public.voisines_a_produire(int) from public, anon, authenticated;

create or replace function public.reassortir_voisines(p_villes int default 2, p_combien int default 10)
returns table (ville text, demande int)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ville text;
  v_place text;
  v_demande int;
  v_id uuid;
begin
  perform public.completer_declenchements();

  v_demande := least(greatest(p_combien, 1), 10);

  for v_ville, v_place in
    select c.ville, c.place_id
      from public.voisines_a_produire(p_villes) c
  loop
    v_id := null;
    insert into public.declenchements_reassort (
      city, city_place_id, origine, cible, demandees, tentatives, lance_at
    ) values (
      v_ville, v_place, 'voisine', 10, v_demande, 1, now()
    )
    on conflict (city_place_id) where statut = 'ouvert' do nothing
    returning id into v_id;

    if v_id is null then
      continue;
    end if;

    perform public.lancer_generation(v_ville, v_place, v_demande);
    ville := v_ville;
    demande := v_demande;
    return next;
  end loop;
end;
$$;

revoke execute on function public.reassortir_voisines(int, int) from public, anon, authenticated;

-- 8. Le rapport du matin voit les déclenchements ouverts et les plafonds.
create or replace function public.controle_production()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'lots', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ville', l.city,
               'demandees', l.demandees,
               'creees', l.creees,
               'publiables', l.publiables,
               'en_attente', (select count(*)::int from public.sujets_anecdote s
                               where s.lot_id = l.id and s.statut in ('a_rediger', 'en_cours')),
               'planifications', l.planifications,
               'erreur', l.erreur,
               'sautees', l.sautees,
               'epuisee', l.creees = 0
                          and l.erreur is null
                          and exists (
                            select 1 from jsonb_array_elements_text(coalesce(l.sautees, '[]'::jsonb)) t
                             where t like 'Aucune source neuve%'
                                or t like 'Dossier épuisé%'
                          )
             ) order by l.created_at)
        from public.lots_generation l
       where l.mode = 'generation'
         and l.created_at >= now() - interval '24 hours'
    ), '[]'::jsonb),
    'epuisees', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ville', v.ville,
               'reprise', ((v.dernier + interval '7 days') at time zone 'Europe/Paris')::date
             ) order by v.ville)
        from (
          select p.city_place_id, min(p.city) as ville,
                 (select max(l.created_at) from public.lots_generation l
                   where l.city_place_id = p.city_place_id and l.mode = 'generation') as dernier
            from public.profiles p
           where p.city_place_id is not null
             and public.ville_epuisee(p.city_place_id)
           group by p.city_place_id
        ) v
    ), '[]'::jsonb),
    'corrigees', (
      select count(*)::int from public.corrections_anecdote c
       where c.issue = 'publiable' and c.created_at >= now() - interval '24 hours'
    ),
    'abandonnees', coalesce((
      select jsonb_agg(jsonb_build_object('ville', a.city, 'titre', a.title, 'motif', c.motif)
                       order by c.created_at)
        from public.corrections_anecdote c
        join public.anecdotes a on a.id = c.anecdote_id
       where c.issue = 'abandonnee' and c.created_at >= now() - interval '24 hours'
    ), '[]'::jsonb),
    'en_correction', (
      select count(*)::int from public.anecdotes a
       where a.status = 'draft'
         and not public.est_publiable(a.verdict, a.confidence, a.qualite_ok)
         and a.corrections < 3
    ),
    'declenchements', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ville', d.city,
               'origine', d.origine,
               'statut', d.statut,
               'validees', (select count(*)::int
                              from public.anecdotes a
                             where a.city_place_id = d.city_place_id
                               and a.status = 'validated'
                               and a.created_at >= d.created_at),
               'demandees', d.demandees,
               'tentatives', d.tentatives,
               'motif', d.motif
             ) order by d.created_at)
        from public.declenchements_reassort d
       where d.statut = 'ouvert'
          or (d.statut = 'abandonne' and d.ferme_at >= now() - interval '7 days')
    ), '[]'::jsonb)
  );
$$;

revoke execute on function public.controle_production() from public, anon, authenticated;
grant execute on function public.controle_production() to service_role;

-- 9. Trois passages, hors heures pleines DeepSeek (6 h–11 h Paris en hiver,
-- soit 5 h–10 h UTC). 11 h 40, 15 h 40 et 18 h 40 à Paris l'hiver : le lot
-- du matin a eu le temps d'être écrit et contrôlé. Le cron de 6 h complète
-- aussi, via `reassortir_stock_bas` et `reassortir_voisines`, ce qui a
-- mûri pendant la nuit.
do $cron$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'anecto-reassort-completer') then
      perform cron.unschedule('anecto-reassort-completer');
    end if;
    perform cron.schedule(
      'anecto-reassort-completer',
      '40 10,14,17 * * *',
      $$select public.completer_declenchements()$$
    );
  else
    raise notice 'pg_cron absent : poser à la main le cron anecto-reassort-completer (40 10,14,17 * * *).';
  end if;
end
$cron$;
