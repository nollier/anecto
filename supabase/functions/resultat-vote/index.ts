// Email du résultat de la dernière campagne close, un par lecteur.
//
// Pas de cron : déclenchée à la main via pg_net (secret admin lu dans Vault).
// `resultats_vote_a_envoyer` décide qui ; la ligne d'`annonces_resultat`
// n'est écrite qu'après un envoi réussi, donc un nouvel appel ne sert que
// ceux qui restent. 100 emails au plus par appel.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import { lienDesinscription, messageResultat } from './contenu.ts';
import { ouvrirEnvoi } from './mail.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const MAX_EMAILS_PAR_PASSAGE = 100;

interface Cible {
  campagne_id: string;
  user_id: string;
  destination: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }

  let corps: Record<string, unknown> = {};
  try {
    corps = await req.json();
  } catch {
    // corps vide : envoi normal
  }
  // `test: true` : un seul email, à l'adresse expéditrice, sans marquage.
  const test = corps.test === true;

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: cibles, error } = await supabase.rpc('resultats_vote_a_envoyer', {
    p_limit: MAX_EMAILS_PAR_PASSAGE,
  });
  if (error) return fail(error.message, 500);
  let liste = (cibles ?? []) as Cible[];
  if (test && liste.length > 0) {
    const de = Deno.env.get('ANECTO_FROM_EMAIL') ?? Deno.env.get('SMTP_USER');
    if (!de) return fail('Pas d\'adresse expéditrice.', 500);
    liste = [{ ...liste[0], destination: de }];
  }
  if (liste.length === 0) return json({ emails: 0, restants: 0 });

  const campagneId = liste[0].campagne_id;
  const { data: campagne, error: e1 } = await supabase
    .from('campagnes_vote')
    .select('numero, options_vote (id, libelle)')
    .eq('id', campagneId)
    .single();
  if (e1) return fail(e1.message, 500);
  const { data: resultats, error: e2 } = await supabase.rpc('resultats_campagne', {
    p_campagne_id: campagneId,
  });
  if (e2) return fail(e2.message, 500);
  const pct = new Map((resultats ?? []).map((r: any) => [r.option_id, r.pourcentage as number]));
  const options = ((campagne as any).options_vote ?? []).map((o: any) => ({
    libelle: o.libelle,
    pourcentage: pct.get(o.id) ?? 0,
  }));
  if (options.reduce((s: number, o: any) => s + o.pourcentage, 0) !== 100) {
    return fail('Résultats incomplets : envoi annulé.', 500);
  }

  const envoi = await ouvrirEnvoi();
  if (!envoi) return fail('Envoi email non configuré.', 500);

  const base = `${SUPABASE_URL}/functions/v1`;
  const problemes: string[] = [];
  let emails = 0;
  try {
    for (const cible of liste) {
      try {
        const lien = await lienDesinscription(base, cible.user_id, ADMIN_SECRET);
        const { sujet, texte, html } = messageResultat((campagne as any).numero, options, lien);
        await envoi.envoyer(cible.destination, sujet, texte, html, lien);
        if (test) {
          emails++;
          continue;
        }
        const { error: e3 } = await supabase
          .from('annonces_resultat')
          .upsert({ campagne_id: campagneId, user_id: cible.user_id }, { ignoreDuplicates: true });
        if (e3) throw new Error(`Marquage : ${e3.message}`);
        emails++;
      } catch (err) {
        problemes.push(`${cible.user_id} : ${err}`);
      }
    }
  } finally {
    await envoi.fermer().catch((err) => console.error('Fermeture envoi', err));
  }

  if (problemes.length > 0) console.error('resultat-vote', problemes.slice(0, 20));
  return json({ emails, problemes: problemes.length, premierProbleme: problemes[0] ?? null });
});
