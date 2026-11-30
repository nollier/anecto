// Recherche d'une vignette Commons à partir du lieu de l'anecdote.
//
// D'abord Wikidata (propriété P18, l'image du monument), puis la recherche
// Commons si P18 n'a rien donné d'utilisable. `fetch` est injecté pour les
// tests. Aucun appel ici n'écrit en base.

import {
  LARGEURS,
  evaluerCandidat,
  lirePageImage,
  nomsP18,
  normaliserLicence,
  requetesLieu,
  texteAlternatif,
  trierEntites,
  type ImageProposee,
} from './commons.ts';

const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';

// Wikimedia refuse les clients sans User-Agent identifiable.
const USER_AGENT = 'Anecto/1.0 (https://github.com/nollier/anecto)';
const TIMEOUT_MS = 12_000;

/** Au plus tant de fichiers par source : l'appel reste un outil d'admin. */
const MAX_FICHIERS = 4;

const EXT_OK = /\.(jpe?g|png|webp)$/i;

export interface ContexteImage {
  ville: string;
  titre: string;
  monument: string | null;
}

export async function proposerImage(
  ctx: ContexteImage,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageProposee | null> {
  const alt = texteAlternatif(ctx.ville, ctx.titre);
  if (!alt) return null;

  const deja = new Set<string>();
  const p18 = await enSilence(() => fichiersP18(ctx, fetchImpl));
  const retenue = await premiereValable(p18, deja, alt, fetchImpl);
  if (retenue) return retenue;

  const recherche = await enSilence(() => fichiersCommons(ctx, fetchImpl));
  return premiereValable(recherche, deja, alt, fetchImpl);
}

async function enSilence(lire: () => Promise<string[]>): Promise<string[]> {
  try {
    return await lire();
  } catch (err) {
    console.error('image-anecdote', err instanceof Error ? err.message : err);
    return [];
  }
}

async function premiereValable(
  noms: string[],
  deja: Set<string>,
  alt: string,
  fetchImpl: typeof fetch,
): Promise<ImageProposee | null> {
  for (const nom of noms) {
    const cle = nom.toLowerCase();
    if (deja.has(cle)) continue;
    deja.add(cle);
    try {
      const image = await meilleureVignette(nom, alt, fetchImpl);
      if (image) return image;
    } catch (err) {
      console.error('image-anecdote', nom, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

async function fichiersP18(ctx: ContexteImage, fetchImpl: typeof fetch): Promise<string[]> {
  const ids: string[] = [];
  for (const recherche of requetesLieu(ctx)) {
    const data = await appeler(fetchImpl, WIKIDATA, {
      action: 'wbsearchentities',
      search: recherche,
      language: 'fr',
      uselang: 'fr',
      type: 'item',
      limit: '4',
    });
    const entites = (data?.search ?? []) as { id: string; label?: string; description?: string }[];
    for (const id of trierEntites(entites, ctx.ville)) {
      if (!ids.includes(id)) ids.push(id);
    }
    if (ids.length >= 3) break;
  }

  const noms: string[] = [];
  for (const id of ids.slice(0, 3)) {
    const data = await appeler(fetchImpl, WIKIDATA, {
      action: 'wbgetentities',
      ids: id,
      props: 'claims',
    });
    const entite = data?.entities?.[id];
    for (const nom of nomsP18(entite)) ajouterFichier(noms, nom);
    if (noms.length >= MAX_FICHIERS) break;
  }
  return noms.slice(0, MAX_FICHIERS);
}

async function fichiersCommons(ctx: ContexteImage, fetchImpl: typeof fetch): Promise<string[]> {
  const noms: string[] = [];
  for (const recherche of requetesLieu(ctx)) {
    const data = await appeler(fetchImpl, COMMONS, {
      action: 'query',
      list: 'search',
      srsearch: recherche,
      srnamespace: '6',
      srlimit: '5',
    });
    const pages = (data?.query?.search ?? []) as { title?: string }[];
    for (const page of pages) ajouterFichier(noms, page.title ?? '');
    if (noms.length >= MAX_FICHIERS) break;
  }
  return noms.slice(0, MAX_FICHIERS);
}

function ajouterFichier(noms: string[], brut: string) {
  const nom = brut.replace(/^File:/i, '').trim();
  if (!nom || !EXT_OK.test(nom)) return;
  if (noms.some((n) => n.toLowerCase() === nom.toLowerCase())) return;
  noms.push(nom);
}

/**
 * 800 px d'abord. Trop lourd : 640, puis 480. Licence ou format refusé :
 * on ne réessaie pas plus petit, ça ne changerait rien.
 */
async function meilleureVignette(
  nom: string,
  alt: string,
  fetchImpl: typeof fetch,
): Promise<ImageProposee | null> {
  for (const largeur of LARGEURS) {
    const data = await appeler(fetchImpl, COMMONS, {
      action: 'query',
      titles: `File:${nom}`,
      prop: 'imageinfo',
      iiprop: 'url|mime|extmetadata',
      iiurlwidth: String(largeur),
      redirects: '1',
    });
    const page = lirePageImage(data);
    if (!page) continue;
    if (!normaliserLicence(page.licenseShortName)) return null;
    const octets = await poids(page.thumburl, fetchImpl);
    const candidat = evaluerCandidat({ ...page, contentLength: octets }, alt);
    if (candidat) return candidat;
  }
  return null;
}

async function poids(url: string, fetchImpl: typeof fetch): Promise<number | null> {
  const init = {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
  const tete = await fetchImpl(url, { ...init, method: 'HEAD' });
  const direct = octets(tete.headers);
  if (direct != null) return direct;
  const tranche = await fetchImpl(url, {
    ...init,
    method: 'GET',
    headers: { ...init.headers, Range: 'bytes=0-0' },
  });
  return octets(tranche.headers);
}

function octets(headers: Headers): number | null {
  const direct = headers.get('content-length');
  if (direct && /^\d+$/.test(direct)) {
    const n = Number(direct);
    // Un GET borné à un octet annonce 1 : ce n'est pas le poids du fichier.
    if (n > 1) return n;
  }
  const total = headers.get('content-range')?.match(/\/(\d+)\s*$/);
  if (!total) return null;
  const n = Number(total[1]);
  return n > 0 ? n : null;
}

async function appeler(
  fetchImpl: typeof fetch,
  base: string,
  params: Record<string, string>,
): Promise<Record<string, any>> {
  const url = new URL(base);
  url.searchParams.set('format', 'json');
  for (const [cle, valeur] of Object.entries(params)) url.searchParams.set(cle, valeur);
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.hostname}`);
  return (await res.json()) as Record<string, any>;
}
