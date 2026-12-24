-- « Vos votes et nos améliorations, déjà dans l'app » (onglet Communauté).
--
-- La liste ne montrait que les options gagnantes livrées. Elle y ajoute les
-- améliorations faites par Anecto hors vote, de la plus récente à la plus
-- ancienne.

create table public.ameliorations_livrees (
  libelle text primary key,
  livree_at timestamptz not null
);

-- Lue par la fonction seulement : aucun accès direct depuis l'app.
alter table public.ameliorations_livrees enable row level security;
revoke all on public.ameliorations_livrees from public, anon, authenticated;

-- Les quatre du 24 décembre sont sorties ensemble : la minute fixe leur ordre.
insert into public.ameliorations_livrees (libelle, livree_at) values
  ('Choisir l''histoire de demain',              '2026-12-24 00:04+01'),
  ('Un joker pour sauver ta série',              '2026-12-24 00:03+01'),
  ('Des histoires le jour de leur anniversaire', '2026-12-24 00:02+01'),
  ('L''histoire du jour par email',              '2026-12-24 00:01+01'),
  ('Voter et proposer tes idées',                '2026-11-21 12:00+01'),
  ('Agrandir le texte avec A- et A+',            '2026-11-17 12:00+01'),
  ('Le quiz Vrai ou faux',                       '2026-11-16 12:00+01'),
  ('Des histoires des villes voisines',          '2026-10-10 12:00+02');

-- Les onglets des deux villes sont sortis le 24 au matin : c'est l'ajout le
-- plus récent.
update public.options_vote
   set livree_at = '2026-12-24 08:05+01'
 where libelle = 'Suivre 2 villes'
   and livree_at is not null;

create or replace function public.fonctionnalites_livrees()
returns table (libelle text, livree_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select l.libelle, max(l.livree_at) as livree_at
  from (
    select o.libelle, o.livree_at from public.options_vote o where o.livree_at is not null
    union all
    select a.libelle, a.livree_at from public.ameliorations_livrees a
  ) l
  group by l.libelle
  order by max(l.livree_at) desc
  limit 20;
$$;

revoke execute on function public.fonctionnalites_livrees() from public, anon;
grant execute on function public.fonctionnalites_livrees() to authenticated;
