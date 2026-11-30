// Propose une image Wikimedia Commons pour une anecdote.
//
// Même garde que `monuments` : secret admin, une anecdote à la fois, rien
// n'est publié. `enregistrer: true` pose une ligne `proposee` ou, si le
// crédit Commons est inexploitable, `a_verifier`. L'app ne montre la ligne
// que lorsqu'un humain l'a passée à `publiee`.
//
// Pas de cron. Ne pas déployer cette fonction tant que les migrations
// `20261130170000_image_facultative` et
// `20261130193000_image_correspondance_lieu` ne sont pas appliquées.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import { statutAEnregistrer } from './commons.ts';
import { proposerImage, type ContexteImage } from './recherche.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Anecdote {
  id: string;
  city: string;
  title: string;
  hook: string | null;
  body: string;
  monument: string | null;
  status: string;
  sources: unknown;
  wikidata_qid: string | null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return fail('Corps JSON attendu.');
  }
  const anecdoteId = typeof body.anecdoteId === 'string' ? body.anecdoteId : '';
  if (!UUID.test(anecdoteId)) return fail('anecdoteId invalide.');
  const enregistrer = body.enregistrer === true;

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data, error } = await supabase
    .from('anecdotes')
    .select('id, city, title, hook, body, monument, status, sources, wikidata_qid')
    .eq('id', anecdoteId)
    .maybeSingle();
  if (error) return fail(`Lecture de l'anecdote : ${error.message}`, 500);
  const anecdote = data as Anecdote | null;
  if (!anecdote) return fail('Anecdote introuvable.', 404);
  if (anecdote.status === 'rejected') return fail('Anecdote rejetée.', 409);

  const ctx: ContexteImage = {
    ville: anecdote.city,
    titre: anecdote.title,
    monument: anecdote.monument,
    wikidataQid: anecdote.wikidata_qid,
    textes: textesDuLieu(anecdote),
  };

  let proposition;
  try {
    proposition = await proposerImage(ctx);
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err), 502);
  }
  if (!proposition) {
    return json({ ville: anecdote.city, anecdoteId, proposition: null, enregistree: false });
  }
  if (!enregistrer) {
    return json({ ville: anecdote.city, anecdoteId, proposition, enregistree: false });
  }

  const { data: existant, error: lecture } = await supabase
    .from('anecdote_images')
    .select('statut, url, legende, type_vue')
    .eq('anecdote_id', anecdote.id)
    .maybeSingle();
  if (lecture) return fail(`Lecture de l'image : ${lecture.message}`, 500);
  if (existant?.statut === 'publiee') {
    return json({
      ville: anecdote.city,
      anecdoteId,
      proposition,
      enregistree: false,
      raison: 'déjà publiée',
    });
  }

  // Même fichier : on garde la légende qu'un humain a écrite. Un autre
  // fichier repart de `inconnu`, sans qu'on invente « vue d'époque ».
  const memeFichier = existant?.url === proposition.url;
  const typeVue =
    memeFichier &&
    (existant?.type_vue === 'epoque' || existant?.type_vue === 'actuel' || existant?.type_vue === 'inconnu')
      ? existant.type_vue
      : 'inconnu';
  const legende = memeFichier ? (existant?.legende ?? null) : null;
  const statut = statutAEnregistrer(proposition.statut);

  const { error: ecriture } = await supabase.from('anecdote_images').upsert(
    {
      anecdote_id: anecdote.id,
      url: proposition.url,
      largeur: proposition.largeur,
      hauteur: proposition.hauteur,
      auteur: proposition.auteur,
      licence: proposition.licence,
      url_source: proposition.url_source,
      texte_alternatif: proposition.texte_alternatif,
      statut,
      legende,
      type_vue: typeVue,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'anecdote_id' },
  );
  if (ecriture) return fail(`Enregistrement : ${ecriture.message}`, 500);

  return json({
    ville: anecdote.city,
    anecdoteId,
    proposition: { ...proposition, statut, legende, type_vue: typeVue },
    enregistree: true,
  });
});

function textesDuLieu(anecdote: Anecdote): string[] {
  const titres: string[] = [];
  if (Array.isArray(anecdote.sources)) {
    for (const source of anecdote.sources) {
      if (source && typeof source === 'object' && typeof (source as { titre?: unknown }).titre === 'string') {
        titres.push((source as { titre: string }).titre);
      }
    }
  }
  if (anecdote.hook) titres.push(anecdote.hook);
  if (anecdote.body) titres.push(anecdote.body.slice(0, 2000));
  return titres;
}
