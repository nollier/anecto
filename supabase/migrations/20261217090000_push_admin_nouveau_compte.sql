-- Push à l'administrateur à chaque nouveau compte : « Nouveau compte - VILLE ».
--
-- Le profil naît quand le lecteur choisit sa ville (`city` est not null) :
-- c'est donc l'insertion dans `profiles`, et non dans `auth.users`, qui
-- porte l'information utile.
--
-- Un seul destinataire, désigné côté serveur et jamais par l'app : l'adresse
-- du compte administrateur est lue dans Vault (`anecto_admin_email`). Le dépôt
-- est public, elle n'a rien à faire dans le code. Le jeton Expo est celui
-- que ce compte a enregistré sur son téléphone, via `enregistrer_jeton_push`.
--
-- Le push ne porte que la ville : il s'affiche sur un écran verrouillé.
-- L'adresse du nouveau compte reste au rapport du matin.
--
-- Mise en place (une fois) :
--   select vault.create_secret('<adresse du compte admin>', 'anecto_admin_email');

-- 1. Le jeton du compte administrateur, ou null.
create or replace function public.jeton_push_admin()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.expo_push_token
    from public.profiles p
    join auth.users u on u.id = p.id
   where lower(u.email) = (
           select lower(trim(decrypted_secret))
             from vault.decrypted_secrets
            where name = 'anecto_admin_email'
            limit 1
         )
     and coalesce(p.expo_push_token, '') <> ''
   limit 1;
$$;

revoke execute on function public.jeton_push_admin() from public, anon, authenticated;

-- 2. L'envoi. pg_net est asynchrone : la requête part après la transaction,
--    sans la ralentir.
create or replace function public.prevenir_admin_nouveau_compte(p_ville text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_jeton text := public.jeton_push_admin();
  v_request_id bigint;
begin
  if v_jeton is null then
    return null;
  end if;

  select net.http_post(
           url := 'https://exp.host/--/api/v2/push/send',
           headers := jsonb_build_object(
             'Content-Type', 'application/json',
             'Accept', 'application/json'
           ),
           body := jsonb_build_object(
             'to', v_jeton,
             'title', 'Nouveau compte - ' || upper(coalesce(nullif(trim(p_ville), ''), 'ville inconnue')),
             'sound', 'default',
             'data', jsonb_build_object('type', 'nouveau_compte')
           ),
           timeout_milliseconds := 10000
         ) into v_request_id;

  return v_request_id;
end;
$$;

revoke execute on function public.prevenir_admin_nouveau_compte(text) from public, anon, authenticated;

-- 3. Le trigger. Il avale ses erreurs : une alerte manquée ne doit jamais
--    empêcher quelqu'un de créer son compte.
create or replace function public.profiles_apres_insertion_admin()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  begin
    perform public.prevenir_admin_nouveau_compte(new.city);
  exception when others then
    raise warning 'Push admin nouveau compte non envoyé : %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists profiles_push_admin on public.profiles;
create trigger profiles_push_admin
  after insert on public.profiles
  for each row execute function public.profiles_apres_insertion_admin();
