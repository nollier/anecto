// Revue humaine (ou par Claude Code) des images Commons `proposee`.
//
// Les sessions Claude Code ne peuvent pas télécharger Wikimedia (429). Cette
// fonction prend jusqu'à 24 images `proposee`, dans l'ordre des identifiants
// d'anecdote après `apres`, les met dans une archive zip déposée dans le
// bucket privé `revue`, et rend un lien signé d'une heure avec la liste des
// anecdotes (numéro, ville, titre, monument). Elle n'écrit rien d'autre.
//
// Garde : secret admin.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { zipSync } from 'npm:fflate@^0.8';
import { corsHeaders, fail, json } from './http.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX = 24;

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
  const apres = typeof body.apres === 'string' && UUID.test(body.apres) ? body.apres : '00000000-0000-0000-0000-000000000000';
  const limite = Math.min(Math.max(Number(body.limite) || MAX, 1), MAX);
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const { data, error } = await supabase
    .from('anecdote_images')
    .select('anecdote_id, url, anecdotes(city, title, monument)')
    .eq('statut', 'proposee')
    .gt('anecdote_id', apres)
    .order('anecdote_id')
    .limit(limite);
  if (error) return fail(error.message, 500);
  const lignes = (data ?? []) as unknown as {
    anecdote_id: string;
    url: string;
    anecdotes: { city: string; title: string; monument: string | null } | null;
  }[];
  if (lignes.length === 0) return json({ fin: true, liste: [] });

  const fichiers: Record<string, Uint8Array> = {};
  const liste = await Promise.all(
    lignes.map(async (l, i) => {
      const n = String(i + 1).padStart(2, '0');
      let ok = false;
      try {
        const res = await fetch(l.url, {
          headers: { 'User-Agent': 'Anecto/1.0 (https://github.com/nollier/anecto)' },
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          fichiers[`${n}.jpg`] = new Uint8Array(await res.arrayBuffer());
          ok = true;
        }
      } catch {
        ok = false;
      }
      return {
        n,
        id: l.anecdote_id,
        ville: l.anecdotes?.city ?? '',
        titre: l.anecdotes?.title ?? '',
        monument: l.anecdotes?.monument ?? null,
        image: ok,
      };
    }),
  );

  const chemin = `lot-${lignes[0].anecdote_id}.zip`;
  const { error: e2 } = await supabase.storage
    .from('revue')
    .upload(chemin, zipSync(fichiers, { level: 0 }), { contentType: 'application/zip', upsert: true });
  if (e2) return fail(`Dépôt : ${e2.message}`, 500);
  const { data: signe } = await supabase.storage.from('revue').createSignedUrl(chemin, 3600);
  return json({ lien: signe?.signedUrl ?? null, dernier: lignes[lignes.length - 1].anecdote_id, liste });
});
