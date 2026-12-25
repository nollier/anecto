-- Appareil du lecteur au moment d'un retour.
--
-- Un lecteur Android signalait des fins de texte coupées sans qu'on puisse
-- savoir sur quel téléphone : seul `auth.sessions.user_agent` (okhttp) disait
-- « Android ». L'app joint désormais à chaque retour marque, modèle, système,
-- taille de police système, dimensions d'écran, palier A-/A+ et version.
-- Colonne facultative : les versions déjà installées continuent d'insérer
-- sans elle.

alter table public.feedback add column if not exists appareil jsonb;

drop function if exists public.retours_a_signaler(int);

create function public.retours_a_signaler(p_limit int default 25)
returns table (
  id uuid,
  type text,
  comment text,
  created_at timestamptz,
  auteur text,
  anecdote_titre text,
  anecdote_ville text,
  reponse_brouillon text,
  reponse_token uuid,
  appareil jsonb
)
language sql
security definer
set search_path = public
as $$
  select f.id,
         f.type,
         f.comment,
         f.created_at,
         u.email::text,
         a.title,
         a.city,
         f.reponse_brouillon,
         f.reponse_token,
         f.appareil
    from public.feedback f
    left join auth.users u on u.id = f.user_id
    left join public.anecdotes a on a.id = f.anecdote_id
   where f.notified_at is null
     and (f.type <> 'adore' or coalesce(f.comment, '') <> '')
   order by f.created_at
   limit greatest(p_limit, 1);
$$;

revoke execute on function public.retours_a_signaler(int) from public, anon, authenticated;
grant execute on function public.retours_a_signaler(int) to service_role;
