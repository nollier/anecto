-- FICHIER NON APPLIQUÉ.
--
-- Ne pas déplacer dans supabase/migrations et ne pas l'exécuter pendant le
-- déploiement du journal. Il programme le rappel push du vote n°1.
--
-- À lancer à la main dans le SQL editor, une fois que :
--   1. la migration 20261130210000_journal_relances est appliquée ;
--   2. la fonction Edge `rappel-vote` est déployée ;
--   3. un appel avec {"dry_run":true} a renvoyé un nombre cohérent.
--
-- Mercredi 2 décembre 2026, vers 9 h 00 heure de Paris.
-- En décembre la France est à UTC+1, donc 8 h 00 UTC.
-- pg_cron n'a pas d'année : l'expression retombe chaque 2 décembre.
-- `destinataires_rappel_vote` ne renvoie plus personne après le 4 décembre
-- 2026 à 23 h 59 (heure de Paris), donc un oubli l'année suivante n'envoie
-- rien. Pour retirer le job ensuite :
--   select cron.unschedule('anecto-rappel-vote');

create or replace function public.declencher_rappel_vote()
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.destinataires_rappel_vote(now())) then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'anecto_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'anecto_admin_secret';
  if v_url is null or v_secret is null then
    raise exception 'Secrets anecto_functions_url / anecto_admin_secret absents de Vault';
  end if;

  return net.http_post(
    url := v_url || '/rappel-vote',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-anecto-admin-secret', v_secret
    ),
    body := '{"dry_run":false}'::jsonb,
    timeout_milliseconds := 150000
  );
end;
$$;

revoke all on function public.declencher_rappel_vote() from public, anon, authenticated;

select cron.unschedule('anecto-rappel-vote')
 where exists (select 1 from cron.job where jobname = 'anecto-rappel-vote');

select cron.schedule(
  'anecto-rappel-vote',
  '0 8 2 12 *',
  $$select public.declencher_rappel_vote()$$
);
