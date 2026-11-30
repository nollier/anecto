-- Cas du réassort : complément, plafond, aucun lecteur sous le seuil.
-- À lancer sur une base qui a déjà les fixtures et la migration
-- 20261130180000_reassort_dix_validees.sql. Chaque scénario annule ses
-- écritures. Un échec lève une exception.

create or replace function public._test_ok(p_label text, p_ok boolean, p_detail text default '')
returns void
language plpgsql
as $$
begin
  if coalesce(p_ok, false) then
    raise notice 'ok — %', p_label;
  else
    raise exception 'ÉCHEC — % %', p_label, p_detail;
  end if;
end;
$$;

create or replace function public._test_anecdotes(
  p_place text,
  p_city text,
  p_n int,
  p_status text,
  p_quand timestamptz,
  p_relire boolean default false
)
returns void
language plpgsql
as $$
declare
  i int;
begin
  for i in 1..p_n loop
    insert into public.anecdotes (city, title, status, city_place_id, created_at, a_relire)
    values (p_city, p_city || ' ' || p_status || ' ' || i || ' ' || p_quand::text, p_status, p_place, p_quand, p_relire);
  end loop;
end;
$$;

-- Décision pure : 6 validées → complément d'au moins 4 (le double du manque, plafonné à 10).
do $$
declare
  r record;
begin
  select * into r from public.decision_reassort(6, 10, 1, false, 10, false);
  perform public._test_ok(
    'lot à 6 validées : complément',
    r.action = 'generer' and r.combien >= 4 and r.combien <= 10,
    format('action=%s combien=%s', r.action, r.combien)
  );
  perform public._test_ok(
    'lot à 6 validées : surcote (double du manque)',
    r.combien = 8,
    format('combien=%s', r.combien)
  );

  select * into r from public.decision_reassort(6, 10, 3, false, 10, false);
  perform public._test_ok('3 tentatives : stop', r.action = 'abandonner' and r.combien = 0, r.action);

  select * into r from public.decision_reassort(6, 30, 1, false, 10, false);
  perform public._test_ok('30 demandées : stop', r.action = 'abandonner' and r.combien = 0, r.action);

  select * into r from public.decision_reassort(6, 10, 1, true, 10, false);
  perform public._test_ok('génération en cours : on n''envoie rien', r.action = 'attendre' and r.combien = 0, r.action);

  select * into r from public.decision_reassort(10, 10, 1, false, 10, false);
  perform public._test_ok('10 validées : atteint', r.action = 'atteint' and r.combien = 0, r.action);

  select * into r from public.decision_reassort(6, 10, 1, false, 10, true);
  perform public._test_ok('ville épuisée : stop sans nouvel appel', r.action = 'abandonner' and r.combien = 0, r.action);
end;
$$;

-- Aucun lecteur à 3 ou moins : rien n'est ouvert, rien n'est appelé.
begin;

insert into public.profiles (city, city_place_id, created_at)
values ('Lyon', 'place-lyon', now());
select public._test_anecdotes('place-lyon', 'Lyon', 5, 'validated', now() - interval '3 days');

insert into public.profiles (city, city_place_id, created_at)
values ('Dormante', 'place-dormante', now() - interval '40 days');

select public._test_ok(
  'aucun lecteur à 3 ou moins : villes_en_stock_bas vide',
  (select count(*) from public.villes_en_stock_bas(3, 6)) = 0,
  (select count(*)::text from public.villes_en_stock_bas(3, 6))
);
select public._test_ok(
  'aucun lecteur à 3 ou moins : reassortir ne lance rien',
  (select count(*) from public.reassortir_stock_bas(6, 10)) = 0
);
select public._test_ok(
  'aucun lecteur à 3 ou moins : pas de déclenchement',
  (select count(*) from public.declenchements_reassort) = 0
);
select public._test_ok(
  'aucun lecteur à 3 ou moins : pas d''appel',
  (select count(*) from net.appels) = 0
);

rollback;

-- Trois restantes exactement : on déclenche. Cinq : non. Le seuil reste 3.
begin;

insert into public.profiles (city, city_place_id) values ('Nantes', 'place-nantes');
select public._test_anecdotes('place-nantes', 'Nantes', 3, 'validated', now() - interval '3 days');

select public._test_ok(
  '3 restantes : la ville est retenue',
  (select count(*) from public.villes_en_stock_bas(3, 6) where place_id = 'place-nantes') = 1
);

select public._test_ok(
  'déclenchement initial : 10 demandées, un seul appel',
  (select demande from public.reassortir_stock_bas(6, 10)) = 10
);
select public._test_ok(
  'déclenchement initial : une ligne ouverte',
  (select count(*) from public.declenchements_reassort
    where city_place_id = 'place-nantes' and statut = 'ouvert'
      and origine = 'stock_bas' and tentatives = 1 and demandees = 10) = 1
);
select public._test_ok(
  'déclenchement initial : count 10, timeout 300 s',
  (select (body->>'count')::int = 10 and timeout_milliseconds = 300000 and url like '%/generate-anecdote'
     from net.appels)
);

-- Second passage immédiat : la génération vient de partir, on ne relance pas.
select public._test_ok(
  'génération en cours : second passage vide',
  (select count(*) from public.reassortir_stock_bas(6, 10)) = 0
);
select public._test_ok(
  'génération en cours : toujours un seul appel',
  (select count(*) from net.appels) = 1
);

rollback;

-- Six validées depuis le déclenchement : complément de 4 ou plus.
-- Vingt anecdotes plus anciennes ne comptent pas.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Lille', 'place-lille', 'stock_bas', 10, 10, 1,
  now() - interval '5 hours', now() - interval '5 hours'
);

select public._test_anecdotes('place-lille', 'Lille', 20, 'validated', now() - interval '10 days');
select public._test_anecdotes('place-lille', 'Lille', 6, 'validated', now() - interval '1 hour');

select public._test_ok(
  '6 validées depuis le déclenchement, pas les anciennes',
  (select validees from public.mesure_declenchement(
     (select id from public.declenchements_reassort where city_place_id = 'place-lille')
   )) = 6
);

select public._test_ok(
  'complément : action generer, au moins 4',
  (select action = 'generer' and demande >= 4
     from public.completer_declenchements())
);
select public._test_ok(
  'complément : 8 demandées (double du manque), 2e tentative',
  (select demandees = 18 and tentatives = 2 and statut = 'ouvert'
     from public.declenchements_reassort where city_place_id = 'place-lille')
);
select public._test_ok(
  'complément : l''appel demande 8',
  (select (body->>'count')::int from net.appels) = 8
);

rollback;

-- Même garantie pour une voisine.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Roubaix', 'place-roubaix', 'voisine', 10, 10, 1,
  now() - interval '5 hours', now() - interval '5 hours'
);
select public._test_anecdotes('place-roubaix', 'Roubaix', 6, 'validated', now() - interval '1 hour');

select public._test_ok(
  'voisine à 6 validées : complément',
  (select origine = 'voisine' and action = 'generer' and demande >= 4
     from public.completer_declenchements())
);

rollback;

-- Plafond : on n'appelle plus, on journalise l'échec.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Metz', 'place-metz', 'stock_bas', 10, 30, 3,
  now() - interval '5 hours', now() - interval '5 hours'
);
select public._test_anecdotes('place-metz', 'Metz', 6, 'validated', now() - interval '1 hour');

select public._test_ok(
  'plafond : abandon, aucun appel',
  (select action = 'abandonner' and demande = 0 from public.completer_declenchements())
);
select public._test_ok(
  'plafond : statut abandonné et motif',
  (select statut = 'abandonne' and motif like 'Plafond atteint%'
     from public.declenchements_reassort where city_place_id = 'place-metz')
);
select public._test_ok('plafond : pas d''appel HTTP', (select count(*) from net.appels) = 0);

rollback;

-- Brouillon encore dans le circuit : on n'envoie pas le complément.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Caen', 'place-caen', 'stock_bas', 10, 10, 1,
  now() - interval '5 hours', now() - interval '5 hours'
);
select public._test_anecdotes('place-caen', 'Caen', 6, 'validated', now() - interval '1 hour');
select public._test_anecdotes('place-caen', 'Caen', 1, 'draft', now() - interval '1 hour', false);

select public._test_ok(
  'brouillon en cours : attendre',
  (select action = 'attendre' and demande = 0 from public.completer_declenchements())
);
select public._test_ok(
  'brouillon en cours : compteurs inchangés',
  (select tentatives = 1 and demandees = 10 and statut = 'ouvert'
     from public.declenchements_reassort where city_place_id = 'place-caen')
);
select public._test_ok('brouillon en cours : pas d''appel', (select count(*) from net.appels) = 0);

rollback;

-- À relire : pas validée, mais ça n'empêche pas le complément.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Dijon', 'place-dijon', 'stock_bas', 10, 10, 1,
  now() - interval '5 hours', now() - interval '5 hours'
);
select public._test_anecdotes('place-dijon', 'Dijon', 6, 'validated', now() - interval '1 hour');
select public._test_anecdotes('place-dijon', 'Dijon', 1, 'draft', now() - interval '1 hour', true);

select public._test_ok(
  'à relire : le complément part quand même',
  (select action = 'generer' and demande >= 4 from public.completer_declenchements())
);

rollback;

-- Sujet encore à rédiger : on attend.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Pau', 'place-pau', 'stock_bas', 10, 10, 1,
  now() - interval '5 hours', now() - interval '5 hours'
);
select public._test_anecdotes('place-pau', 'Pau', 6, 'validated', now() - interval '1 hour');
insert into public.sujets_anecdote (city, city_place_id, statut)
values ('Pau', 'place-pau', 'a_rediger');

select public._test_ok(
  'sujet en attente : attendre',
  (select action = 'attendre' from public.completer_declenchements())
);
select public._test_ok('sujet en attente : pas d''appel', (select count(*) from net.appels) = 0);

rollback;

-- Appel parti il y a une demi-heure : trop tôt pour un second.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Nice', 'place-nice', 'stock_bas', 10, 10, 1,
  now() - interval '30 minutes', now() - interval '30 minutes'
);
select public._test_anecdotes('place-nice', 'Nice', 6, 'validated', now() - interval '10 minutes');

select public._test_ok(
  'appel récent : attendre',
  (select action = 'attendre' from public.completer_declenchements())
);

rollback;

-- Dix validées depuis le déclenchement : on ferme, sans nouvel appel.
begin;

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Tours', 'place-tours', 'stock_bas', 10, 10, 1,
  now() - interval '5 hours', now() - interval '5 hours'
);
select public._test_anecdotes('place-tours', 'Tours', 10, 'validated', now() - interval '1 hour');

select public._test_ok(
  'cible atteinte : ferme sans appel',
  (select action = 'atteint' and demande = 0 from public.completer_declenchements())
);
select public._test_ok(
  'cible atteinte : statut',
  (select statut = 'atteint' from public.declenchements_reassort where city_place_id = 'place-tours')
);
select public._test_ok('cible atteinte : pas d''appel', (select count(*) from net.appels) = 0);

rollback;

-- Plafond récent : on ne rouvre pas, même si le lecteur est encore à 2.
begin;

insert into public.profiles (city, city_place_id) values ('Brest', 'place-brest');
select public._test_anecdotes('place-brest', 'Brest', 2, 'validated', now() - interval '3 days');
insert into public.declenchements_reassort (
  city, city_place_id, origine, statut, ferme_at, demandees, tentatives, motif
) values (
  'Brest', 'place-brest', 'stock_bas', 'abandonne', now() - interval '1 day', 30, 3, 'Plafond atteint'
);

select public._test_ok(
  'abandon récent : pas de nouveau déclenchement',
  (select count(*) from public.villes_en_stock_bas(3, 6)) = 0
);
select public._test_ok(
  'abandon récent : reassortir n''appelle pas',
  (select count(*) from public.reassortir_stock_bas(6, 10)) = 0
    and (select count(*) from net.appels) = 0
);

rollback;

-- Voisine : un lecteur à 2 dans sa ville ouvre la voisine, dix demandées.
begin;

insert into public.profiles (city, city_place_id, villes_voisines)
values ('Bayonne', 'place-bayonne', true);
select public._test_anecdotes('place-bayonne', 'Bayonne', 2, 'validated', now() - interval '3 days');
insert into public.villes_voisines (place_id, voisin_place_id, voisin_ville, rang)
values ('place-bayonne', 'place-anglet', 'Anglet', 1);

select public._test_ok(
  'voisine : Anglet est à produire',
  (select place_id from public.voisines_a_produire(2)) = 'place-anglet'
);
select public._test_ok(
  'voisine : déclenchement, 10 demandées',
  (select demande from public.reassortir_voisines(2, 10)) = 10
);
select public._test_ok(
  'voisine : origine et plafond d''appel',
  (select origine = 'voisine' and demandees = 10 and tentatives = 1 and statut = 'ouvert'
     from public.declenchements_reassort where city_place_id = 'place-anglet')
);
select public._test_ok(
  'voisine : count 10',
  (select (body->>'count')::int from net.appels) = 10
);

rollback;

-- Ville épuisée : le complément s'arrête, et le stock bas ne la reprend pas.
begin;

insert into public.profiles (city, city_place_id) values ('Ahetze', 'place-ahetze');
select public._test_anecdotes('place-ahetze', 'Ahetze', 2, 'validated', now() - interval '3 days');
insert into public.lots_generation (city, city_place_id, mode, creees, created_at)
values
  ('Ahetze', 'place-ahetze', 'generation', 0, now() - interval '3 days'),
  ('Ahetze', 'place-ahetze', 'generation', 0, now() - interval '2 days'),
  ('Ahetze', 'place-ahetze', 'generation', 0, now() - interval '1 day');

select public._test_ok(
  'ville épuisée : pas dans le stock bas',
  (select count(*) from public.villes_en_stock_bas(3, 6)) = 0
);

insert into public.declenchements_reassort (
  city, city_place_id, origine, cible, demandees, tentatives, lance_at, created_at
) values (
  'Ahetze', 'place-ahetze', 'stock_bas', 10, 10, 1,
  now() - interval '5 hours', now() - interval '5 hours'
);

select public._test_ok(
  'ville épuisée : le déclenchement ouvert est abandonné sans appel',
  (select action = 'abandonner' from public.completer_declenchements())
);
select public._test_ok(
  'ville épuisée : motif, pas d''appel',
  (select motif like 'Ville épuisée%' from public.declenchements_reassort where city_place_id = 'place-ahetze')
    and (select count(*) from net.appels) = 0
);

rollback;

drop function public._test_ok(text, boolean, text);
drop function public._test_anecdotes(text, text, int, text, timestamptz, boolean);
