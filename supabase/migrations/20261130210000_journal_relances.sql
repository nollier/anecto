-- Journal des relances et règles de Nico, tous canaux confondus.
--
-- Le rappel du soir (`rappels_a_envoyer`) pouvait partir plusieurs soirs
-- d'affilée. Les plafonds vivent ici, pas dans chaque fonction d'envoi :
--   - 2 relances au plus sur 7 jours glissants (intervalle de 7 × 24 h) ;
--   - jamais deux jours civils de suite, ni deux le même jour ;
--   - 3 au plus par période d'inactivité, puis arrêt ;
--   - aucune relance le jour où la personne a ouvert l'app, et le retour
--     remet le compteur de la période à zéro.
--
-- Ouverture et début de période : `max(user_anecdote_history.read_at)`.
-- C'est la première ouverture réelle d'une anecdote, écrite seulement par
-- l'app (`marquer_anecdote_lue`), jamais par le cron. Il n'y a pas d'autre
-- colonne « dernière ouverture » : `evenements` de type `ouverture_push`
-- ne couvre que les ouvertures depuis une notification. Le jour civil se
-- calcule dans `profiles.timezone`, ou `Europe/Paris` s'il manque ou s'il
-- est illisible.
--
-- L'e-mail de retard reste opt-in via `profiles.relances_email` (vrai par
-- défaut : ces messages partent déjà vers les comptes). Le lien de
-- désinscription le passe à faux. Ce drapeau n'est pas dans `peut_relancer` :
-- se désinscrire du mail ne doit pas couper le push. `relances_a_envoyer`
-- l'exige.

create table if not exists public.journal_relances (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  canal text not null check (canal in ('push', 'mail')),
  type text not null check (type in ('rappel_soir', 'relance_retard', 'rappel_vote')),
  envoye_le timestamptz not null,
  meta jsonb
);

comment on table public.journal_relances is
  'Chaque relance réellement partie (push ou mail). Sert les plafonds de peut_relancer. Le client n''y a pas accès.';

comment on column public.journal_relances.canal is
  'push ou mail. Les deux comptent ensemble.';

comment on column public.journal_relances.type is
  'rappel_soir (y compris le créneau du matin), relance_retard, rappel_vote.';

comment on column public.journal_relances.envoye_le is
  'Instant d''acceptation de l''envoi, pas la réservation.';

comment on column public.journal_relances.meta is
  'Contexte libre (jour, anecdote, nombre en attente, numéro de vote).';

create index if not exists journal_relances_user_envoye_idx
  on public.journal_relances (user_id, envoye_le desc);

alter table public.journal_relances enable row level security;

-- Aucune policy : anon et authenticated ne voient aucune ligne. service_role
-- contourne le RLS. Les GRANT ci-dessous retirent aussi l'accès API hérité
-- des privilèges par défaut de Supabase. Ne pas ajouter de policy ouverte.
revoke all on table public.journal_relances from public, anon, authenticated;
grant select, insert on table public.journal_relances to service_role;
grant usage, select on sequence public.journal_relances_id_seq to service_role;

alter table public.profiles
  add column if not exists relances_email boolean not null default true;

comment on column public.profiles.relances_email is
  'false = ne plus recevoir l''e-mail de relance pour retard de lecture. Le push n''est pas concerné. Vrai par défaut ; le lien de désinscription le coupe.';

-- Règles de cadence. Booléen : vrai = on peut envoyer maintenant.
create or replace function public.peut_relancer(user_id uuid, maintenant timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := user_id;
  v_maintenant timestamptz := maintenant;
  v_tz text;
  v_aujourdhui date;
  v_lecture timestamptz;
  v_jour_lecture date;
  v_dernier timestamptz;
  v_jour_dernier date;
  v_semaine int;
  v_periode int;
begin
  if v_user is null or v_maintenant is null then
    return false;
  end if;

  select coalesce(nullif(btrim(p.timezone), ''), 'Europe/Paris')
    into v_tz
    from public.profiles p
   where p.id = v_user;

  if v_tz is null then
    v_tz := 'Europe/Paris';
  end if;

  begin
    v_aujourdhui := (v_maintenant at time zone v_tz)::date;
  exception
    when invalid_parameter_value then
      v_tz := 'Europe/Paris';
      v_aujourdhui := (v_maintenant at time zone v_tz)::date;
  end;

  -- Dernière lecture réelle, pas un envoi du cron. Une lecture datée dans le
  -- futur (horloge fausse) ne compte pas.
  select max(h.read_at)
    into v_lecture
    from public.user_anecdote_history h
   where h.user_id = v_user
     and h.read_at is not null
     and h.read_at <= v_maintenant;

  if v_lecture is not null then
    v_jour_lecture := (v_lecture at time zone v_tz)::date;
    -- Ouverte aujourd'hui : pas de relance, et la période redémarre plus bas
    -- parce que les envois antérieurs à v_lecture sont ignorés.
    if v_jour_lecture >= v_aujourdhui then
      return false;
    end if;
  end if;

  select count(*)::int
    into v_periode
    from public.journal_relances j
   where j.user_id = v_user
     and j.envoye_le <= v_maintenant
     and j.envoye_le > coalesce(v_lecture, '-infinity'::timestamptz);

  if v_periode >= 3 then
    return false;
  end if;

  select count(*)::int
    into v_semaine
    from public.journal_relances j
   where j.user_id = v_user
     and j.envoye_le <= v_maintenant
     and j.envoye_le > v_maintenant - interval '7 days';

  if v_semaine >= 2 then
    return false;
  end if;

  select max(j.envoye_le)
    into v_dernier
    from public.journal_relances j
   where j.user_id = v_user
     and j.envoye_le <= v_maintenant;

  if v_dernier is not null then
    v_jour_dernier := (v_dernier at time zone v_tz)::date;
    if v_aujourdhui - v_jour_dernier <= 1 then
      return false;
    end if;
  end if;

  return true;
end;
$$;

comment on function public.peut_relancer(uuid, timestamptz) is
  'Vrai si une relance (push ou mail) est encore permise. Plafonds communs : 2 sur 7 jours glissants, pas deux jours civils de suite, 3 par période d''inactivité depuis max(user_anecdote_history.read_at), aucune le jour de cette lecture. Fuseau : profiles.timezone, sinon Europe/Paris.';

revoke all on function public.peut_relancer(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.peut_relancer(uuid, timestamptz) to service_role;

-- L'opt-in mail. Le reste de la fonction est celui de
-- 20261022064934_relance_retard_recents_et_cron.sql.
create or replace function public.relances_a_envoyer(p_limit int default 100)
returns table (user_id uuid, email text, ville text, en_attente int)
language sql
stable
security definer
set search_path = public
as $$
  with serie as (
    select h.user_id, count(*)::int as non_lues
      from public.user_anecdote_history h
     where h.read_at is null
       and h.sent_at > coalesce(
             (select max(h2.sent_at) from public.user_anecdote_history h2
               where h2.user_id = h.user_id and h2.read_at is not null),
             '-infinity'::timestamptz
           )
     group by h.user_id
  )
  select p.id, u.email::text, p.city, s.non_lues
    from serie s
    join public.profiles p on p.id = s.user_id
    join auth.users u on u.id = p.id
   where s.non_lues between 5 and 9
     and u.email is not null
     and p.city is not null
     and p.relances_email
     and public.peut_relancer(p.id, now())
     and (
       p.relance_retard_at is null
       or exists (
         select 1 from public.user_anecdote_history h
          where h.user_id = p.id and h.read_at > p.relance_retard_at
       )
     )
   order by s.non_lues desc
   limit greatest(p_limit, 1);
$$;

revoke all on function public.relances_a_envoyer(int) from public, anon, authenticated;
grant execute on function public.relances_a_envoyer(int) to service_role;

-- Lecteurs à pousser pour le vote n°1 : pas encore voté, pas déjà prévenus,
-- jeton push, règles de relance, et avant la clôture du 4 décembre 2026
-- à 23 h 59 heure de Paris (exclusif à minuit, donc 5 décembre 00:00 +01).
-- La campagne en base peut indiquer une fin plus tardive : cette clôture
-- est celle du rappel, elle prime.
create or replace function public.destinataires_rappel_vote(maintenant timestamptz default now())
returns table (user_id uuid, expo_push_token text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.expo_push_token
    from public.campagnes_vote c
    join public.profiles p on p.expo_push_token is not null
   where c.numero = 1
     and $1 >= c.debut
     and $1 < c.fin
     and $1 < timestamptz '2026-12-05 00:00:00+01'
     and not exists (
       select 1 from public.votes v
        where v.user_id = p.id and v.campagne_id = c.id
     )
     and not exists (
       select 1 from public.journal_relances j
        where j.user_id = p.id
          and j.canal = 'push'
          and j.type = 'rappel_vote'
     )
     and public.peut_relancer(p.id, $1);
$$;

comment on function public.destinataires_rappel_vote(timestamptz) is
  'Push unique du vote n°1, filtré par peut_relancer. Personne après le 4 décembre 2026 23 h 59 heure de Paris. Pas de cron : voir supabase/manuel/rappel-vote.cron.sql.';

revoke all on function public.destinataires_rappel_vote(timestamptz) from public, anon, authenticated;
grant execute on function public.destinataires_rappel_vote(timestamptz) to service_role;
