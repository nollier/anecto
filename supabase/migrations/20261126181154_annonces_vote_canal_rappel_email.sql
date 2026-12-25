-- Le rappel de vote par email a son propre canal. Fichier recréé depuis la
-- production : la migration n'était sur aucune branche.

alter table public.annonces_vote drop constraint annonces_vote_canal_check;
alter table public.annonces_vote add constraint annonces_vote_canal_check check (canal = any (array['push'::text, 'email'::text, 'rappel_email'::text]));
