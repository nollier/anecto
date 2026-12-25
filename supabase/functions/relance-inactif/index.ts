// Relance « Ton anecdote t'attend » des lecteurs qui ne lisent plus.
//
// `inactifs_a_relancer()` décide qui relancer : 3, 7 puis 14 jours sans
// lecture, une relance par palier, seulement s'il y a une anecdote à lire, et
// dans les plafonds communs de `peut_relancer`. Ici on envoie : push si le
// téléphone a un jeton, email si les relances email sont acceptées. Les deux
// canaux partent ensemble et ne comptent que pour une relance dans le journal,
// sinon un seul passage épuiserait le plafond de la semaine.
//
// Le journal n'est écrit qu'après un envoi réussi : un échec repart au
// passage suivant au lieu de se perdre. Sans réglages SMTP, le push part
// quand même.
//
// Appelée une fois par jour par pg_cron (`declencher_relance_inactif`), avec
// le secret admin.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { entetesDesinscription, lienDesinscriptionRelance } from './jeton.ts';
import { lireReglages, ouvrirEnvoi } from './mail.ts';
import { mailRelance, pushRelance } from './message.ts';
import { corsHeaders, fail, json } from './http.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SECRET_DESINSCRIPTION = Deno.env.get('ANECTO_DESINSCRIPTION_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;
const MAX_PAR_PASSAGE = 200;

interface Inactif {
  user_id: string;
  email: string | null;
  expo_push_token: string | null;
  ville: string;
  jours: number;
  palier: number;
}

interface Ticket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

async function envoyerLot(messages: unknown[]): Promise<Ticket[]> {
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
  const corps = await res.json();
  return (corps.data ?? []) as Ticket[];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const maintenant = new Date().toISOString();
  const problemes: string[] = [];

  const { data, error } = await supabase.rpc('inactifs_a_relancer', { p_limit: MAX_PAR_PASSAGE });
  if (error) {
    console.error('inactifs_a_relancer', error);
    return json({ error: error.message }, 500);
  }
  const inactifs = (data ?? []) as Inactif[];
  if (inactifs.length === 0) return json({ relances: 0 });

  const touches = new Map<string, { inactif: Inactif; canaux: ('push' | 'mail')[] }>();
  const marquer = (r: Inactif, canal: 'push' | 'mail') => {
    const deja = touches.get(r.user_id);
    if (deja) deja.canaux.push(canal);
    else touches.set(r.user_id, { inactif: r, canaux: [canal] });
  };

  // 1. Push.
  const avecJeton = inactifs.filter((r) => r.expo_push_token);
  const nouveauxTickets: { id: string; expo_push_token: string }[] = [];
  const jetonsMorts: string[] = [];

  for (let i = 0; i < avecJeton.length; i += EXPO_BATCH_SIZE) {
    const lot = avecJeton.slice(i, i + EXPO_BATCH_SIZE);
    const messages = lot.map((r) => ({
      to: r.expo_push_token,
      ...pushRelance(r.ville, r.palier),
      sound: 'default',
      data: { type: 'relance', palier: r.palier },
    }));
    let tickets: Ticket[];
    try {
      tickets = await envoyerLot(messages);
    } catch (err) {
      problemes.push(`Lot push ${i / EXPO_BATCH_SIZE} : ${err}`);
      continue;
    }
    tickets.forEach((ticket, index) => {
      const r = lot[index];
      if (!r) return;
      if (ticket.status === 'ok') {
        marquer(r, 'push');
        if (ticket.id) nouveauxTickets.push({ id: ticket.id, expo_push_token: r.expo_push_token! });
        return;
      }
      problemes.push(`push ${r.user_id} : ${ticket.message ?? 'erreur Expo'}`);
      if (ticket.details?.error === 'DeviceNotRegistered') jetonsMorts.push(r.expo_push_token!);
    });
  }

  // 2. Email.
  const avecEmail = inactifs.filter((r) => r.email);
  const reglages = lireReglages();
  if (avecEmail.length > 0 && (!reglages || !SECRET_DESINSCRIPTION)) {
    problemes.push('Email non envoyé : réglages SMTP ou ANECTO_DESINSCRIPTION_SECRET manquants.');
  } else if (avecEmail.length > 0 && reglages && SECRET_DESINSCRIPTION) {
    const base = `${SUPABASE_URL}/functions/v1`;
    try {
      const envoi = await ouvrirEnvoi(reglages);
      try {
        for (const r of avecEmail) {
          try {
            const lien = await lienDesinscriptionRelance(base, r.user_id, SECRET_DESINSCRIPTION);
            const { sujet, texte, html } = mailRelance(r.ville, r.palier, lien);
            await envoi.envoyer(r.email!, sujet, texte, html, entetesDesinscription(lien));
            marquer(r, 'mail');
          } catch (err) {
            console.error(`Email ${r.user_id}`, err);
            problemes.push(`mail ${r.user_id} : ${err}`);
          }
        }
      } finally {
        await envoi.fermer().catch((err) => console.error('Fermeture SMTP', err));
      }
    } catch (err) {
      problemes.push(`Connexion SMTP : ${err}`);
    }
  }

  // 3. Traces : une ligne de journal par lecteur touché, quel que soit le
  // nombre de canaux.
  const lignes = [...touches.values()].map(({ inactif, canaux }) => ({
    user_id: inactif.user_id,
    canal: canaux.includes('push') ? 'push' : 'mail',
    type: 'relance_inactif',
    envoye_le: maintenant,
    meta: { palier: inactif.palier, jours: inactif.jours, canaux },
  }));
  if (lignes.length > 0) {
    const { error: journal } = await supabase.from('journal_relances').insert(lignes);
    if (journal) problemes.push(`journal_relances : ${journal.message}`);
  }
  if (nouveauxTickets.length > 0) {
    const { error: tickets } = await supabase.from('push_tickets').insert(nouveauxTickets);
    if (tickets) problemes.push(`push_tickets : ${tickets.message}`);
  }
  if (jetonsMorts.length > 0) {
    await supabase.from('profiles').update({ expo_push_token: null }).in('expo_push_token', jetonsMorts);
  }

  const bilan = {
    candidats: inactifs.length,
    relances: lignes.length,
    push: lignes.filter((l) => l.meta.canaux.includes('push')).length,
    mail: lignes.filter((l) => l.meta.canaux.includes('mail')).length,
    problemes: problemes.slice(0, 50),
  };
  if (problemes.length > 0) console.error('relance-inactif', bilan);
  return json(bilan);
});
