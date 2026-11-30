// Rappel push du vote n°1. Préparé, sans cron.
//
// Le SQL du cron (mercredi 2 décembre 2026, 9 h 00 heure de Paris) est dans
// `supabase/manuel/rappel-vote.cron.sql`. Il n'est pas dans les migrations :
// tant que ce fichier n'est pas exécuté à la main, rien ne part tout seul.
//
// POST {"dry_run":true} compte les destinataires sans envoyer ni journaliser.
// Sans dry_run, une push par personne, après `peut_relancer`, journalisée
// seulement si Expo accepte le ticket.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import { CLOTURE_VOTE_1, texteRappelVote } from './texte.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;

interface Destinataire {
  user_id: string;
  expo_push_token: string;
}

interface Ticket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

async function raisonSiVide(
  supabase: ReturnType<typeof createClient>,
  maintenant: string,
): Promise<string> {
  if (Date.parse(maintenant) >= Date.parse(CLOTURE_VOTE_1)) {
    return 'clôture du 4 décembre 2026 à 23 h 59 dépassée';
  }
  const { data, error } = await supabase
    .from('campagnes_vote')
    .select('debut, fin')
    .eq('numero', 1)
    .maybeSingle();
  if (error) return error.message;
  if (!data) return 'vote n°1 introuvable';
  const t = Date.parse(maintenant);
  if (t < Date.parse(data.debut)) return 'vote pas encore ouvert';
  if (t >= Date.parse(data.fin)) return 'vote clos en base';
  return 'aucun lecteur éligible';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }

  const corps = (await req.json().catch(() => ({}))) as { dry_run?: unknown };
  const dryRun = corps?.dry_run === true;
  const maintenant = new Date().toISOString();

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data, error } = await supabase.rpc('destinataires_rappel_vote', { maintenant });
  if (error) return json({ error: error.message }, 500);

  const liste = (data ?? []) as Destinataire[];
  if (liste.length === 0) {
    return json({
      destinataires: 0,
      dry_run: dryRun,
      raison: await raisonSiVide(supabase, maintenant),
    });
  }

  if (dryRun) return json({ destinataires: liste.length, dry_run: true });

  const { title, body } = texteRappelVote();
  let envoyes = 0;
  const echecs: string[] = [];
  const jetonsMorts: string[] = [];
  const partis: Destinataire[] = [];

  for (let i = 0; i < liste.length; i += EXPO_BATCH_SIZE) {
    const lot = liste.slice(i, i + EXPO_BATCH_SIZE);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(
          lot.map((c) => ({
            to: c.expo_push_token,
            title,
            body,
            sound: 'default',
            data: { type: 'vote' },
          })),
        ),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`Expo ${res.status} : ${(await res.text()).slice(0, 200)}`);
      const tickets = ((await res.json())?.data ?? []) as Ticket[];
      tickets.forEach((ticket, index) => {
        const cible = lot[index];
        if (ticket.status === 'ok') {
          envoyes++;
          partis.push(cible);
        } else if (ticket.details?.error === 'DeviceNotRegistered') {
          jetonsMorts.push(cible.expo_push_token);
        } else {
          echecs.push(`${cible.user_id} : ${ticket.message ?? 'erreur Expo'}`);
        }
      });
    } catch (err) {
      echecs.push(`lot ${i / EXPO_BATCH_SIZE} : ${err}`);
    }
  }

  if (partis.length > 0) {
    const { error: journal } = await supabase.from('journal_relances').insert(
      partis.map((c) => ({
        user_id: c.user_id,
        canal: 'push',
        type: 'rappel_vote',
        envoye_le: maintenant,
        meta: { numero: 1, cloture: '2026-12-04T23:59:00+01:00' },
      })),
    );
    if (journal) {
      console.error('journal_relances', journal);
      return json(
        { destinataires: liste.length, envoyes, echecs: echecs.length, error: `Journal : ${journal.message}` },
        500,
      );
    }
  }

  if (jetonsMorts.length > 0) {
    await supabase.from('profiles').update({ expo_push_token: null }).in('expo_push_token', jetonsMorts);
  }

  return json({ destinataires: liste.length, envoyes, echecs: echecs.length, dry_run: false });
});
