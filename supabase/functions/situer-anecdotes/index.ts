// Situer les anecdotes validées, pour « Autour de moi ».
//
// Appelée par `situer_anecdotes` (cron), seulement quand une anecdote attend.
// Le point vient de la source citée (voir `lieux.ts`) : Wikipédia par paquets
// de cinquante titres, le ministère de la Culture notice par notice. Une
// source qui ne répond pas laisse l'anecdote en attente ; une source qui
// répond sans point donne un motif, et on n'y revient plus.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders, fail, json } from './http.ts';
import {
  type ASituer,
  type Notice,
  type PageWiki,
  type Point,
  pagesParTitre,
  pistes,
  referenceMerimee,
  situer,
  titreArticle,
} from './lieux.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const WIKIPEDIA = 'https://fr.wikipedia.org/w/api.php';
const POP = 'https://api.pop.culture.gouv.fr/search/simple';
const USER_AGENT = 'Anecto/1.0 (https://github.com/nollier/anecto)';
const TIMEOUT_MS = 15_000;
const LOT = 60;
const TITRES_PAR_APPEL = 50;
/** Une rafale vaut un refus du pare-feu du ministère : une notice à la fois, et pas toutes. */
const NOTICES_PAR_LOT = 15;
const PAUSE_NOTICE_MS = 400;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// deno-lint-ignore no-explicit-any
async function lire(url: string, params: URLSearchParams): Promise<any | null> {
  for (let essai = 0; essai < 2; essai++) {
    try {
      const res = await fetch(`${url}?${params}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return await res.json();
      console.error(url, res.status);
      if (res.status !== 429 && res.status < 500) return null;
      await res.body?.cancel();
    } catch (err) {
      console.error(url, err);
    }
    await pause(5_000);
  }
  return null;
}

/** Null : Wikipédia n'a pas répondu à tout, on recommencera. */
async function lirePages(titres: string[]): Promise<Map<string, PageWiki> | null> {
  const pages = new Map<string, PageWiki>();
  for (let i = 0; i < titres.length; i += TITRES_PAR_APPEL) {
    const paquet = titres.slice(i, i + TITRES_PAR_APPEL);
    const reponse = await lire(WIKIPEDIA, new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      redirects: '1',
      prop: 'coordinates|pageprops',
      coprimary: 'primary',
      coprop: 'type|dim|globe',
      colimit: 'max',
      ppprop: 'disambiguation',
      titles: paquet.join('|'),
    }));
    if (!reponse?.query) return null;
    for (const [titre, page] of pagesParTitre(paquet, reponse.query)) pages.set(titre, page);
  }
  return pages;
}

/** La notice, `{}` si la base ne la connaît pas, null si elle n'a pas répondu. */
async function lireNotice(ref: string): Promise<Notice | null> {
  const params = new URLSearchParams({ text: ref, size: '3' });
  params.append('bases[]', 'merimee');
  const reponse = await lire(POP, params);
  if (!Array.isArray(reponse?.hits)) return null;
  const notices = reponse.hits.map((h: { _source?: Notice }) => h?._source) as (Notice | undefined)[];
  return notices.find((n) => n?.REF === ref) ?? {};
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Méthode non supportée.', 405);
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) return fail('Non autorisé.', 401);

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data, error } = await supabase.rpc('anecdotes_a_situer', { p_limit: LOT });
  if (error) return fail(error.message, 500);
  const lot = (data ?? []) as ASituer[];

  // Le centre des villes que `villes_geo` ne connaît pas : toutes les communes de ce nom.
  const inconnues = [...new Set(lot.filter((a) => a.lat === null).map((a) => a.ville))];
  const centres = new Map<string, Point[]>();
  if (inconnues.length > 0) {
    const { data: communes, error: e } = await supabase.from('communes').select('nom, lat, lng').in('nom', inconnues);
    if (e) return fail(e.message, 500);
    for (const c of communes ?? []) centres.set(c.nom, [...(centres.get(c.nom) ?? []), { lat: c.lat, lng: c.lng }]);
  }

  const urls = lot.flatMap(pistes);
  const pages = await lirePages([...new Set(urls.map(titreArticle).filter((t): t is string => !!t))]);

  const notices = new Map<string, Notice>();
  const refs = [...new Set(urls.map(referenceMerimee).filter((r): r is string => !!r))];
  for (const ref of refs.slice(0, NOTICES_PAR_LOT)) {
    const notice = await lireNotice(ref);
    // Un refus en annonce d'autres : le reste attendra le prochain passage.
    if (!notice) break;
    notices.set(ref, notice);
    await pause(PAUSE_NOTICE_MS);
  }

  const lignes = [];
  let enAttente = 0;
  for (const a of lot) {
    const adresses = pistes(a);
    const repondu = adresses.every((u) => {
      const ref = referenceMerimee(u);
      return ref ? notices.has(ref) : pages !== null;
    });
    if (!repondu) {
      enAttente++;
      continue;
    }
    const centre = a.lat !== null && a.lng !== null ? [{ lat: a.lat, lng: a.lng }] : centres.get(a.ville) ?? [];
    const verdict = situer(a, pages ?? new Map(), notices, centre);
    const lieu = 'lieu' in verdict ? verdict.lieu : null;
    lignes.push({
      anecdote_id: a.id,
      lat: lieu?.lat ?? null,
      lng: lieu?.lng ?? null,
      nom: lieu?.nom ?? null,
      origine: lieu?.origine ?? null,
      url: lieu?.url ?? null,
      motif: 'motif' in verdict ? verdict.motif : null,
      cherche_le: new Date().toISOString(),
    });
  }

  if (lignes.length > 0) {
    const { error: e } = await supabase.from('lieux_anecdotes').upsert(lignes);
    if (e) return fail(e.message, 500);
  }
  const bilan = { lot: lot.length, situees: lignes.filter((l) => l.lat !== null).length, sansLieu: lignes.filter((l) => l.lat === null).length, enAttente };
  console.log(JSON.stringify(bilan));
  return json(bilan);
});
