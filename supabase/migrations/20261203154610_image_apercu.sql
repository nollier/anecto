-- Aperçu d'une image publiée pour un seul compte.
--
-- `apercu_pour` vide : l'image publiée est visible par tous, comme avant.
-- `apercu_pour` rempli : seule la personne de ce compte la voit, dans
-- l'historique (RLS) comme dans l'anecdote du jour (get_daily_anecdote).
-- Sert à vérifier une image dans l'app avant de la publier pour tout le monde :
-- il suffit ensuite de remettre `apercu_pour` à null.
--
-- Additive : l'app n'a pas besoin de changer, elle ne reçoit que ce qu'elle
-- a le droit de lire.

alter table public.anecdote_images
  add column if not exists apercu_pour uuid references auth.users (id) on delete set null;

comment on column public.anecdote_images.apercu_pour is
  'Si rempli, l''image publiée n''est visible que par ce compte (aperçu avant publication générale).';

drop policy if exists "Les comptes connectés lisent l'image publiée" on public.anecdote_images;

create policy "Les comptes connectés lisent l'image publiée"
  on public.anecdote_images
  for select
  to authenticated
  using (
    statut = 'publiee'
    and (apercu_pour is null or apercu_pour = (select auth.uid()))
    and exists (
      select 1
        from public.anecdotes a
       where a.id = anecdote_images.anecdote_id
         and a.status = 'validated'
    )
  );

create or replace function public.get_daily_anecdote()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
     and i.statut = 'publiee'
     and (i.apercu_pour is null or i.apercu_pour = auth.uid());

  return to_jsonb(v_anecdote) || jsonb_build_object('image', v_image);
end;
$function$;

revoke all on function public.get_daily_anecdote() from public, anon;
grant execute on function public.get_daily_anecdote() to authenticated;
