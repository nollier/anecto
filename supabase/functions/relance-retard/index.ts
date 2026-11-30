// Relance par email d'un lecteur qui ne lit plus.
//
// Cinq anecdotes servies d'affilée sans être ouvertes : la notification ne
// suffit plus, elle est balayée avec les autres. Un email, un seul, le ramène
// vers l'app avant qu'il ne l'oublie tout à fait.
//
// Qui relancer, c'est `relances_a_envoyer()` qui le décide (opt-in
// `relances_email`, jamais deux fois pour le même retard). `peut_relancer`
// applique en plus les plafonds communs à tous les canaux. Il faut une
// lecture après la relance pour qu'un nouveau retard de cinq en déclenche
// une autre.
//
// `relance_retard_at` et le journal ne sont écrits qu'après un envoi réussi :
// un échec SMTP repart au passage suivant au lieu de se perdre.
//
// Chaque message porte un lien de désinscription en un clic (jeton HMAC,
// secret ANNECTO_DESINSCRIPTION_SECRET) et les en-têtes List-Unsubscribe.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { entetesDesinscription, lienDesinscriptionRelance } from './jeton.ts';
import { lireReglages, ouvrirEnvoi } from './mail.ts';
import { messageRelance } from './message.ts';
import { corsHeaders, fail, json } from './http.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SECRET_DESINSCRIPTION = Deno.env.get('ANECTO_DESINSCRIPTION_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const MAX_PAR_PASSAGE = 100;

interface Relance {
  user_id: string;
  email: string;
  ville: string;
  en_attente: number;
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
  if (!SECRET_DESINSCRIPTION) {
    return fail('Secret ANNECTO_DESINSCRIPTION_SECRET manquant.', 500);
  }

  const reglages = lireReglages();
  if (!reglages) {
    return fail('Configuration SMTP incomplète : SMTP_HOST, SMTP_USER et SMTP_PASS sont requis.', 500);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const maintenant = new Date().toISOString();

  const { data, error } = await supabase.rpc('relances_a_envoyer', { p_limit: MAX_PAR_PASSAGE });
  if (error) {
    console.error('Lecture des relances', error);
    return json({ error: error.message }, 500);
  }

  const relances = (data ?? []) as Relance[];
  const eligibles: Relance[] = [];
  let ecartees = 0;

  for (const r of relances) {
    const { data: profil, error: lecture } = await supabase
      .from('profiles')
      .select('relances_email')
      .eq('id', r.user_id)
      .maybeSingle();
    if (lecture) return json({ error: `relances_email : ${lecture.message}` }, 500);
    if (!profil?.relances_email) {
      ecartees++;
      continue;
    }

    const { data: autorise, error: regle } = await supabase.rpc('peut_relancer', {
      user_id: r.user_id,
      maintenant,
    });
    if (regle) return json({ error: `peut_relancer : ${regle.message}` }, 500);
    if (autorise !== true) {
      ecartees++;
      continue;
    }
    eligibles.push(r);
  }

  if (eligibles.length === 0) {
    return json({ relances: 0, ecartees });
  }

  const base = `${SUPABASE_URL}/functions/v1`;
  const envoi = await ouvrirEnvoi(reglages);
  const partis: Relance[] = [];
  const echecs: string[] = [];

  try {
    for (const r of eligibles) {
      try {
        const lien = await lienDesinscriptionRelance(base, r.user_id, SECRET_DESINSCRIPTION);
        const { sujet, texte, html } = messageRelance(r, lien);
        await envoi.envoyer(r.email, sujet, texte, html, entetesDesinscription(lien));
        partis.push(r);
      } catch (err) {
        console.error(`Envoi vers ${r.email}`, err);
        echecs.push(r.email);
      }
    }
  } finally {
    await envoi.fermer().catch((err) => console.error('Fermeture SMTP', err));
  }

  if (partis.length > 0) {
    // Le marquage d'abord : sans lui, la même série de retard reviendrait.
    // Le journal ensuite : c'est lui qui compte pour les plafonds communs.
    const { error: erreurMarquage } = await supabase
      .from('profiles')
      .update({ relance_retard_at: maintenant })
      .in('id', partis.map((r) => r.user_id));

    const { error: journal } = await supabase.from('journal_relances').insert(
      partis.map((r) => ({
        user_id: r.user_id,
        canal: 'mail',
        type: 'relance_retard',
        envoye_le: maintenant,
        meta: { en_attente: r.en_attente },
      })),
    );

    if (erreurMarquage || journal) {
      const message = erreurMarquage?.message ?? journal?.message;
      console.error('Trace de relance incomplète', message);
      return json({ relances: partis.length, error: `Trace incomplète : ${message}` }, 500);
    }
  }

  return json({ relances: partis.length, ecartees, echecs: echecs.length });
});
