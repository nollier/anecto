-- Dernière demande de note sur le magasin.
--
-- Le téléphone garde aussi la date (AsyncStorage `anecto.avis-magasin.demande-le`).
-- La colonne sert quand l'appareil change ou que le stockage local est vidé :
-- l'app retient la plus récente des deux, et l'écrit avant d'ouvrir la
-- fenêtre du système.
--
-- RLS : la politique « Users manage own profile » (for all, auth.uid() = id,
-- with check identique) autorise déjà chacun à lire et à modifier sa propre
-- ligne, donc cette colonne. Pas de RPC : un update limité à cette colonne
-- ne contourne pas la politique, et ne doit pas toucher `updated_at`.
--
alter table public.profiles
  add column if not exists derniere_demande_avis timestamptz;

comment on column public.profiles.derniere_demande_avis is
  'Dernière fois que l''app a demandé une note sur le magasin, écrite par le lecteur sur sa propre ligne avant la fenêtre système.';

-- Le client doit savoir si un rappel push est parti aujourd'hui, pour ne
-- pas demander une note le même jour. La table n'avait aucune politique :
-- le cron (service_role) passe outre RLS, et les lecteurs ne voyaient rien.
-- Lecture seule de ses propres lignes. Toujours aucune écriture côté client.
-- La clé primaire (user_id, jour) couvre le filtre.
drop policy if exists "Chacun lit ses rappels" on public.rappels_push;
create policy "Chacun lit ses rappels"
  on public.rappels_push
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
