-- Consigne d'image : ce que GrokBot doit chercher pour illustrer chaque anecdote.
--
-- Rédigée par DeepSeek (generate-anecdote, mode `consignes_image`) une fois
-- l'anecdote validée. Elle décrit le SUJET à montrer (les momies, pas le
-- clocher), les types d'image acceptés, les pièges, et des recherches prêtes.
-- Si aucune image ne montre le sujet, on ne montre rien.
--
-- Table à part, lisible par le seul rôle service : `anecdotes` part en
-- entier vers l'app (historique, anecdote du jour), la consigne non.

create table if not exists public.consignes_image (
  anecdote_id    uuid primary key references public.anecdotes (id) on delete cascade,
  sujet_visuel   text,
  types_acceptes text[] not null default '{}',
  a_eviter       text[] not null default '{}',
  recherches     text[] not null default '{}',
  -- Texte complet remis à GrokBot. Null tant que la rédaction a échoué.
  consigne       text,
  modele         text,
  tentatives     int not null default 0,
  erreur         text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint consignes_image_types check (
    types_acceptes <@ array['photo_actuelle','photo_ancienne','carte_postale','gravure','peinture','plan','document']::text[]
  )
);

comment on table public.consignes_image is
  'Consigne de recherche d''image par anecdote, pour GrokBot. Jamais exposée à l''app.';

alter table public.consignes_image enable row level security;
-- Aucune politique : ni anon ni authenticated ne lisent ou n'écrivent.
revoke all on table public.consignes_image from public, anon, authenticated;

-- Les anecdotes validées sans consigne, échecs répétés exclus.
create or replace function public.anecdotes_sans_consigne_image(p_limite int default 10)
returns table (id uuid, city text, title text, hook text, body text, period text, monument text)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.city, a.title, a.hook, a.body, a.period, a.monument
    from public.anecdotes a
    left join public.consignes_image c on c.anecdote_id = a.id
   where a.status = 'validated'
     and (c.anecdote_id is null or (c.consigne is null and c.tentatives < 3))
   order by a.validated_at desc nulls last, a.created_at desc
   limit greatest(1, least(p_limite, 50));
$$;

create or replace function public.noter_echec_consigne_image(p_anecdote uuid, p_erreur text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.consignes_image (anecdote_id, tentatives, erreur)
  values (p_anecdote, 1, p_erreur)
  on conflict (anecdote_id) do update
    set tentatives = consignes_image.tentatives + 1,
        erreur = excluded.erreur,
        updated_at = now();
$$;

revoke all on function public.anecdotes_sans_consigne_image(int) from public, anon, authenticated;
revoke all on function public.noter_echec_consigne_image(uuid, text) from public, anon, authenticated;
grant execute on function public.anecdotes_sans_consigne_image(int) to service_role;
grant execute on function public.noter_echec_consigne_image(uuid, text) to service_role;

-- Lance un passage de rédaction s'il reste des anecdotes sans consigne.
-- Rien n'est envoyé quand tout est à jour : le cron ne coûte rien.
create or replace function public.rediger_consignes_image(p_limite int default 20)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
  v_reste int;
begin
  select count(*) into v_reste from public.anecdotes_sans_consigne_image(50);
  if v_reste = 0 then
    return 0;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  if v_url is null or v_secret is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret absents de Vault';
  end if;

  perform net.http_post(
    url := v_url || '/generate-anecdote',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-anecto-admin-secret', v_secret
    ),
    body := jsonb_build_object('mode', 'consignes_image', 'limit', least(p_limite, 20)),
    timeout_milliseconds := 300000
  );
  return v_reste;
end;
$$;

revoke execute on function public.rediger_consignes_image(int) from public, anon, authenticated;

-- Toutes les 10 minutes : 20 consignes par passage. Le stock existant
-- (environ 1 150 anecdotes) est rattrapé en une dizaine d'heures, puis
-- chaque nouvelle anecdote validée reçoit sa consigne dans les 10 minutes.
select cron.unschedule('anecto-consignes-image')
 where exists (select 1 from cron.job where jobname = 'anecto-consignes-image');

select cron.schedule(
  'anecto-consignes-image',
  '*/10 * * * *',
  $$select public.rediger_consignes_image(20)$$
);
