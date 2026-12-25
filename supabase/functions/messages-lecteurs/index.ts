// Répondre aux lecteurs : relever, prévenir, envoyer.
//
// Deux fois par jour, une tâche Claude appelle `relever`, vérifie chaque
// nouveau message, écrit un brouillon dans `messages_lecteurs`, puis appelle
// `prevenir`. Nico reçoit alors le message, la vérification et le brouillon,
// avec un bouton vers la page `repondre/` du site.
//
// Actions, toutes en POST :
//   - `relever` et `prevenir` : secret admin, via declencher_messages_lecteurs ;
//   - `lire` et `envoyer` : jeton du message, depuis la page.
// Rien ne part sur un GET : les messageries ouvrent seules les liens d'un
// email pour les vérifier.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import PostalMime from 'npm:postal-mime@4.3.0';
import { emailBrouillons, emailReponse, type Message } from './contenu.ts';
import { corsHeaders, fail, json } from './http.ts';
import { ClientImap, nouveauxMessages } from './imap.ts';
import { envoyer, lireReglages } from './mail.ts';
import { corpsLisible, motifAutomatique } from './tri.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const PAGE = 'https://nollier.github.io/anecto/repondre/';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR_MS = 24 * 3600 * 1000;
const FENETRE_JOURS = 7; // la clé unique écarte ce qui est déjà relevé
const EMAILS_PAR_PASSAGE = 40;
const OCTETS_PAR_EMAIL = 300_000; // le texte précède les pièces jointes
const DELAI_IMAP_MS = 60_000;
const VALIDITE_LIEN_JOURS = 30;
const REPONSE_MAX = 5000;

async function releverBoite(supabase: SupabaseClient) {
  // Même adresse que l'expéditeur de mail.ts : les réponses y reviennent.
  const adresse = lireReglages()?.expediteur;
  const motDePasse = Deno.env.get('MAILFR_IMAP_PASS');
  if (!adresse) throw new Error('Configuration SMTP incomplète.');
  if (!motDePasse) throw new Error('MAILFR_IMAP_PASS manquant.');

  const connexion = await Deno.connectTls({
    hostname: Deno.env.get('MAILFR_IMAP_HOST') ?? 'imap.mail.fr',
    port: 993,
  });
  // Fermer la connexion fait échouer la lecture en attente.
  const minuterie = setTimeout(() => connexion.close(), DELAI_IMAP_MS);
  try {
    const client = new ClientImap(connexion);
    const { messages, restants } = await nouveauxMessages(
      client,
      { utilisateur: adresse, motDePasse },
      {
        depuis: new Date(Date.now() - FENETRE_JOURS * JOUR_MS),
        max: EMAILS_PAR_PASSAGE,
        octetsMax: OCTETS_PAR_EMAIL,
        connus: async (cles) => {
          if (cles.length === 0) return new Set();
          const { data, error } = await supabase
            .from('messages_lecteurs')
            .select('source_id')
            .eq('source', 'email')
            .in('source_id', cles);
          if (error) throw new Error(error.message);
          return new Set((data ?? []).map((l) => l.source_id as string));
        },
      }
    );

    let nouveaux = 0;
    let ignores = 0;
    for (const { cle, brut } of messages) {
      const lu = await PostalMime.parse(brut);
      const de = lu.from?.address ?? '';
      const entetes = Object.fromEntries(lu.headers.map((h) => [h.key.toLowerCase(), h.value]));
      const motif = motifAutomatique({ de, entetes }, adresse);
      const recu = lu.date ? new Date(lu.date) : new Date();
      const { error } = await supabase.from('messages_lecteurs').upsert(
        {
          source: 'email',
          source_id: cle,
          expediteur: de || 'inconnu',
          sujet: lu.subject?.slice(0, 300) ?? null,
          // Un envoi automatique ne laisse que son sujet et le motif du tri.
          message: motif ? '' : corpsLisible(lu.text, lu.html),
          recu_at: (Number.isNaN(recu.getTime()) ? new Date() : recu).toISOString(),
          statut: motif ? 'ignore' : 'nouveau',
          verification: motif,
        },
        { onConflict: 'source,source_id', ignoreDuplicates: true }
      );
      if (error) throw new Error(error.message);
      if (motif) ignores++;
      else nouveaux++;
    }
    await client.fermer().catch(() => {});
    return { nouveaux, ignores, restants };
  } finally {
    clearTimeout(minuterie);
    try {
      connexion.close();
    } catch {
      // Déjà fermée par la minuterie ou le serveur.
    }
  }
}

async function relever(supabase: SupabaseClient): Promise<Response> {
  const app = await supabase.rpc('relever_messages_app');
  // Une panne de la boîte n'empêche pas de traiter l'app, et inversement.
  let boite: unknown;
  let erreurBoite: string | undefined;
  try {
    boite = await releverBoite(supabase);
  } catch (err) {
    console.error('Relève de la boîte', err);
    erreurBoite = err instanceof Error ? err.message : String(err);
  }
  return json(
    { app: app.data, erreur_app: app.error?.message, boite, erreur_boite: erreurBoite },
    app.error || erreurBoite ? 502 : 200
  );
}

async function prevenir(supabase: SupabaseClient, destinataire: unknown): Promise<Response> {
  if (typeof destinataire !== 'string' || !destinataire.includes('@')) return fail('Destinataire absent.');
  const reglages = lireReglages();
  if (!reglages) return fail('Configuration SMTP incomplète.', 500);

  const { data, error } = await supabase
    .from('messages_lecteurs')
    .select('id, jeton, source, expediteur, sujet, message, recu_at, verification, brouillon')
    .eq('statut', 'pret')
    .order('recu_at')
    .limit(20);
  if (error) return fail(error.message, 500);
  if (!data || data.length === 0) return json({ prevenus: 0 });

  const { sujet, texte, html } = emailBrouillons(data as unknown as Message[], PAGE);
  try {
    await envoyer(reglages, destinataire, sujet, texte, html);
  } catch (err) {
    console.error('Alerte', err);
    return fail(`Envoi impossible : ${err}`, 502);
  }

  const { error: erreurMarquage } = await supabase
    .from('messages_lecteurs')
    .update({ statut: 'notifie', notifie_at: new Date().toISOString() })
    .in('id', data.map((m) => m.id))
    .eq('statut', 'pret');
  if (erreurMarquage) return fail(`Email parti, marquage échoué : ${erreurMarquage.message}`, 500);
  return json({ prevenus: data.length });
}

async function repondre(supabase: SupabaseClient, body: Record<string, unknown>): Promise<Response> {
  const jeton = typeof body.jeton === 'string' ? body.jeton : '';
  if (!UUID.test(jeton)) return fail('Lien invalide.', 403);

  const { data: m, error } = await supabase
    .from('messages_lecteurs')
    .select('id, source, source_id, expediteur, sujet, message, recu_at, verification, brouillon, statut, notifie_at')
    .eq('jeton', jeton)
    .maybeSingle();
  if (error) return fail(error.message, 500);
  if (!m || !m.notifie_at) return fail('Lien invalide.', 403);
  if (m.statut === 'envoye') return fail('Une réponse a déjà été envoyée.', 409);
  if (m.statut !== 'notifie') return fail("Un envoi est en cours, ou s'est interrompu. Vérifie avant de recommencer.", 409);
  if (Date.parse(m.notifie_at) < Date.now() - VALIDITE_LIEN_JOURS * JOUR_MS) return fail('Lien expiré.', 403);

  if (body.action === 'lire') {
    const { expediteur, sujet, message, recu_at, verification, brouillon } = m;
    return json({ expediteur, sujet, message, recu_at, verification, brouillon });
  }

  const reponse = typeof body.reponse === 'string' ? body.reponse.trim() : '';
  if (!reponse || reponse.length > REPONSE_MAX) return fail(`La réponse doit faire entre 1 et ${REPONSE_MAX} caractères.`);
  const reglages = lireReglages();
  if (!reglages) return fail('Configuration SMTP incomplète.', 500);

  // Réservé avant l'envoi : un double clic n'écrit pas deux fois au lecteur.
  const { data: reserve, error: erreurReserve } = await supabase
    .from('messages_lecteurs')
    .update({ statut: 'envoi' })
    .eq('id', m.id)
    .eq('statut', 'notifie')
    .select('id');
  if (erreurReserve) return fail(erreurReserve.message, 500);
  if (!reserve?.length) return fail('Une réponse est déjà en cours d\'envoi.', 409);
  const liberer = () => supabase.from('messages_lecteurs').update({ statut: 'notifie' }).eq('id', m.id);

  // Un retour a aussi le lien immédiat de feedback-envoyer : même verrou.
  if (m.source === 'retour') {
    const { data: libre, error: e } = await supabase
      .from('feedback')
      .update({ reponse_envoyee_at: new Date().toISOString() })
      .eq('id', m.source_id)
      .is('reponse_envoyee_at', null)
      .select('id');
    if (e) {
      await liberer();
      return fail(e.message, 500);
    }
    if (!libre?.length) {
      await supabase.from('messages_lecteurs').update({ statut: 'envoye' }).eq('id', m.id);
      return fail('Une réponse a déjà été envoyée.', 409);
    }
  }

  const { sujet, texte, html } = emailReponse(m as unknown as Message, reponse);
  try {
    await envoyer(reglages, m.expediteur, sujet, texte, html);
  } catch (err) {
    console.error('Envoi au lecteur', err);
    if (m.source === 'retour') {
      await supabase.from('feedback').update({ reponse_envoyee_at: null }).eq('id', m.source_id);
    }
    await liberer();
    return fail("L'envoi a échoué. Tu peux réessayer.", 502);
  }

  const { error: erreurMarquage } = await supabase
    .from('messages_lecteurs')
    .update({ statut: 'envoye', envoye_at: new Date().toISOString(), reponse_envoyee: reponse })
    .eq('id', m.id);
  // Le statut reste `envoi` : le lien ne peut pas servir une seconde fois.
  if (erreurMarquage) console.error('Marquage échoué', erreurMarquage);
  return json({ envoye: true });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail('Corps de requête JSON invalide.');
  }
  if (!body || typeof body !== 'object') return fail('Corps de requête JSON invalide.');

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  if (body.action === 'lire' || body.action === 'envoyer') return await repondre(supabase, body);

  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }
  if (body.action === 'relever') return await relever(supabase);
  if (body.action === 'prevenir') return await prevenir(supabase, body.destinataire);
  return fail('Action inconnue.');
});
