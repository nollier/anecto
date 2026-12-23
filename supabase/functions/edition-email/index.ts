// L'anecdote du jour par email, avec ou sans notification
// (`profiles.email_quotidien`, actif au départ).
//
// Appelée toutes les 15 minutes par pg_cron, via `declencher_editions_email`.
// `editions_a_envoyer` décide à qui écrire. La ligne de `editions_email` est
// réservée avant l'envoi : sa clé (user_id, jour) empêche un doublon si deux
// passages se chevauchent. Un envoi en échec rend sa réservation.
//
// `{"essai": "<user_id>"}` envoie tout de suite l'email du jour à ce seul
// compte, sans rien réserver : pour juger la mise en page dans une vraie boîte.
// `"anecdote": "<id>"` en montre une autre que la sienne du jour.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import { entetesDesinscription, lienDesinscriptionEdition } from './jeton.ts';
import { lireReglages, ouvrirEnvoi } from './mail.ts';
import { type AnecdoteDuJour, messageEdition, type PhotoDuJour } from './message.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SECRET_DESINSCRIPTION = Deno.env.get('ANECTO_DESINSCRIPTION_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const FENETRE_MINUTES = 15; // doit correspondre au pas du cron

interface Cible {
  user_id: string;
  email: string;
  jour: string;
}

/** La photo publiée, ou null. Une lecture en échec n'empêche pas l'email. */
async function photoDe(supabase: SupabaseClient, anecdoteId: string): Promise<PhotoDuJour | null> {
  const { data, error } = await supabase
    .from('anecdote_images')
    .select('url, largeur, hauteur, auteur, licence, url_source, texte_alternatif, legende')
    .eq('anecdote_id', anecdoteId)
    .eq('statut', 'publiee')
    .is('apercu_pour', null)
    .maybeSingle();
  if (error) console.error('Photo illisible', anecdoteId, error.message);
  return (data as PhotoDuJour | null) ?? null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }
  // Vérifié avant toute réservation : sans lien de désinscription ou sans
  // SMTP, rien ne doit être servi ni marqué comme envoyé.
  if (!SECRET_DESINSCRIPTION) return fail('Secret ANECTO_DESINSCRIPTION_SECRET manquant.', 500);
  const reglages = lireReglages();
  if (!reglages) {
    return fail('Configuration SMTP incomplète : SMTP_HOST, SMTP_USER et SMTP_PASS sont requis.', 500);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const base = `${SUPABASE_URL}/functions/v1`;

  const corps = await req.json().catch(() => null);
  // La présence du champ suffit à sortir : un essai mal rempli ne doit jamais
  // se transformer en envoi à tous.
  if (corps && typeof corps === 'object' && 'essai' in corps) {
    if (typeof corps.essai !== 'string') return fail('Compte manquant.', 400);
    const [{ data: compte, error: inconnu }, { data: anecdote, error: lecture }] = await Promise.all([
      supabase.auth.admin.getUserById(corps.essai),
      typeof corps.anecdote === 'string'
        ? supabase.from('anecdotes').select('*').eq('id', corps.anecdote).eq('status', 'validated').maybeSingle()
        : supabase.rpc('get_daily_anecdote_for', { p_user: corps.essai }),
    ]);
    if (inconnu || !compte.user?.email) return fail('Compte introuvable, ou sans adresse.', 404);
    if (lecture || !anecdote?.id) return fail('Aucune anecdote pour ce compte.', 404);

    const envoi = await ouvrirEnvoi(reglages);
    try {
      const lien = await lienDesinscriptionEdition(base, corps.essai, SECRET_DESINSCRIPTION);
      const photo = await photoDe(supabase, anecdote.id);
      const { sujet, texte, html } = messageEdition(anecdote as AnecdoteDuJour, lien, photo);
      await envoi.envoyer(compte.user.email, sujet, texte, html, entetesDesinscription(lien));
    } catch (err) {
      console.error('edition-email, essai', err);
      return json({ error: String(err) }, 502);
    } finally {
      await envoi.fermer().catch((err) => console.error('Fermeture SMTP', err));
    }
    return json({ essai: true, envoyes: 1 });
  }

  const { data, error } = await supabase.rpc('editions_a_envoyer', {
    p_window_minutes: FENETRE_MINUTES,
  });
  if (error) {
    console.error('editions_a_envoyer', error);
    return json({ error: error.message }, 500);
  }

  const cibles = (data ?? []) as Cible[];
  if (cibles.length === 0) return json({ dus: 0, envoyes: 0 });

  const problemes: string[] = [];
  let envoyes = 0;
  const envoi = await ouvrirEnvoi(reglages);

  try {
    for (const cible of cibles) {
      // La même que dans l'app : réservée pour la journée, donc identique si
      // le lecteur ouvre l'app plus tard.
      const { data: anecdote, error: lecture } = await supabase.rpc('get_daily_anecdote_for', {
        p_user: cible.user_id,
      });
      if (lecture) {
        problemes.push(`${cible.user_id} : ${lecture.message}`);
        continue;
      }
      // Un composite SQL nul arrive comme un objet aux champs nuls.
      if (!anecdote?.id) {
        problemes.push(`${cible.user_id} : aucune anecdote disponible`);
        continue;
      }

      const { data: reserve, error: reservation } = await supabase
        .from('editions_email')
        .upsert(
          { user_id: cible.user_id, jour: cible.jour, anecdote_id: anecdote.id },
          { onConflict: 'user_id,jour', ignoreDuplicates: true },
        )
        .select('user_id');
      if (reservation) {
        problemes.push(`${cible.user_id} : ${reservation.message}`);
        continue;
      }
      if (!reserve || reserve.length === 0) continue; // déjà envoyé

      try {
        const lien = await lienDesinscriptionEdition(base, cible.user_id, SECRET_DESINSCRIPTION);
        const photo = await photoDe(supabase, anecdote.id);
        const { sujet, texte, html } = messageEdition(anecdote as AnecdoteDuJour, lien, photo);
        await envoi.envoyer(cible.email, sujet, texte, html, entetesDesinscription(lien));
        envoyes++;
      } catch (err) {
        // Sans l'adresse : les journaux n'ont pas à la contenir.
        problemes.push(`${cible.user_id} : ${err}`);
        await supabase
          .from('editions_email')
          .delete()
          .eq('user_id', cible.user_id)
          .eq('jour', cible.jour);
      }
    }
  } finally {
    await envoi.fermer().catch((err) => console.error('Fermeture SMTP', err));
  }

  const bilan = { dus: cibles.length, envoyes, problemes: problemes.slice(0, 50) };
  if (problemes.length > 0) console.error('edition-email', bilan);
  return json(bilan);
});
