-- Correspondance entre l'image et le lieu.
--
-- La recherche Wikidata partait du slug du monument, sans accents et sans
-- « de [ville] ». Elle ne trouvait rien, et le premier fichier Commons
-- montrait souvent un autre lieu : la station de tram pour l'hôtel de ville,
-- la cathédrale pour le Gros-Horloge. Cette migration est additive. Elle ne
-- réécrit pas `20261130170000_image_facultative`.
--
-- `anecdotes.wikidata_qid` est facultatif. Quand il est rempli (Q…),
-- image-anecdote lit la propriété P18 de cette entité avant toute recherche.
--
-- `legende` et `type_vue` permettent de dire « vue d'époque » (avec la date)
-- ou « état actuel » pour un lieu disparu. Le défaut est `inconnu` : rien
-- ne le déduit. `a_verifier` signale un crédit Commons inexploitable.
-- Aucun de ces statuts n'est montré par l'app : seule `publiee`, posée à la
-- main, reste lisible.
--
-- Fichier de migration seulement. Ne pas l'appliquer depuis cet outil.

alter table public.anecdotes
  add column if not exists wikidata_qid text;

comment on column public.anecdotes.wikidata_qid is
  'Identifiant Wikidata du lieu (Q…). Facultatif. image-anecdote l''utilise en priorité pour la propriété P18.';

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'anecdotes_wikidata_qid_format'
       and conrelid = 'public.anecdotes'::regclass
  ) then
    alter table public.anecdotes
      add constraint anecdotes_wikidata_qid_format
      check (wikidata_qid is null or wikidata_qid ~ '^Q[1-9][0-9]*$');
  end if;
end $$;

alter table public.anecdote_images
  add column if not exists legende text,
  add column if not exists type_vue text not null default 'inconnu';

comment on column public.anecdote_images.legende is
  'Légende facultative, écrite par un humain : « Vue d''époque, 1910 » ou « État actuel ». Jamais déduite par image-anecdote.';

comment on column public.anecdote_images.type_vue is
  'epoque, actuel ou inconnu. inconnu tant qu''un humain n''a pas tranché.';

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'anecdote_images_type_vue'
       and conrelid = 'public.anecdote_images'::regclass
  ) then
    alter table public.anecdote_images
      add constraint anecdote_images_type_vue
      check (type_vue in ('epoque', 'actuel', 'inconnu'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'anecdote_images_legende'
       and conrelid = 'public.anecdote_images'::regclass
  ) then
    alter table public.anecdote_images
      add constraint anecdote_images_legende
      check (legende is null or char_length(btrim(legende)) between 1 and 200);
  end if;
end $$;

alter table public.anecdote_images drop constraint if exists anecdote_images_statut;

alter table public.anecdote_images
  add constraint anecdote_images_statut
  check (statut in ('proposee', 'a_verifier', 'publiee', 'rejetee'));

comment on column public.anecdote_images.statut is
  'proposee : trouvée, pas montrée. a_verifier : crédit à relire, pas montrée. publiee : visible, après une main humaine. rejetee : écartée.';

-- Vignettes servies par upload.wikimedia.org ou thumb.wikimedia.org.
-- https seulement, hôte exact : pas de sous-domaine, pas d'autre schéma.
alter table public.anecdote_images drop constraint if exists anecdote_images_url_https;

alter table public.anecdote_images
  add constraint anecdote_images_url_https
  check (
    url ~ '^https://upload\.wikimedia\.org/[^\s]+$'
    or url ~ '^https://thumb\.wikimedia\.org/[^\s]+$'
  );

comment on column public.anecdote_images.url is
  'Vignette HTTPS d''environ 480 px, servie par upload.wikimedia.org ou thumb.wikimedia.org.';

-- L'anecdote du jour emporte la légende. Le filtre reste `publiee` :
-- une proposition, même `a_verifier`, n'est pas renvoyée.

create or replace function public.get_daily_anecdote()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_anecdote public.anecdotes;
  v_image jsonb;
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
     and i.statut = 'publiee';

  return to_jsonb(v_anecdote) || jsonb_build_object('image', v_image);
end;
$$;

revoke all on function public.get_daily_anecdote() from public, anon;
grant execute on function public.get_daily_anecdote() to authenticated;

comment on function public.get_daily_anecdote() is
  'Anecdote du jour du compte connecté. Le champ image est null tant qu''aucune image n''est publiée. legende et type_vue viennent de la main qui a publié.';
