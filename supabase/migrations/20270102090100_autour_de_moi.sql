-- « Autour de moi » : les anecdotes des lieux à quelques minutes à pied.
--
-- La position du lecteur n'arrive jamais ici. L'app reçoit la liste des lieux
-- et calcule les distances sur le téléphone : `lieux_autour()` ne prend aucun
-- paramètre, et c'est voulu.

-- 1. Où se passe chaque anecdote.
--
-- Le point vient toujours de la source que l'anecdote cite : l'article
-- Wikipédia du lieu, ou la notice du ministère de la Culture. Aucune adresse
-- devinée. Sans point sûr, `lat` et `lng` restent nuls et `motif` dit pourquoi :
-- l'anecdote n'apparaît pas autour du lecteur.
create table if not exists public.lieux_anecdotes (
  anecdote_id uuid primary key references public.anecdotes (id) on delete cascade,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  nom text,
  origine text check (origine in ('wikipedia', 'merimee', 'main')),
  url text,
  motif text,
  cherche_le timestamptz not null default now(),
  constraint lieux_anecdotes_complet check (
    (lat is null and lng is null and motif is not null)
    or (lat is not null and lng is not null and nom is not null and origine is not null)
  )
);
alter table public.lieux_anecdotes enable row level security;
revoke all on table public.lieux_anecdotes from public, anon, authenticated;
grant select, insert, update, delete on table public.lieux_anecdotes to service_role;

-- 2. Ce que le lecteur a ouvert depuis « Autour de moi ».
--
-- À part de `user_anecdote_history` : une histoire lue en se promenant n'est
-- pas l'histoire du jour. Elle ne compte ni dans la série, ni dans l'historique.
create table if not exists public.lectures_autour (
  user_id uuid not null references auth.users (id) on delete cascade,
  anecdote_id uuid not null references public.anecdotes (id) on delete cascade,
  lue_le timestamptz not null default now(),
  primary key (user_id, anecdote_id)
);
alter table public.lectures_autour enable row level security;
revoke all on table public.lectures_autour from public, anon, authenticated;
grant select on table public.lectures_autour to service_role;

-- 3. Les lieux, tous d'un coup, avec leur photo : demander le détail des seuls
-- lieux proches dirait où est le lecteur. Un tableau JSON et pas des lignes : PostgREST
-- coupe à 1 000 lignes sans le dire.
create or replace function public.lieux_autour()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if auth.uid() is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id,
             'lat', l.lat,
             'lng', l.lng,
             'lieu', l.nom,
             'titre', a.title,
             'accroche', a.hook,
             'ville', a.city,
             'photo', (
               select jsonb_build_object(
                        'url', i.url,
                        'largeur', i.largeur,
                        'hauteur', i.hauteur,
                        'auteur', i.auteur,
                        'licence', i.licence,
                        'url_source', i.url_source,
                        'texte_alternatif', i.texte_alternatif,
                        'statut', i.statut,
                        'type_vue', i.type_vue
                      )
                 from public.anecdote_images i
                where i.anecdote_id = a.id
                  and i.statut = 'publiee'
                  and (i.apercu_pour is null or i.apercu_pour = auth.uid())
             ),
             'lue', exists (
               select 1 from public.lectures_autour x
                where x.user_id = auth.uid() and x.anecdote_id = a.id
             ) or exists (
               select 1 from public.user_anecdote_history h
                where h.user_id = auth.uid() and h.anecdote_id = a.id and h.read_at is not null
             )
           ) order by a.id)
      from public.lieux_anecdotes l
      join public.anecdotes a on a.id = l.anecdote_id
     where l.lat is not null
       and a.status = 'validated'
  ), '[]'::jsonb);
end;
$function$;

revoke all on function public.lieux_autour() from public, anon;
grant execute on function public.lieux_autour() to authenticated;

-- 4. Ouvrir une de ces histoires, avec sa photo publiée, et le retenir.
create or replace function public.lire_anecdote_autour(p_anecdote_id uuid)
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

  select a.* into v_anecdote
    from public.anecdotes a
    join public.lieux_anecdotes l on l.anecdote_id = a.id and l.lat is not null
   where a.id = p_anecdote_id
     and a.status = 'validated';
  if v_anecdote.id is null then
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

  insert into public.lectures_autour (user_id, anecdote_id)
  values (auth.uid(), v_anecdote.id)
  on conflict (user_id, anecdote_id) do nothing;

  return to_jsonb(v_anecdote) || jsonb_build_object('image', v_image);
end;
$function$;

revoke all on function public.lire_anecdote_autour(uuid) from public, anon;
grant execute on function public.lire_anecdote_autour(uuid) to authenticated;

-- 5. L'histoire du jour laisse passer devant celles que le lecteur n'a pas
-- déjà lues en se promenant. Elles restent servies quand il ne reste qu'elles.
-- Seul le premier critère de tri de sa ville est ajouté ; le reste est
-- identique à la version du 23 décembre.
create or replace function public.get_daily_anecdote_for(p_user uuid)
returns public.anecdotes
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_profile public.profiles;
  v_today date;
  v_anecdote public.anecdotes;
begin
  if p_user is null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user::text));

  select * into v_profile from public.profiles where id = p_user;
  if not found or coalesce(v_profile.city_place_id, v_profile.city) is null then
    return null;
  end if;

  v_today := (now() at time zone coalesce(v_profile.timezone, 'UTC'))::date;

  select a.* into v_anecdote
    from public.user_anecdote_history h
    join public.anecdotes a on a.id = h.anecdote_id
   where h.user_id = p_user
     and h.sent_on = v_today
     and not h.ville2
     and (
       case
         when v_profile.city_place_id is not null
           then a.city_place_id = v_profile.city_place_id
         else a.city = v_profile.city
       end
       or (
         coalesce(v_profile.villes_voisines, false)
         and a.city_place_id in (
           select v.voisin_place_id from public.villes_voisines v
            where v.place_id = v_profile.city_place_id
         )
       )
     )
   order by h.sent_at desc
   limit 1;

  if found then
    return v_anecdote;
  end if;

  -- L'histoire choisie la veille passe avant tout. Elle n'est plus servie si
  -- le lecteur a changé de ville ou l'a lue entre-temps.
  select a.* into v_anecdote
    from public.choix_demain c
    join public.anecdotes a on a.id = c.choisie
   where c.user_id = p_user
     and c.jour = v_today
     and a.status = 'validated'
     and case
           when v_profile.city_place_id is not null
             then a.city_place_id = v_profile.city_place_id
           else a.city = v_profile.city
         end
     and not exists (
       select 1 from public.user_anecdote_history h
        where h.user_id = p_user and h.anecdote_id = a.id
     );

  if v_anecdote.id is null then
    select a.* into v_anecdote
      from public.anecdotes a
     where a.status = 'validated'
       and case
             when v_profile.city_place_id is not null
               then a.city_place_id = v_profile.city_place_id
             else a.city = v_profile.city
           end
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = p_user and h.anecdote_id = a.id
       )
     order by exists (
                select 1 from public.lectures_autour l
                 where l.user_id = p_user and l.anecdote_id = a.id
              ),
              public.monument_recent(p_user, a.city_place_id, a.monument, v_today),
              public.rang_anniversaire(a.date_evenement, v_today),
              a.reuse_count, random()
     limit 1;
  end if;

  if v_anecdote.id is null and coalesce(v_profile.villes_voisines, false) and v_profile.city_place_id is not null then
    select a.* into v_anecdote
      from public.villes_voisines v
      join public.anecdotes a on a.city_place_id = v.voisin_place_id
     where v.place_id = v_profile.city_place_id
       and a.status = 'validated'
       and not exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = p_user and h.anecdote_id = a.id
       )
     order by v.rang,
              public.monument_recent(p_user, a.city_place_id, a.monument, v_today),
              a.reuse_count, random()
     limit 1;
  end if;

  if v_anecdote.id is null then
    return null;
  end if;

  insert into public.user_anecdote_history (user_id, anecdote_id, sent_on)
  values (p_user, v_anecdote.id, v_today)
  on conflict (user_id, anecdote_id) do nothing;

  update public.anecdotes set reuse_count = reuse_count + 1 where id = v_anecdote.id;
  v_anecdote.reuse_count := v_anecdote.reuse_count + 1;
  return v_anecdote;
end;
$function$;

-- 6. Situer les anecdotes, au fil des validations.
create or replace function public.anecdotes_a_situer(p_limit int default 60)
returns table (id uuid, ville text, monument text, source_url text, sources jsonb, lat double precision, lng double precision)
language sql
stable
security definer
set search_path to 'public'
as $$
  select a.id, a.city, a.monument, a.source_url, a.sources, g.lat, g.lng
    from public.anecdotes a
    left join public.villes_geo g on g.place_id = a.city_place_id
   where a.status = 'validated'
     and not exists (select 1 from public.lieux_anecdotes l where l.anecdote_id = a.id)
   order by a.validated_at desc nulls last, a.id
   limit least(greatest(p_limit, 1), 100);
$$;

revoke all on function public.anecdotes_a_situer(int) from public, anon, authenticated;
grant execute on function public.anecdotes_a_situer(int) to service_role;

create or replace function public.situer_anecdotes()
returns bigint
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_url text;
  v_secret text;
begin
  -- Rien à situer : pas d'appel.
  if not exists (select 1 from public.anecdotes_a_situer(1)) then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  if v_url is null or v_secret is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret absents de Vault';
  end if;

  return net.http_post(
    url := v_url || '/situer-anecdotes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-anecto-admin-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;

revoke all on function public.situer_anecdotes() from public, anon, authenticated;

-- Un changement de source ou de ville rend le point caduc : on le recherche.
create or replace function public.oublier_lieu_anecdote()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  delete from public.lieux_anecdotes
   where anecdote_id = new.id and origine is distinct from 'main';
  return null;
end;
$$;

revoke all on function public.oublier_lieu_anecdote() from public, anon, authenticated;

drop trigger if exists anecdotes_lieu_caduc on public.anecdotes;
create trigger anecdotes_lieu_caduc
  after update of source_url, sources, city_place_id on public.anecdotes
  for each row
  when (
    old.source_url is distinct from new.source_url
    or old.sources is distinct from new.sources
    or old.city_place_id is distinct from new.city_place_id
  )
  execute function public.oublier_lieu_anecdote();

select cron.unschedule('anecto-situer-anecdotes')
 where exists (select 1 from cron.job where jobname = 'anecto-situer-anecdotes');
select cron.schedule('anecto-situer-anecdotes', '4,14,24,34,44,54 * * * *', $$select public.situer_anecdotes()$$);

-- 7. Les mesures de l'écran. Jamais de position ni de distance dans `details`.
alter table public.evenements drop constraint if exists evenements_type_check;
alter table public.evenements add constraint evenements_type_check check (type = any (array[
  'rappel_envoye', 'ouverture_push',
  'demande_notif_affichee', 'demande_notif_acceptee', 'demande_notif_refusee', 'demande_notif_email',
  'permission_notif_retiree', 'connu_par_repondu', 'connu_par_passe',
  'partage_propose', 'partage_lance', 'partage_confirme',
  'quiz_affiche', 'quiz_repondu', 'quiz_passe', 'quiz_partage',
  'bilan_ouvert', 'bilan_partage',
  'maj_proposee', 'maj_ouverte', 'maj_plus_tard',
  'autour_affiche', 'autour_refuse', 'autour_lue',
  'autour_ville', 'autour_balade', 'autour_balade_finie'
]));
