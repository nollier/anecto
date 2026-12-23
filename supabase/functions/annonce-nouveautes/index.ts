// Email d'annonce des nouveautés, un par lecteur et par campagne.
//
// Pas de cron : appelée à la main via pg_net (secret admin lu dans Vault), une
// fois la mise à jour de l'app publiée. Annoncer avant enverrait les lecteurs
// chercher des nouveautés absentes.
//
//   {"campagne":"noel-2026","dry_run":true}  compte les destinataires
//   {"campagne":"noel-2026","test":true}     un seul email, à l'expéditeur
//   {"campagne":"noel-2026"}                 envoie un lot de 100 au plus
//
// La ligne d'`annonces_nouveautes` est réservée avant l'envoi : deux appels
// simultanés n'écrivent pas deux fois. Un envoi en échec la rend.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { CAMPAGNES, type Lecteur, lienDesinscription } from './contenu.ts';
import { corsHeaders, fail, json } from './http.ts';
import { expediteur, ouvrirEnvoi } from './mail.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const MAX_EMAILS_PAR_PASSAGE = 100;

interface Cible extends Lecteur {
  user_id: string;
  destination: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }

  const corps = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const campagne = typeof corps?.campagne === 'string' ? corps.campagne : '';
  // Le nom est obligatoire : un appel vide ne doit écrire à personne.
  if (!Object.hasOwn(CAMPAGNES, campagne)) return fail('Campagne inconnue.', 400);
  const rediger = CAMPAGNES[campagne];

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const base = `${SUPABASE_URL}/functions/v1`;
  const lire = (limite: number) =>
    supabase.rpc('nouveautes_a_envoyer', { p_campagne: campagne, p_limit: limite });

  if (corps.dry_run === true) {
    const { data, error } = await lire(100000);
    return error ? fail(error.message, 500) : json({ dry_run: true, destinataires: (data ?? []).length });
  }

  const test = corps.test === true;
  let cibles: Cible[];
  if (test) {
    const de = expediteur();
    if (!de) return fail("Pas d'adresse expéditrice.", 500);
    // Données d'exemple : le message de test ne reprend celles de personne.
    cibles = [{ user_id: crypto.randomUUID(), destination: de, ville: 'Bordeaux', lues: 42 }];
  } else {
    const { data, error } = await lire(MAX_EMAILS_PAR_PASSAGE);
    if (error) return fail(error.message, 500);
    cibles = (data ?? []) as Cible[];
  }
  if (cibles.length === 0) return json({ emails: 0, restants: 0 });

  const envoi = await ouvrirEnvoi();
  if (!envoi) return fail('Envoi email non configuré.', 500);

  const problemes: string[] = [];
  let emails = 0;
  try {
    for (const cible of cibles) {
      if (!test) {
        const { data: reserve, error } = await supabase
          .from('annonces_nouveautes')
          .upsert(
            { campagne, user_id: cible.user_id },
            { onConflict: 'campagne,user_id', ignoreDuplicates: true },
          )
          .select('user_id');
        if (error) {
          problemes.push(`${cible.user_id} : ${error.message}`);
          continue;
        }
        if (!reserve || reserve.length === 0) continue; // déjà écrit
      }
      try {
        const lien = await lienDesinscription(base, cible.user_id, ADMIN_SECRET);
        const { sujet, texte, html } = rediger(cible, lien);
        await envoi.envoyer(cible.destination, sujet, texte, html, lien);
        emails++;
      } catch (err) {
        // Sans l'adresse : les journaux n'ont pas à la contenir.
        problemes.push(`${cible.user_id} : ${err}`);
        if (!test) {
          await supabase
            .from('annonces_nouveautes')
            .delete()
            .eq('campagne', campagne)
            .eq('user_id', cible.user_id);
        }
      }
    }
  } finally {
    await envoi.fermer().catch((err) => console.error('Fermeture envoi', err));
  }

  if (problemes.length > 0) console.error('annonce-nouveautes', problemes.slice(0, 20));
  const { data: reste } = await lire(100000);
  return json({ test, emails, problemes: problemes.length, restants: (reste ?? []).length });
});
