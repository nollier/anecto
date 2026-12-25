-- Image facultative d'une anecdote.
--
-- La communauté a voté pour illustrer les anecdotes. On prépare le schéma
-- sans rien afficher tant qu'une image n'est pas publiée : une proposition
-- (fonction `image-anecdote`, non branchée sur un cron) reste invisible.
--
-- Le fichier n'est pas copié dans Supabase Storage. `url` pointe vers une
-- vignette déjà redimensionnée par Wikimedia Commons (environ 800 px de
-- large, hébergée sur upload.wikimedia.org). Le crédit est obligatoire :
-- auteur, licence réutilisable, page du fichier. Sans lui, pas de ligne.
--
-- Fichier de migration seulement. Ne pas l'appliquer sur la production
-- tant que l'affichage n'est pas prêt à partir en mise à jour.

create table public.anecdote_images (
  anecdote_id uuid primary key references public.anecdotes (id) on delete cascade,
  url text not null,
  largeur integer not null,
  hauteur integer not null,
  auteur text not null,
  licence text not null,
  url_source text not null,
  texte_alternatif text not null,
  statut text not null default 'proposee',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint anecdote_images_dimensions check (
    largeur > 0 and hauteur > 0 and largeur <= 800
  ),
  constraint anecdote_images_auteur check (char_length(btrim(auteur)) between 1 and 200),
  constraint anecdote_images_alt check (char_length(btrim(texte_alternatif)) between 1 and 200),
  constraint anecdote_images_statut check (statut in ('proposee', 'publiee', 'rejetee')),
  -- Même liste que `normaliserLicence` (fonction image-anecdote) et que
  -- l'affichage. CC BY-NC, CC BY-ND et la GFDL seule n'en font pas partie.
  constraint anecdote_images_licence check (licence in (
    'CC0',
    'CC0 1.0',
    'CC BY',
    'CC BY 1.0',
    'CC BY 2.0',
    'CC BY 2.5',
    'CC BY 3.0',
    'CC BY 4.0',
    'CC BY-SA',
    'CC BY-SA 1.0',
    'CC BY-SA 2.0',
    'CC BY-SA 2.5',
    'CC BY-SA 3.0',
    'CC BY-SA 4.0',
    'Domaine public'
  )),
  constraint anecdote_images_url_https check (
    url ~ '^https://upload\.wikimedia\.org/wikipedia/commons/(thumb/)?[0-9a-f]/[0-9a-f]{2}/'
  ),
  constraint anecdote_images_source_https check (
    url_source ~ '^https://commons\.wikimedia\.org/wiki/File:[^[:space:]]+$'
  )
);

comment on table public.anecdote_images is
  'Une image au plus par anecdote. Seul le statut publiee est lisible par l''app. La vignette reste chez Wikimedia Commons.';

comment on column public.anecdote_images.url is
  'Vignette HTTPS d''environ 800 px, servie par upload.wikimedia.org.';

comment on column public.anecdote_images.largeur is
  'Largeur réelle de la vignette, en pixels. Plafonnée à 800.';

comment on column public.anecdote_images.texte_alternatif is
  'Texte alternatif lu par le lecteur d''écran.';

comment on column public.anecdote_images.statut is
  'proposee : trouvée par image-anecdote, pas montrée. publiee : visible. rejetee : écartée.';

alter table public.anecdote_images enable row level security;

-- Lecture seule, et seulement l'image publiée d'une anecdote déjà validée.
-- Pas de politique d'écriture : la proposition et la publication passent
-- par le service role, qui outrepasse la RLS. La clé primaire couvre le
-- filtre anecdote_id de cette politique.
create policy "Les comptes connectés lisent l'image publiée"
  on public.anecdote_images
  for select
  to authenticated
  using (
    statut = 'publiee'
    and exists (
      select 1
        from public.anecdotes a
       where a.id = anecdote_id
         and a.status = 'validated'
    )
  );

revoke all on table public.anecdote_images from public, anon, authenticated;
grant select on table public.anecdote_images to authenticated;

-- L'anecdote du jour emporte son image publiée, ou null.
--
-- `get_daily_anecdote_for` ne change pas : c'est elle que le cron de
-- notifications appelle, et les notifications n'annoncent pas l'image.
-- Seule la façade de l'app change de type de retour (la ligne, plus le
-- champ `image`). Les champs déjà lus par l'app en magasin restent au
-- même endroit ; `image` s'y ajoute. Tant qu'il est null, l'écran ne bouge pas.

drop function if exists public.get_daily_anecdote();

create function public.get_daily_anecdote()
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
           'statut', i.statut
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
  'Anecdote du jour du compte connecté. Le champ image est null tant qu''aucune image n''est publiée.';
