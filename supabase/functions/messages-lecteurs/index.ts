// Répondre aux lecteurs : relever, faire rédiger, prévenir, envoyer.
//
// `alerter` part dès qu'un retour ou une idée arrive, et toutes les quinze
// minutes pour la boîte mail. Elle confie chaque nouveau message à une tâche
// Claude, qui le vérifie et rend un brouillon par `deposer`. Nico reçoit alors
// le message, la vérification et le brouillon, avec un bouton vers la page
// `repondre/` du site. Si la tâche ne part pas, ou ne rend rien à temps,
// l'alerte part quand même avec une réponse type.
//
// Actions, toutes en POST :
//   - `alerter`, `relever`, `prevenir` : secret admin, via
//     declencher_messages_lecteurs ;
//   - `deposer` : clé à usage unique remise à la tâche ;
//   - `lire` et `envoyer` : jeton du message, depuis la page.
// Rien ne part sur un GET : les messageries ouvrent seules les liens d'un
// email pour les vérifier.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import PostalMime from 'npm:postal-mime@4.3.0';
import { emailBrouillons, emailReponse, type Message } from './contenu.ts';
import { corsHeaders, fail, json } from './http.ts';
import { ClientImap, nouveauxMessages } from './imap.ts';
import { envoyer, lireReglages } from './mail.ts';
import { lireRefus } from './refus.ts';
import { lancerTache, lireDepot, SECOURS, texteTache, type Contexte } from './tache.ts';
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
const TACHES_PAR_PASSAGE = 5; // le reste part au passage suivant
const ATTENTE_TACHE_MS = 30 * 60 * 1000;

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
    let refuses = 0;
    for (const { cle, brut } of messages) {
      const lu = await PostalMime.parse(brut);
      const de = lu.from?.address ?? '';
      const entetes = Object.fromEntries(lu.headers.map((h) => [h.key.toLowerCase(), h.value]));
      const motif = motifAutomatique({ de, entetes }, adresse);
      const recu = lu.date ? new Date(lu.date) : new Date();
      const recuAt = (Number.isNaN(recu.getTime()) ? new Date() : recu).toISOString();

      // Avant l'enregistrement : en cas d'échec, le prochain passage reprend.
      const refus = motif ? lireRefus(brut, adresse) : [];
      for (const r of refus) {
        const { data: lecteur, error } = await supabase.rpc('noter_email_refuse', {
          p_source_id: cle,
          p_email: r.adresse,
          p_motif: r.motif,
          p_code: r.code || null,
          p_diagnostic: r.diagnostic || null,
          p_recu_at: recuAt,
        });
        if (error) throw new Error(error.message);
        if (lecteur) refuses++;
      }

      const { error } = await supabase.from('messages_lecteurs').upsert(
        {
          source: 'email',
          source_id: cle,
          expediteur: de || 'inconnu',
          sujet: lu.subject?.slice(0, 300) ?? null,
          // Un envoi automatique ne laisse que son sujet et le motif du tri.
          message: motif ? '' : corpsLisible(lu.text, lu.html),
          recu_at: recuAt,
          statut: motif ? 'ignore' : 'nouveau',
          verification: refus.length ? `email refusé : ${refus.map((r) => r.motif).join(', ')}` : motif,
        },
        { onConflict: 'source,source_id', ignoreDuplicates: true }
      );
      if (error) throw new Error(error.message);
      if (motif) ignores++;
      else nouveaux++;
    }
    await client.fermer().catch(() => {});
    return { nouveaux, ignores, refuses, restants };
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

async function contexteRetour(supabase: SupabaseClient, id: string): Promise<Contexte> {
  const { data, error } = await supabase
    .from('feedback')
    .select('type, appareil, anecdotes(city, title, body, source, source_url)')
    .eq('id', id)
    .maybeSingle();
  // Sans contexte, la tâche peut encore répondre au message.
  if (error) console.error('Contexte du retour', error);
  if (!data) return {};
  return { type: data.type, appareil: data.appareil, anecdote: data.anecdotes as unknown as Contexte['anecdote'] };
}

/** Réponse type, sauf si la tâche a déposé son brouillon entre-temps. */
async function secourir(supabase: SupabaseClient, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase
    .from('messages_lecteurs')
    .update({ statut: 'pret', cle_depot: null, ...SECOURS })
    .in('id', ids)
    .eq('statut', 'nouveau');
  if (error) throw new Error(error.message);
}

async function faireRediger(supabase: SupabaseClient): Promise<number> {
  const { data, error } = await supabase
    .from('messages_lecteurs')
    .select('id, source, source_id, sujet, message, recu_at')
    .eq('statut', 'nouveau')
    .is('lance_at', null)
    .order('recu_at')
    .limit(TACHES_PAR_PASSAGE);
  if (error) throw new Error(error.message);

  const url = Deno.env.get('CLAUDE_TACHE_URL');
  const jeton = Deno.env.get('CLAUDE_TACHE_JETON');
  let lances = 0;
  for (const m of data ?? []) {
    // Réservé avant le lancement : le déclencheur et le cron se croisent.
    const cle = crypto.randomUUID();
    const { data: reserve, error: e } = await supabase
      .from('messages_lecteurs')
      .update({ lance_at: new Date().toISOString(), cle_depot: cle })
      .eq('id', m.id)
      .eq('statut', 'nouveau')
      .is('lance_at', null)
      .select('id');
    if (e) throw new Error(e.message);
    if (!reserve?.length) continue;
    try {
      if (!url || !jeton) throw new Error('CLAUDE_TACHE_URL ou CLAUDE_TACHE_JETON manquant.');
      const contexte = m.source === 'retour' ? await contexteRetour(supabase, m.source_id) : {};
      await lancerTache({ url, jeton }, texteTache(m as unknown as Message, cle, contexte));
      lances++;
    } catch (err) {
      console.error(`Message ${m.id}`, err);
      await secourir(supabase, [m.id]);
    }
  }
  return lances;
}

async function alerter(supabase: SupabaseClient, destinataire: unknown): Promise<Response> {
  // Une panne d'un côté ne bloque pas l'autre, ni l'alerte.
  const erreurs: string[] = [];
  const tenter = async <T>(quoi: string, faire: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await faire();
    } catch (err) {
      console.error(quoi, err);
      erreurs.push(`${quoi} : ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  await tenter('App', async () => {
    const { error } = await supabase.rpc('relever_messages_app');
    if (error) throw new Error(error.message);
  });
  // Avant la boîte, plus lente : un message de l'app n'attend pas.
  const lancesApp = await tenter('Rédaction', () => faireRediger(supabase));
  const boite = await tenter('Boîte', () => releverBoite(supabase));
  const lancesBoite = await tenter('Rédaction', () => faireRediger(supabase));

  await tenter('Secours', async () => {
    const { data, error } = await supabase
      .from('messages_lecteurs')
      .select('id')
      .eq('statut', 'nouveau')
      .lt('lance_at', new Date(Date.now() - ATTENTE_TACHE_MS).toISOString());
    if (error) throw new Error(error.message);
    await secourir(supabase, (data ?? []).map((l) => l.id as string));
  });

  const alerte = await prevenir(supabase, destinataire);
  return json(
    { lances: (lancesApp ?? 0) + (lancesBoite ?? 0), boite, erreurs, alerte: await alerte.json() },
    erreurs.length ? 502 : alerte.status
  );
}

async function deposer(supabase: SupabaseClient, body: Record<string, unknown>): Promise<Response> {
  const cle = typeof body.cle === 'string' ? body.cle : '';
  if (!UUID.test(cle)) return fail('Clé invalide.', 403);
  const { data: m, error } = await supabase
    .from('messages_lecteurs')
    .select('id, source')
    .eq('cle_depot', cle)
    .eq('statut', 'nouveau')
    .maybeSingle();
  if (error) return fail(error.message, 500);
  if (!m) return fail('Clé inconnue ou déjà utilisée.', 403);

  const depot = lireDepot(body, m.source as Message['source']);
  if (!depot) return fail('Dépôt invalide : verification (1500 caractères) et brouillon (5000) sont requis.');
  const { data: fait, error: erreurDepot } = await supabase
    .from('messages_lecteurs')
    .update({
      statut: depot.lecteur ? 'pret' : 'ignore',
      verification: depot.verification,
      brouillon: depot.brouillon || null,
      cle_depot: null,
    })
    .eq('id', m.id)
    .eq('statut', 'nouveau')
    .select('id');
  if (erreurDepot) return fail(erreurDepot.message, 500);
  if (!fait?.length) return fail('Clé déjà utilisée.', 403);

  if (depot.lecteur) {
    // L'adresse de Nico est dans Vault : c'est la base qui la fournit. En cas
    // d'échec, le prochain passage prévient.
    const { error: e } = await supabase.rpc('declencher_messages_lecteurs', { p_action: 'prevenir' });
    if (e) console.error('Alerte après dépôt', e);
  }
  return json({ depose: true });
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

  // Les anciennes alertes ont un lien vers feedback-envoyer : même verrou.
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

  if (body.action === 'deposer') return await deposer(supabase, body);

  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }
  if (body.action === 'alerter') return await alerter(supabase, body.destinataire);
  if (body.action === 'relever') return await relever(supabase);
  if (body.action === 'prevenir') return await prevenir(supabase, body.destinataire);
  return fail('Action inconnue.');
});
