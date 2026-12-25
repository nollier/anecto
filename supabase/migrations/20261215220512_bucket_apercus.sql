-- Vignettes à regarder avant le choix (Wikimedia bloque les sessions Claude
-- Code). Bucket privé : seule la fonction y écrit, avec la clé service, et
-- rend des liens signés d'une heure.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('apercus', 'apercus', false, 300000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
