-- Alerte immédiate, avec un brouillon rédigé par Claude, pour les retours, les
-- idées et les emails. Remplace notify-feedback, qui n'est plus appelée.
--
-- Les déclencheurs de `feedback` et `idees` et le cron de quinze minutes
-- passent déjà par declencher_alerte_retours : il suffit de la rediriger.

alter table public.messages_lecteurs
  -- Quand la tâche Claude a été lancée pour ce message.
  add column lance_at timestamptz,
  -- Clé à usage unique avec laquelle elle dépose son brouillon.
  add column cle_depot uuid unique;

create or replace function public.declencher_messages_lecteurs(p_action text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
  v_email text;
  v_request_id bigint;
begin
  if p_action is null or p_action not in ('alerter', 'relever', 'prevenir') then
    raise exception 'Action inconnue : %', p_action;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  select decrypted_secret into v_email from vault.decrypted_secrets where name = 'anecto_admin_email';
  if v_url is null or v_secret is null or v_email is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret / anecto_admin_email absents de Vault';
  end if;

  select net.http_post(
           url := v_url || '/messages-lecteurs',
           headers := jsonb_build_object(
             'Content-Type', 'application/json',
             'x-anecto-admin-secret', v_secret
           ),
           body := jsonb_build_object('action', p_action, 'destinataire', v_email),
           timeout_milliseconds := 120000
         ) into v_request_id;
  return v_request_id;
end;
$$;

-- La fonction Edge prévient Nico dès que le brouillon est déposé.
grant execute on function public.declencher_messages_lecteurs(text) to service_role;

create or replace function public.declencher_alerte_retours()
returns bigint
language sql
security definer
set search_path = public
as $$
  select public.declencher_messages_lecteurs('alerter');
$$;
