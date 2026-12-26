// Propose une image Wikimedia Commons pour une anecdote.
//
// Même garde que `monuments` : secret admin. `{ anecdoteId }` traite une
// anecdote ; `{ lot: true, limite }` traite jusqu'à 10 anecdotes validées
// qui n'ont encore aucune ligne d'image.
//
// Image Commons trouvée : `enregistrer: true` pose une ligne `proposee` ou,
// si le crédit Commons est inexploitable, `a_verifier`. L'app ne la montre
// que lorsqu'un humain l'a passée à `publiee`.
//
// Rien sur Commons : on prend l'image de la source citée (photo de la notice
// Mérimée, image de tête de l'article Wikipédia, voir source.ts). Celle-ci
// est enregistrée directement en `publiee`.
//
// `{ anecdoteId, candidats: true }` rend les deux candidates (Commons et
// source) avec un lien `apercu` pour regarder chacune, sans rien écrire dans
// `anecdote_images` : c'est ce qu'utilise
// la session Claude Code planifiée qui choisit l'image avant publication
// (migration `20261216090000_image_avant_publication`).
//
// Pas de cron. Ne pas déployer cette fonction tant que les migrations
// `20261130170000_image_facultative` et
// `20261130193000_image_correspondance_lieu` et `20261215120000_image_source`
// ne sont pas appliquées.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import { statutAEnregistrer, texteAlternatif } from './commons.ts';
import { HOTE_IMAGES_POP, imageDeLaSource } from './source.ts';
import { proposerImage, type ContexteImage } from './recherche.ts';
import { communeDe, CommuneAmbigue, lecturesBase } from './commune.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const GOOGLE_KEY = Deno.env.get('GOOGLE_MAPS_API_KEY');

const COLONNES = 'id, city, city_place_id, title, hook, body, monument, status, sources, wikidata_qid';
/** Chaque anecdote coûte plusieurs appels Wikidata, Commons et POP. */
const MAX_LOT = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Anecdote {
  id: string;
  city: string;
  city_place_id: string | null;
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
  const enregistrer = body.enregistrer === true;
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  // Lot : anecdotes validées sans aucune ligne d'image, les plus récentes d'abord.
  if (body.lot === true) {
    const limite = Math.min(Math.max(Number(body.limite) || 5, 1), MAX_LOT);
    const { data: deja, error: e1 } = await supabase.from('anecdote_images').select('anecdote_id');
    if (e1) return fail(`Lecture des images : ${e1.message}`, 500);
    const exclues = new Set((deja ?? []).map((l: { anecdote_id: string }) => l.anecdote_id));
    const { data: lignes, error: e2 } = await supabase
      .from('anecdotes')
      .select(COLONNES)
      .eq('status', 'validated')
      .order('validated_at', { ascending: false, nullsFirst: false })
      .limit(500);
    if (e2) return fail(`Lecture des anecdotes : ${e2.message}`, 500);
    const aTraiter = ((lignes ?? []) as Anecdote[]).filter((a) => !exclues.has(a.id)).slice(0, limite);
    const resultats = [];
    for (const anecdote of aTraiter) {
      try {
        resultats.push(await traiter(supabase, anecdote, enregistrer));
      } catch (err) {
        resultats.push({ anecdoteId: anecdote.id, erreur: err instanceof Error ? err.message : String(err) });
      }
    }
    return json({ traitees: resultats.length, resultats });
  }

  const anecdoteId = typeof body.anecdoteId === 'string' ? body.anecdoteId : '';
  if (!UUID.test(anecdoteId)) return fail('anecdoteId invalide.');

  const { data, error } = await supabase.from('anecdotes').select(COLONNES).eq('id', anecdoteId).maybeSingle();
  if (error) return fail(`Lecture de l'anecdote : ${error.message}`, 500);
  const anecdote = data as Anecdote | null;
  if (!anecdote) return fail('Anecdote introuvable.', 404);
  if (anecdote.status === 'rejected') return fail('Anecdote rejetée.', 409);

  // Candidats : l'image Commons et celle de la source, avec un lien pour
  // regarder chacune, sans rien enregistrer. C'est ce que lit la session Claude Code
  // qui choisit l'image avant publication (Wikimedia la bloque, pas Supabase).
  if (body.candidats === true) {
    const alt = texteAlternatif(anecdote.city, anecdote.title);
    const [commons, source] = await Promise.all([
      proposerDansLaCommune(supabase, anecdote).catch(() => null),
      imageDeLaSource(anecdote.sources, { ville: anecdote.city, alt }).catch(() => null),
    ]);
    const [apercuCommons, apercuSource] = await Promise.all([
      commons ? apercu(supabase, commons.url, `${anecdoteId}/commons`) : Promise.resolve(null),
      source ? apercu(supabase, source.url, `${anecdoteId}/source`) : Promise.resolve(null),
    ]);
    return json({
      ville: anecdote.city,
      anecdoteId,
      commons: commons ? { ...commons, apercu: apercuCommons } : null,
      source: source ? { ...source, apercu: apercuSource } : null,
    });
  }

  try {
    return json(await traiter(supabase, anecdote, enregistrer));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return fail(message, err instanceof ErreurEcriture ? 500 : 502);
  }
});

class ErreurEcriture extends Error {}

const POIDS_MAX_APERCU = 300_000;
const BUCKET_APERCUS = 'apercus';

/**
 * Lien vers l'image pour la regarder. Les sessions Claude Code ne peuvent pas
 * télécharger Wikimedia (429) : la vignette est copiée dans le bucket privé
 * `apercus` et on rend un lien signé d'une heure. Les photos POP se
 * téléchargent directement : on rend leur URL.
 */
// deno-lint-ignore no-explicit-any
async function apercu(supabase: any, url: string, chemin: string): Promise<string | null> {
  if (url.includes(`${HOTE_IMAGES_POP}/`)) return url;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Anecto/1.0 (https://github.com/nollier/anecto)', Accept: 'image/jpeg,image/png,image/*' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!mime.startsWith('image/')) return null;
    const octets = new Uint8Array(await res.arrayBuffer());
    if (octets.length === 0 || octets.length > POIDS_MAX_APERCU) return null;
    const { error } = await supabase.storage
      .from(BUCKET_APERCUS)
      .upload(chemin, octets, { contentType: mime, upsert: true });
    if (error) return null;
    const { data } = await supabase.storage.from(BUCKET_APERCUS).createSignedUrl(chemin, 3600);
    return data?.signedUrl ?? null;
  } catch {
    return null;
  }
}

/**
 * L'image Commons, cherchée dans la bonne commune. Une ville homonyme qu'on
 * ne sait pas situer n'en a pas : l'appelant passe à l'image de la source.
 */
// deno-lint-ignore no-explicit-any
async function proposerDansLaCommune(supabase: any, anecdote: Anecdote) {
  let commune: ContexteImage['commune'] = null;
  try {
    commune = await communeDe(anecdote.city, anecdote.city_place_id, lecturesBase(supabase, GOOGLE_KEY));
  } catch (err) {
    if (!(err instanceof CommuneAmbigue)) throw err;
    console.error('image-anecdote', err.message);
    // Un Q… déjà vérifié désigne le lieu sans passer par le nom de la ville.
    if (!anecdote.wikidata_qid) return null;
  }
  return proposerImage({
    ville: anecdote.city,
    commune,
    titre: anecdote.title,
    monument: anecdote.monument,
    wikidataQid: anecdote.wikidata_qid,
    textes: textesDuLieu(anecdote),
  });
}

// deno-lint-ignore no-explicit-any
async function traiter(supabase: any, anecdote: Anecdote, enregistrer: boolean) {
  const anecdoteId = anecdote.id;
  const proposition = await proposerDansLaCommune(supabase, anecdote);

  if (!proposition) {
    // Rien sur Commons : l'image de la source citée, publiée directement.
    const deSource = await imageDeLaSource(anecdote.sources, {
      ville: anecdote.city,
      alt: texteAlternatif(anecdote.city, anecdote.title),
    });
    if (!deSource) return { ville: anecdote.city, anecdoteId, proposition: null, enregistree: false };
    if (!enregistrer) return { ville: anecdote.city, anecdoteId, proposition: deSource, enregistree: false };

    const { data: existant, error: lecture } = await supabase
      .from('anecdote_images')
      .select('statut')
      .eq('anecdote_id', anecdoteId)
      .maybeSingle();
    if (lecture) throw new ErreurEcriture(`Lecture de l'image : ${lecture.message}`);
    // Une image déjà publiée, ou écartée par un humain, ne se remplace pas.
    if (existant?.statut === 'publiee' || existant?.statut === 'rejetee') {
      return {
        ville: anecdote.city,
        anecdoteId,
        proposition: deSource,
        enregistree: false,
        raison: existant.statut === 'publiee' ? 'déjà publiée' : 'rejetée à la main',
      };
    }
    const { origine: _origine, ...ligne } = deSource;
    const { error: ecriture } = await supabase
      .from('anecdote_images')
      .upsert({ anecdote_id: anecdoteId, ...ligne, updated_at: new Date().toISOString() }, {
        onConflict: 'anecdote_id',
      });
    if (ecriture) throw new ErreurEcriture(`Enregistrement : ${ecriture.message}`);
    return { ville: anecdote.city, anecdoteId, proposition: deSource, enregistree: true };
  }

  if (!enregistrer) {
    return { ville: anecdote.city, anecdoteId, proposition, enregistree: false };
  }

  const { data: existant, error: lecture } = await supabase
    .from('anecdote_images')
    .select('statut, url, legende, type_vue')
    .eq('anecdote_id', anecdote.id)
    .maybeSingle();
  if (lecture) throw new ErreurEcriture(`Lecture de l'image : ${lecture.message}`);
  if (existant?.statut === 'publiee') {
    return {
      ville: anecdote.city,
      anecdoteId,
      proposition,
      enregistree: false,
      raison: 'déjà publiée',
    };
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
  if (ecriture) throw new ErreurEcriture(`Enregistrement : ${ecriture.message}`);

  return {
    ville: anecdote.city,
    anecdoteId,
    proposition: { ...proposition, statut, legende, type_vue: typeVue },
    enregistree: true,
  };
}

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
