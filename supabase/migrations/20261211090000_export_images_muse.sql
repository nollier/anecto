-- Export en lecture seule pour l'agent Muse : anecdotes validées sans aucune
-- ligne dans anecdote_images, avec leur consigne d'image.
--
-- Appelée uniquement par la fonction `export-images-muse` (service role).
-- Ni anon ni authenticated ne peuvent l'exécuter. Rien n'est écrit.

create or replace function public.export_images_muse(p_limite int default 20, p_offset int default 0)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with cibles as (
    select a.id, a.city, a.title, a.monument, a.period, a.wikidata_qid,
           c.sujet_visuel, c.types_acceptes, c.a_eviter, c.recherches, c.consigne
      from public.anecdotes a
      left join public.consignes_image c on c.anecdote_id = a.id
     where a.status = 'validated'
       -- Deuxième passage : anecdotes sans aucune image au 11/12/2026 09:12 UTC.
       -- Liste figée pour que les imports ne décalent pas les pages.
       and not exists (select 1 from public.anecdote_images i
                        where i.anecdote_id = a.id and i.created_at < '2026-12-11 09:12:00+00')
  )
  select jsonb_build_object(
    'total', (select count(*) from cibles),
    'anecdotes', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.city, p.id)
        from (select * from cibles order by city, id
              limit least(greatest(p_limite, 1), 50) offset greatest(p_offset, 0)) p
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.export_images_muse(int, int) from public, anon, authenticated;
grant execute on function public.export_images_muse(int, int) to service_role;
