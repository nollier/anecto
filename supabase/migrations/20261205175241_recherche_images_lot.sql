-- Recherche d'images Commons pour toutes les anecdotes validées, par lots.
--
-- pg_cron appelle `image-anecdote` (enregistrer: true) pour 10 anecdotes par
-- minute. Rien n'est publié : une trouvaille devient une ligne `proposee` (ou
-- `a_verifier`) que l'équipe valide. Chaque anecdote n'est tentée qu'une fois
-- (`recherche_image_tentatives`) ; la tâche se désinscrit quand il n'en reste
-- plus.

create table if not exists public.recherche_image_tentatives (
  anecdote_id uuid primary key references public.anecdotes (id) on delete cascade,
  requete_id bigint,
  tente_at timestamptz not null default now()
);

alter table public.recherche_image_tentatives enable row level security;
-- Aucune policy : service_role uniquement.

create or replace function public.declencher_recherche_images(p_lot int default 10)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
  v_id uuid;
  v_req bigint;
  v_n int := 0;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  if v_url is null or v_secret is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret absents de Vault';
  end if;

  for v_id in
    select a.id
    from public.anecdotes a
    where a.status = 'validated'
      and not exists (select 1 from public.anecdote_images i where i.anecdote_id = a.id)
      and not exists (select 1 from public.recherche_image_tentatives t where t.anecdote_id = a.id)
    order by a.id
    limit p_lot
  loop
    v_req := net.http_post(
      url := v_url || '/image-anecdote',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-anecto-admin-secret', v_secret),
      body := jsonb_build_object('anecdoteId', v_id, 'enregistrer', true),
      timeout_milliseconds := 60000
    );
    insert into public.recherche_image_tentatives (anecdote_id, requete_id) values (v_id, v_req);
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    perform cron.unschedule('anecto-recherche-images');
  end if;
  return v_n;
end;
$$;

revoke execute on function public.declencher_recherche_images(int) from public, anon, authenticated;

select cron.unschedule('anecto-recherche-images')
where exists (select 1 from cron.job where jobname = 'anecto-recherche-images');
select cron.schedule('anecto-recherche-images', '* * * * *', $$select public.declencher_recherche_images(10)$$);
