\set ON_ERROR_STOP on
-- Sans secret ni jeton : aucun envoi, et le compte se crée quand même.
insert into auth.users values ('00000000-0000-0000-0000-000000000001', 'Admin@Example.com');
insert into public.profiles values ('00000000-0000-0000-0000-000000000001', 'Paris', 'ExponentPushToken[admin]');
insert into auth.users values ('00000000-0000-0000-0000-000000000002', 'a@example.com');
insert into public.profiles values ('00000000-0000-0000-0000-000000000002', 'Lille', null);
do $$ begin
  assert (select count(*) from net.envois) = 0, 'aucun envoi sans secret';
end $$;

-- Secret posé (casse et espaces différents) : un envoi, au seul jeton admin.
insert into vault.decrypted_secrets values ('anecto_admin_email', ' admin@example.com ');
insert into auth.users values ('00000000-0000-0000-0000-000000000003', 'b@example.com');
insert into public.profiles values ('00000000-0000-0000-0000-000000000003', 'Saint-Malo', 'ExponentPushToken[autre]');
do $$
declare e record;
begin
  assert (select count(*) from net.envois) = 1, 'un envoi attendu';
  select * into e from net.envois;
  assert e.url = 'https://exp.host/--/api/v2/push/send', 'url Expo';
  assert e.body->>'to' = 'ExponentPushToken[admin]', 'destinataire = admin uniquement';
  assert e.body->>'title' = 'Nouveau compte - SAINT-MALO', 'libellé : ' || (e.body->>'title');
  assert e.body ? 'body' = false, 'aucune donnée personnelle dans le push';
end $$;

-- Admin sans jeton (déconnecté) : rien ne part, rien ne casse.
update public.profiles set expo_push_token = null where id = '00000000-0000-0000-0000-000000000001';
insert into auth.users values ('00000000-0000-0000-0000-000000000004', 'c@example.com');
insert into public.profiles values ('00000000-0000-0000-0000-000000000004', 'Dax', null);
do $$ begin
  assert (select count(*) from net.envois) = 1, 'pas de nouvel envoi sans jeton admin';
end $$;

-- Panne de pg_net : le compte se crée quand même.
update public.profiles set expo_push_token = 'ExponentPushToken[admin]' where id = '00000000-0000-0000-0000-000000000001';
drop function net.http_post(text, jsonb, jsonb, int);
insert into auth.users values ('00000000-0000-0000-0000-000000000005', 'd@example.com');
insert into public.profiles values ('00000000-0000-0000-0000-000000000005', 'Pau', null);
do $$ begin
  assert exists (select 1 from public.profiles where city = 'Pau'), 'compte créé malgré la panne';
end $$;

-- L'app ne peut pas appeler l'envoi.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.prevenir_admin_nouveau_compte(text)', 'execute'), 'authenticated';
  assert not has_function_privilege('anon', 'public.jeton_push_admin()', 'execute'), 'anon';
end $$;
