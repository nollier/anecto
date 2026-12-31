-- L'invitation à mettre à jour l'app, quand une nouvelle version est vraiment
-- disponible dans le magasin du lecteur.
--
-- Une ligne par magasin, écrite à la main le jour où la version y paraît :
-- Apple et Google ne valident pas le même jour, et inviter trop tôt enverrait
-- le lecteur devant un bouton « Ouvrir ». Sans ligne, l'app n'affiche rien.
--
--   insert into public.versions_app (plateforme, version, nouveaute)
--   values ('ios', '1.3.0', 'Découvre « Autour de moi » : …')
--   on conflict (plateforme) do update
--      set version = excluded.version, nouveaute = excluded.nouveaute, disponible_le = now();
create table if not exists public.versions_app (
  plateforme text primary key check (plateforme in ('ios', 'android')),
  version text not null check (version ~ '^\d+(\.\d+){1,2}$'),
  -- Ce que la version apporte, en une phrase. Nul : l'app garde sa phrase.
  nouveaute text check (char_length(nouveaute) <= 200),
  disponible_le timestamptz not null default now()
);
alter table public.versions_app enable row level security;

revoke all on table public.versions_app from public, anon, authenticated;
grant select on table public.versions_app to authenticated;

drop policy if exists "Les comptes connectés lisent la version disponible" on public.versions_app;
create policy "Les comptes connectés lisent la version disponible"
  on public.versions_app for select to authenticated using (true);

-- Trois mesures : combien la voient, combien ouvrent le magasin.
alter table public.evenements drop constraint if exists evenements_type_check;
alter table public.evenements add constraint evenements_type_check check (type = any (array[
  'rappel_envoye', 'ouverture_push',
  'demande_notif_affichee', 'demande_notif_acceptee', 'demande_notif_refusee', 'demande_notif_email',
  'permission_notif_retiree', 'connu_par_repondu', 'connu_par_passe',
  'partage_propose', 'partage_lance', 'partage_confirme',
  'quiz_affiche', 'quiz_repondu', 'quiz_passe', 'quiz_partage',
  'bilan_ouvert', 'bilan_partage',
  'maj_proposee', 'maj_ouverte', 'maj_plus_tard'
]));
