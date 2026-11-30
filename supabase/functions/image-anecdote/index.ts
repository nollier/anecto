// Propose une image Wikimedia Commons pour une anecdote.
//
// Même garde que `monuments` : secret admin, une anecdote à la fois, rien
// n'est publié. `enregistrer: true` pose une ligne `proposee`. L'app ne la
// montre pas tant qu'un humain ne l'a pas passée à `publiee`.
//
// Pas de cron. Ne pas déployer cette fonction tant que la migration
// `20261130170000_image_facultative` n'est pas appliquée.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import { proposerImage, type ContexteImage } from './recherche.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Anecdote {
  id: string;
  city: string;
  title: string;
  monument: string | null;
  status: string;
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
    .select('id, city, title, monument, status')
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
    .select('statut')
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
      statut: 'proposee',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'anecdote_id' },
  );
  if (ecriture) return fail(`Enregistrement : ${ecriture.message}`, 500);

  return json({ ville: anecdote.city, anecdoteId, proposition, enregistree: true });
});
