// Envoi quotidien. Appelée toutes les 15 minutes par pg_cron, via
// declencher_envoi_notifications() qui lit les secrets dans Vault.
//
// La notification ne porte pas l'anecdote : elle l'annonce. Le texte entier
// tenait dans un push, mais il fallait déplier la notification pour le lire,
// et une fois lu il n'y avait plus aucune raison d'ouvrir l'app — donc plus
// d'historique, plus de source à vérifier, plus de retours. L'amorce nomme la
// ville et le titre du jour, et s'arrête là.
//
// Chaque exécution laisse une trace dans `notification_runs` — sinon un cron
// en panne est invisible jusqu'au premier désabonnement.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import { texteRappel } from './rappel.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const EXPO_RECEIPTS_BATCH = 300; // limite conseillée par Expo
// Expo conseille d'attendre au moins 15 minutes avant de lire un accusé.
const DELAI_ACCUSE_MS = 15 * 60 * 1000;
const EXPO_BATCH_SIZE = 100; // limite de l'API Expo
const FENETRE_MINUTES = 15; // doit correspondre au pas du cron

// Quatre ouvertures en rotation : la même phrase tous les soirs finirait par
// ne plus être lue. L'index vient du quantième, donc tout le monde reçoit la
// même formulation le même jour.
const OUVERTURES = [
  (ville: string) => `C'est l'heure de ton anecdote sur ${ville}`,
  (ville: string) => `Ton anecdote du jour sur ${ville}`,
  (ville: string) => `${ville} comme tu ne la connais pas`,
  (ville: string) => `Une histoire de ${ville} t'attend`,
];

function amorce(ville: string, titre: string, quiz: boolean): { title: string; body: string } {
  // Jour de quiz : on annonce la question, pas le titre, qui pourrait
  // trahir la réponse.
  if (quiz) {
    return {
      title: `Vrai ou faux : une question sur ${ville} t'attend`,
      body: "Réponds, puis découvre l'histoire du jour.",
    };
  }
  const jour = Math.floor(Date.now() / 86_400_000);
  return {
    title: OUVERTURES[jour % OUVERTURES.length](ville),
    body: `Aujourd'hui, on découvre « ${titre} ».`,
  };
}

interface Rappel {
  user_id: string;
  expo_push_token: string;
  jour: string;
  anecdote_id: string;
  ville: string;
}

interface Cible {
  user_id: string;
  expo_push_token: string;
  jour: string;
}

interface Message {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: { type: 'quotidien' | 'rappel'; anecdoteId: string; jour?: string };
}

interface Ticket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

async function envoyerLot(messages: Message[]): Promise<Ticket[]> {
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
    },
    body: JSON.stringify(messages),
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    throw new Error(`Expo ${res.status} : ${(await res.text()).slice(0, 300)}`);
  }

  const payload = await res.json();
  return (payload?.data ?? []) as Ticket[];
}

interface Accuse {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/**
 * Lit les accusés de livraison des tickets du passage précédent.
 *
 * Un ticket « ok » ne dit pas que le téléphone a reçu la notification : Apple
 * ou Google peuvent la refuser ensuite (clé APNs/FCM expirée, jeton révoqué).
 * Seul l'accusé le dit. Les erreurs remontent dans `problemes`, donc dans
 * `notification_runs`, au lieu de disparaître.
 */
async function lireAccuses(
  supabase: ReturnType<typeof createClient>,
  problemes: string[],
  jetonsMorts: string[]
): Promise<{ lus: number; erreurs: Record<string, number> }> {
  const erreurs: Record<string, number> = {};
  const limite = new Date(Date.now() - DELAI_ACCUSE_MS).toISOString();
  const { data: tickets, error } = await supabase
    .from('push_tickets')
    .select('id, expo_push_token')
    .lt('created_at', limite)
    .limit(1000);
  if (error) {
    problemes.push(`push_tickets : ${error.message}`);
    return { lus: 0, erreurs };
  }
  const liste = (tickets ?? []) as { id: string; expo_push_token: string }[];
  let lus = 0;

  for (let i = 0; i < liste.length; i += EXPO_RECEIPTS_BATCH) {
    const lot = liste.slice(i, i + EXPO_RECEIPTS_BATCH);
    let accuses: Record<string, Accuse>;
    try {
      const res = await fetch(EXPO_RECEIPTS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ids: lot.map((t) => t.id) }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`Expo ${res.status} : ${(await res.text()).slice(0, 300)}`);
      accuses = ((await res.json())?.data ?? {}) as Record<string, Accuse>;
    } catch (err) {
      problemes.push(`Accusés : ${err}`);
      continue; // on retentera au passage suivant
    }

    for (const t of lot) {
      const a = accuses[t.id];
      if (!a) continue; // pas encore disponible (ou expiré, purgé plus bas)
      lus++;
      if (a.status === 'error') {
        const code = a.details?.error ?? 'inconnu';
        erreurs[code] = (erreurs[code] ?? 0) + 1;
        if (erreurs[code] <= 3) {
          problemes.push(`accusé ${t.expo_push_token} : ${code} ${a.message ?? ''}`.trim());
        }
        if (code === 'DeviceNotRegistered') jetonsMorts.push(t.expo_push_token);
      }
    }

    const traites = lot.filter((t) => accuses[t.id]).map((t) => t.id);
    if (traites.length > 0) {
      await supabase.from('push_tickets').delete().in('id', traites);
    }
  }

  // Expo garde les accusés 24 h : au-delà, un ticket ne sera plus jamais lu.
  await supabase
    .from('push_tickets')
    .delete()
    .lt('created_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString());

  return { lus, erreurs };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return fail('Méthode non supportée.', 405);
  }
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const { data: cibles, error: ciblesError } = await supabase.rpc('profiles_a_notifier', {
    p_window_minutes: FENETRE_MINUTES,
  });

  if (ciblesError) {
    console.error('profiles_a_notifier', ciblesError);
    return json({ error: ciblesError.message }, 500);
  }

  const dus = (cibles ?? []) as Cible[];
  const messages: Message[] = [];
  const problemes: string[] = [];
  const jetonsMorts: string[] = [];

  const accuses = await lireAccuses(supabase, problemes, jetonsMorts);

  for (const cible of dus) {
    // Réserve l'anecdote du jour et incrémente le compteur, dans la même
    // transaction que l'écriture d'historique.
    const { data, error } = await supabase.rpc('get_daily_anecdote_for', {
      p_user: cible.user_id,
    });

    if (error) {
      problemes.push(`${cible.user_id} : ${error.message}`);
      continue;
    }
    // Une fonction SQL qui renvoie un type composite « null » arrive ici
    // comme un objet aux champs tous nuls : on teste l'id, pas l'objet.
    if (!data || !data.id) {
      // Stock épuisé pour sa ville : ce n'est pas une erreur, c'est un
      // manque de contenu. On le compte pour pouvoir le voir venir.
      problemes.push(`${cible.user_id} : aucune anecdote disponible`);
      continue;
    }

    // Réserve la notification du jour avant l'envoi : la clé primaire
    // (user_id, jour) empêche un doublon si deux passages se chevauchent.
    // L'historique ne sert plus d'anti-doublon : avoir ouvert l'app plus tôt
    // ne doit pas supprimer la notification.
    const { data: reserve, error: reserveError } = await supabase
      .from('notifications_quotidiennes')
      .upsert(
        { user_id: cible.user_id, jour: cible.jour, anecdote_id: data.id },
        { onConflict: 'user_id,jour', ignoreDuplicates: true }
      )
      .select('user_id');
    if (reserveError) {
      problemes.push(`${cible.user_id} : ${reserveError.message}`);
      continue;
    }
    if (!reserve || reserve.length === 0) continue; // déjà notifié

    const { title, body } = amorce(
      data.city,
      data.title,
      !!data.quiz_affirmation && typeof data.quiz_reponse === 'boolean'
    );

    messages.push({
      to: cible.expo_push_token,
      title,
      body,
      sound: 'default',
      data: { type: 'quotidien', anecdoteId: data.id },
    });
  }

  // Second passage : le rappel du soir (ou du lendemain matin) pour qui n'a
  // pas ouvert l'anecdote du jour. `rappels_a_envoyer` décide qui est en
  // retard ; `peut_relancer` applique les plafonds communs (pas deux jours
  // de suite, 2 sur 7 jours, 3 par période d'inactivité, rien le jour d'une
  // ouverture). La ligne de `rappels_push` n'est réservée qu'après ce feu
  // vert, et sa clé primaire garantit un rappel par jour au plus.
  const rappelsPartis: Rappel[] = [];
  let rappelsEcartes = 0;
  const maintenantRelance = new Date().toISOString();
  const { data: rappels, error: rappelsError } = await supabase.rpc('rappels_a_envoyer', {
    p_window_minutes: FENETRE_MINUTES,
  });
  if (rappelsError) {
    problemes.push(`rappels_a_envoyer : ${rappelsError.message}`);
  }

  for (const r of (rappels ?? []) as Rappel[]) {
    const { data: autorise, error: regle } = await supabase.rpc('peut_relancer', {
      user_id: r.user_id,
      maintenant: maintenantRelance,
    });
    if (regle) {
      problemes.push(`peut_relancer ${r.user_id} : ${regle.message}`);
      continue;
    }
    if (autorise !== true) {
      rappelsEcartes++;
      continue;
    }

    const { data: reserve, error } = await supabase
      .from('rappels_push')
      .upsert(
        { user_id: r.user_id, jour: r.jour, anecdote_id: r.anecdote_id },
        { onConflict: 'user_id,jour', ignoreDuplicates: true }
      )
      .select('user_id');
    if (error) {
      problemes.push(`rappel ${r.user_id} : ${error.message}`);
      continue;
    }
    if (!reserve || reserve.length === 0) continue; // déjà rappelé

    const { title, body } = texteRappel(r.ville, r.user_id, r.jour);
    messages.push({
      to: r.expo_push_token,
      title,
      body,
      sound: 'default',
      data: { type: 'rappel', anecdoteId: r.anecdote_id, jour: r.jour },
    });
    rappelsPartis.push(r);
  }

  let envoyes = 0;
  const nouveauxTickets: { id: string; expo_push_token: string }[] = [];
  const rappelsOk = new Set<string>();

  for (let i = 0; i < messages.length; i += EXPO_BATCH_SIZE) {
    const lot = messages.slice(i, i + EXPO_BATCH_SIZE);
    let tickets: Ticket[];

    try {
      tickets = await envoyerLot(lot);
    } catch (err) {
      problemes.push(`Lot ${i / EXPO_BATCH_SIZE} : ${err}`);
      continue;
    }

    tickets.forEach((ticket, index) => {
      if (ticket.status === 'ok') {
        envoyes++;
        if (ticket.id) nouveauxTickets.push({ id: ticket.id, expo_push_token: lot[index].to });
        if (lot[index].data.type === 'rappel') rappelsOk.add(lot[index].to);
        return;
      }
      problemes.push(`${lot[index].to} : ${ticket.message ?? 'erreur Expo'}`);
      // Appareil désinstallé ou jeton révoqué : le garder ferait échouer
      // chaque envoi suivant.
      if (ticket.details?.error === 'DeviceNotRegistered') {
        jetonsMorts.push(lot[index].to);
      }
    });
  }

  // Mesure : un événement par rappel réellement accepté par Expo.
  const evenements = rappelsPartis
    .filter((r) => rappelsOk.has(r.expo_push_token))
    .map((r) => ({
      user_id: r.user_id,
      type: 'rappel_envoye',
      details: { jour: r.jour, anecdote_id: r.anecdote_id },
    }));
  if (evenements.length > 0) {
    const { error } = await supabase.from('evenements').insert(evenements);
    if (error) problemes.push(`evenements : ${error.message}`);
    const { error: journal } = await supabase.from('journal_relances').insert(
      rappelsPartis
        .filter((r) => rappelsOk.has(r.expo_push_token))
        .map((r) => ({
          user_id: r.user_id,
          canal: 'push',
          type: 'rappel_soir',
          envoye_le: new Date().toISOString(),
          meta: { jour: r.jour, anecdote_id: r.anecdote_id },
        })),
    );
    if (journal) problemes.push(`journal_relances : ${journal.message}`);
  }

  if (nouveauxTickets.length > 0) {
    const { error } = await supabase.from('push_tickets').insert(nouveauxTickets);
    if (error) problemes.push(`push_tickets : ${error.message}`);
  }

  if (jetonsMorts.length > 0) {
    await supabase
      .from('profiles')
      .update({ expo_push_token: null })
      .in('expo_push_token', jetonsMorts);
  }

  const bilan = {
    due_count: dus.length,
    sent_count: envoyes,
    error_count: problemes.length,
    details:
      problemes.length > 0 || evenements.length > 0 || accuses.lus > 0 || rappelsEcartes > 0
        ? {
            rappels_envoyes: evenements.length,
            rappels_ecartes: rappelsEcartes,
            accuses_lus: accuses.lus,
            accuses_erreurs: accuses.erreurs,
            problemes: problemes.slice(0, 50),
          }
        : null,
  };

  await supabase.from('notification_runs').insert(bilan);

  return json({ ...bilan, jetons_nettoyes: jetonsMorts.length });
});
