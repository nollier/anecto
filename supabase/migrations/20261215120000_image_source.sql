-- Image de la source citée, quand Commons n'a rien.
--
-- image-anecdote prend alors la photo de la notice Mérimée citée (POP) ou
-- l'image de tête de l'article Wikipédia cité, et la publie directement.
-- Les photos POP sont en droits réservés (« © Inventaire général »,
-- parfois « ADAGP ») : choix assumé le 15/12/2026, avec le crédit exact et
-- un lien vers la notice. Elles ne sont pas redimensionnées par POP, d'où
-- la largeur non plafonnée pour cet hôte.
--
-- Additive : les lignes Commons existantes respectent toujours les
-- nouvelles contraintes.

alter table public.anecdote_images drop constraint if exists anecdote_images_licence;
alter table public.anecdote_images
  add constraint anecdote_images_licence check (licence in (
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
    'Domaine public',
    'Droits réservés'
  ));

alter table public.anecdote_images drop constraint if exists anecdote_images_url_https;
alter table public.anecdote_images
  add constraint anecdote_images_url_https
  check (
    url ~ '^https://upload\.wikimedia\.org/[^\s]+$'
    or url ~ '^https://thumb\.wikimedia\.org/[^\s]+$'
    or url ~ '^https://popcorn-prd-perf-assets\.s3\.gra\.io\.cloud\.ovh\.net/memoire/[^\s]+$'
  );

alter table public.anecdote_images drop constraint if exists anecdote_images_source_https;
alter table public.anecdote_images
  add constraint anecdote_images_source_https
  check (
    url_source ~ '^https://commons\.wikimedia\.org/wiki/File:[^[:space:]]+$'
    or url_source ~ '^https://www\.pop\.culture\.gouv\.fr/notice/merimee/[A-Z0-9]+$'
  );

-- Les photos POP ne sont pas des vignettes : pas de plafond à 800 px.
alter table public.anecdote_images drop constraint if exists anecdote_images_dimensions;
alter table public.anecdote_images
  add constraint anecdote_images_dimensions
  check (
    largeur > 0 and hauteur > 0
    and (largeur <= 800 or url like 'https://popcorn-prd-perf-assets.s3.gra.io.cloud.ovh.net/%')
  );

comment on column public.anecdote_images.licence is
  'Licence Commons réutilisable, ou « Droits réservés » pour une photo de notice Mérimée (POP).';
