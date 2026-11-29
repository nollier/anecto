-- Accusés de livraison Expo (« receipts »).
--
-- Un ticket « ok » d'Expo veut seulement dire qu'Expo a reçu le message. La
-- livraison réelle vers Apple (APNs) ou Google (FCM) se lit plus tard, via
-- getReceipts. Sans ça, une clé APNs/FCM expirée ou révoquée coupe toutes les
-- notifications sans aucune trace : le bilan affiche « envoyé ».
--
-- Chaque ticket accepté est noté ici ; le passage suivant du cron lit son
-- accusé, journalise l'erreur éventuelle dans `notification_runs`, puis
-- supprime la ligne.

create table if not exists public.push_tickets (
  id text primary key,
  expo_push_token text not null,
  created_at timestamptz not null default now()
);

create index if not exists push_tickets_created_at_idx on public.push_tickets (created_at);

-- Aucune politique : seul le service (cron) y touche.
alter table public.push_tickets enable row level security;
