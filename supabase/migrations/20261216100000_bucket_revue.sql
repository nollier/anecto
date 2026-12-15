-- Archives d'images à relire (fonction revue-images). Bucket privé : seule
-- la fonction y écrit et rend des liens signés d'une heure.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('revue', 'revue', false, 10000000, array['application/zip'])
on conflict (id) do nothing;
