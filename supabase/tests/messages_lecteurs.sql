insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'lea@exemple.fr'),
  ('00000000-0000-0000-0000-000000000002', null);
insert into public.anecdotes values ('00000000-0000-0000-0000-0000000000a1', 'Lille', 'La Bourse');
insert into public.feedback (user_id, anecdote_id, type, comment, created_at, reponse_envoyee_at) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'incomplete', 'À corriger', '2026-12-25', null),
  ('00000000-0000-0000-0000-000000000001', null, 'propose', 'Déjà répondu', '2026-12-25', '2026-12-25'),
  ('00000000-0000-0000-0000-000000000001', null, 'adore', ' ', '2026-12-25', null),
  ('00000000-0000-0000-0000-000000000001', null, 'propose', 'Ancien', '2026-12-01', null),
  ('00000000-0000-0000-0000-000000000002', null, 'propose', 'Sans adresse', '2026-12-25', null);
insert into public.idees (user_id, categorie, texte, cree_at) values
  ('00000000-0000-0000-0000-000000000001', 'autre', 'Lire hors connexion', '2026-12-24 17:40+00');

do $$
declare v_jeton uuid;
begin
  assert public.relever_messages_app() = 2, 'un retour et une idée attendus';
  assert public.relever_messages_app() = 0, 'un second passage ne double rien';
  assert (select sujet from public.messages_lecteurs where source = 'retour') = 'Lille, La Bourse';

  begin
    update public.messages_lecteurs set statut = 'pret' where source = 'idee';
    raise exception 'prêt sans brouillon accepté';
  exception when check_violation then null;
  end;
  update public.messages_lecteurs set statut = 'notifie', brouillon = 'Merci' where source = 'retour';

  -- Réponse partie par le lien immédiat.
  update public.feedback set reponse_envoyee_at = now() where comment = 'À corriger';
  perform public.relever_messages_app();
  assert (select statut from public.messages_lecteurs where source = 'retour') = 'envoye';

  insert into vault.decrypted_secrets values
    ('anecto_functions_url', 'http://f'), ('anecto_admin_secret', 's'), ('anecto_admin_email', 'admin@exemple.fr');
  perform public.declencher_messages_lecteurs('prevenir');
  assert (select url || (body ->> 'action') || (body ->> 'destinataire') from net.envois)
    = 'http://f/messages-lecteursprevenir' || 'admin@exemple.fr';
  perform public.declencher_alerte_retours();
  assert (select url || (body ->> 'action') || (body ->> 'destinataire') from net.envois order by id desc limit 1)
    = 'http://f/messages-lecteursalerteradmin@exemple.fr';
  begin
    perform public.declencher_messages_lecteurs('envoyer');
    raise exception 'action interdite acceptée';
  exception when raise_exception then
    assert sqlerrm like 'Action inconnue%', sqlerrm;
  end;

  assert not has_table_privilege('authenticated', 'public.messages_lecteurs', 'select');
  assert not has_table_privilege('anon', 'public.messages_lecteurs', 'select');
  assert not has_function_privilege('authenticated', 'public.relever_messages_app()', 'execute');
  assert not has_function_privilege('anon', 'public.declencher_messages_lecteurs(text)', 'execute');

  assert has_function_privilege('service_role', 'public.declencher_messages_lecteurs(text)', 'execute');
  assert not has_function_privilege('authenticated', 'public.declencher_alerte_retours()', 'execute');

  delete from auth.users where email = 'lea@exemple.fr';
  assert (select count(*) from public.messages_lecteurs) = 0, 'le compte supprimé emporte ses messages';
end $$;
