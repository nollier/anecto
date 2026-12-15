-- L'image se cherche avant la publication.
--
-- La génération ne change pas : DeepSeek rédige, le vérificateur valide,
-- l'arbitre et la relecture tranchent. Mais au moment où une anecdote
-- passerait en `validated`, un déclencheur la retient en `draft` avec
-- `attente_image_depuis`. Une session Claude Code planifiée (toutes les
-- 6 heures) regarde les images candidates (celle de la source citée, celle
-- de Commons), en choisit une ou aucune, puis appelle
-- `publier_apres_image`. Ce chemin vaut pour tous les passages à
-- `validated` : validation automatique, arbitre, relecture humaine.
--
-- Filet : une anecdote en attente depuis 12 heures est publiée sans image,
-- pour que le stock ne reste jamais bloqué par une session manquée.
--
-- Les consignes d'image pour GrokBot (DeepSeek, toutes les 10 minutes) ne
-- servent plus : la tâche est désactivée, pas supprimée.

alter table public.anecdotes
  add column if not exists attente_image_depuis timestamptz,
  add column if not exists image_decidee_le timestamptz;

comment on column public.anecdotes.attente_image_depuis is
  'Rempli quand l''anecdote est prête à publier mais attend le choix de son image.';
comment on column public.anecdotes.image_decidee_le is
  'Moment où l''image a été choisie (ou écartée). Une anecdote sans cette date ne passe pas en validated.';

-- Les anecdotes déjà publiées ne sont pas concernées.
update public.anecdotes
   set image_decidee_le = coalesce(validated_at, now())
 where status = 'validated' and image_decidee_le is null;

-- Nom choisi pour passer avant `anecdotes_set_validated_at` (ordre
-- alphabétique des déclencheurs BEFORE) : validated_at reste vide tant que
-- l'anecdote est retenue.
create or replace function public.retenir_pour_image()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'validated'
     and (tg_op = 'INSERT' or old.status is distinct from 'validated')
     and new.image_decidee_le is null then
    new.status := 'draft';
    new.attente_image_depuis := coalesce(new.attente_image_depuis, now());
  end if;
  return new;
end;
$$;

drop trigger if exists anecdotes_attente_image on public.anecdotes;
create trigger anecdotes_attente_image
  before insert or update on public.anecdotes
  for each row execute function public.retenir_pour_image();

create index if not exists anecdotes_attente_image
  on public.anecdotes (attente_image_depuis)
  where attente_image_depuis is not null;

-- Publication après décision d'image (ou sans image).
create or replace function public.publier_apres_image(p_anecdote uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  update public.anecdotes
     set image_decidee_le = now(),
         attente_image_depuis = null,
         status = 'validated'
   where id = p_anecdote
     and status = 'draft'
     and attente_image_depuis is not null;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke execute on function public.publier_apres_image(uuid) from public, anon, authenticated;

-- Ce que la session Claude doit traiter, les plus anciennes d'abord.
create or replace function public.anecdotes_en_attente_image(p_limite int default 50)
returns table (
  id uuid, city text, title text, hook text, body text, monument text,
  sources jsonb, attente_image_depuis timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.city, a.title, a.hook, a.body, a.monument, a.sources::jsonb, a.attente_image_depuis
    from public.anecdotes a
   where a.status = 'draft' and a.attente_image_depuis is not null
   order by a.attente_image_depuis
   limit greatest(1, least(p_limite, 200));
$$;

revoke execute on function public.anecdotes_en_attente_image(int) from public, anon, authenticated;

-- Filet : publiées sans image après le délai.
create or replace function public.publier_sans_image_expirees(p_delai interval default interval '12 hours')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_n int := 0;
begin
  for v_id in
    select a.id from public.anecdotes a
     where a.status = 'draft'
       and a.attente_image_depuis is not null
       and a.attente_image_depuis < now() - p_delai
  loop
    if public.publier_apres_image(v_id) then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.publier_sans_image_expirees(interval) from public, anon, authenticated;

-- Une anecdote retenue pour l'image n'est ni à corriger ni à revalider.
create or replace function public.brouillons_a_corriger(p_limit integer default 2)
returns table(id uuid)
language sql
stable security definer
set search_path to 'public'
as $$
  select a.id
    from public.anecdotes a
   where a.status = 'draft'
     and not a.a_relire
     and a.attente_image_depuis is null
     and not public.est_publiable(a.verdict, a.confidence, a.qualite_ok)
     and a.corrections < 3
     and a.created_at < now() - interval '5 minutes'
   order by a.corrections, a.created_at
   limit greatest(p_limit, 1);
$$;

create or replace function public.valider_automatiquement(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_validees int;
begin
  update public.anecdotes
     set status = 'validated'
   where id in (
     select a.id
       from public.anecdotes a
      where a.status = 'draft'
        and a.attente_image_depuis is null
        and public.est_publiable(a.verdict, a.confidence, a.qualite_ok)
      order by a.created_at
      limit greatest(p_limit, 1)
   );

  get diagnostics v_validees = row_count;
  return v_validees;
end;
$$;

-- Filet horaire.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'anecto-image-delai') then
    perform cron.unschedule('anecto-image-delai');
  end if;
  perform cron.schedule('anecto-image-delai', '37 * * * *',
    $cmd$select public.publier_sans_image_expirees(interval '12 hours')$cmd$);
end $$;

-- Consignes GrokBot : plus utilisées.
do $$
declare
  v_job bigint;
begin
  select jobid into v_job from cron.job where jobname = 'anecto-consignes-image';
  if v_job is not null then
    perform cron.alter_job(v_job, active := false);
  end if;
end $$;

-- Vignettes à regarder avant le choix (Wikimedia bloque les sessions Claude
-- Code). Bucket privé : seule la fonction y écrit, avec la clé service, et
-- rend des liens signés d'une heure.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('apercus', 'apercus', false, 300000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
